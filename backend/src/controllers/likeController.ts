import { Request, Response, NextFunction } from 'express';
import mongoose, { Model } from 'mongoose';
import { Server } from 'socket.io';
import Like, { ILike } from '../models/Like.js';
import Post from '../models/Post.js';
import Comment from '../models/Comment.js';
import Notification from '../models/Notification.js';
import { ApiError } from '../errors/ApiError.js';
import { resolveAuthorizedUserId, resolveOptionalViewerId } from '../utils/auth.js';
import { parseObjectIdParam } from '../utils/params.js';

interface RequestWithIo extends Request {
  io?: Server;
}

type LikeTargetType = 'post' | 'comment';

interface PopulatedLikeUser {
  _id: mongoose.Types.ObjectId;
  username?: string;
  fullName?: string;
  avatar?: string;
}

interface LikeDocWithUser {
  _id: mongoose.Types.ObjectId;
  user: PopulatedLikeUser | mongoose.Types.ObjectId;
  post?: mongoose.Types.ObjectId;
  comment?: mongoose.Types.ObjectId;
  createdAt?: Date;
}

const getIoFromRequest = (req: Request): Server | undefined => {
  const reqWithIo = req as RequestWithIo;
  return reqWithIo.io ?? (req.app?.get('io') as Server | undefined);
};

const resolveTargetEntity = async <T extends { _id: mongoose.Types.ObjectId }>(
  rawParam: unknown,
  model: Model<T>,
  invalidMessage: string,
  notFoundMessage: string
): Promise<
  | { ok: true; targetId: string; targetObjectId: mongoose.Types.ObjectId; doc: T }
  | { ok: false; error: ApiError }
> => {
  const idCheck = parseObjectIdParam(rawParam, invalidMessage);
  if (!idCheck.ok) {
    return idCheck;
  }

  const doc = await model.findById(idCheck.objectId);
  if (!doc) {
    return { ok: false, error: ApiError.notFound(notFoundMessage) };
  }

  return {
    ok: true,
    targetId: idCheck.id,
    targetObjectId: idCheck.objectId,
    doc,
  };
};

const isLikeOwner = (likeDoc: ILike, actorUserId: string): boolean => {
  const ownerId = likeDoc.user?.toString();
  return Boolean(ownerId && ownerId === actorUserId);
};

const executeToggleLike = async (
  req: Request,
  res: Response,
  next: NextFunction,
  options: {
    targetType: LikeTargetType;
    targetObjectId: mongoose.Types.ObjectId;
    postIdForSocket?: string;
    recipientId?: string;
  }
): Promise<void> => {
  const userId = resolveAuthorizedUserId(req);
  if (!userId) {
    return next(ApiError.unauthorized('Not authorized'));
  }

  

  const userObjectId = new mongoose.Types.ObjectId(userId);
  const targetFilter =
    options.targetType === 'post'
      ? { post: options.targetObjectId }
      : { comment: options.targetObjectId };

  const userLike: ILike | null = await Like.findOne({
    ...targetFilter,
    user: userObjectId,
  });

  const io = getIoFromRequest(req);

  if (userLike) {
    if (!isLikeOwner(userLike, userId)) {
      return next(ApiError.forbidden('You can only remove your own like'));
    }

    await Like.findOneAndDelete({ _id: userLike._id, user: userObjectId });

    if (options.targetType === 'post' && options.recipientId && options.recipientId !== userId) {
      await Notification.deleteMany({
        recipient: options.recipientId,
        sender: userId,
        type: 'like',
        post: options.targetObjectId,
      }).catch(() => undefined);
    }

    const likesCount: number = await Like.countDocuments(targetFilter);

    if (options.targetType === 'post') {
      const postIdStr = options.targetObjectId.toString();
      io?.to(`post:${postIdStr}`).emit('post_liked', {
        postId: postIdStr,
        likesCount,
        actorId: userId,
        liked: false,
      });
    } else if (options.postIdForSocket) {
      io?.to(`post:${options.postIdForSocket}`).emit('comment_liked', {
        postId: options.postIdForSocket,
        commentId: options.targetObjectId.toString(),
        likesCount,
        actorId: userId,
        liked: false,
      });
    }

    res.status(200).json({
      success: true,
      liked: false,
      likesCount,
      message: options.targetType === 'post' ? 'Post like removed' : 'Comment like removed',
    });
    return;
  }

  const newLike: ILike = await Like.create({
    ...targetFilter,
    user: userObjectId,
  });

  if (options.targetType === 'post' && options.recipientId && options.recipientId !== userId) {
    await Notification.create({
      recipient: options.recipientId,
      sender: userId,
      type: 'like',
      post: options.targetObjectId,
      read: false,
    }).catch(() => undefined);
  }

  const likesCount: number = await Like.countDocuments(targetFilter);

  if (options.targetType === 'post') {
    const postIdStr = options.targetObjectId.toString();
    io?.to(`post:${postIdStr}`).emit('post_liked', {
      postId: postIdStr,
      likesCount,
      actorId: userId,
      liked: true,
    });
  } else if (options.postIdForSocket) {
    io?.to(`post:${options.postIdForSocket}`).emit('comment_liked', {
      postId: options.postIdForSocket,
      commentId: options.targetObjectId.toString(),
      likesCount,
      actorId: userId,
      liked: true,
    });
  }

  res.status(201).json({
    success: true,
    liked: true,
    like: newLike,
    likesCount,
    message: options.targetType === 'post' ? 'Post liked' : 'Comment liked',
  });
};

export const removeLikeById = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const likeCheck = parseObjectIdParam(
      req.params.likeId || req.params.id,
      'Valid Like ID is required'
    );
    if (!likeCheck.ok) {
      return next(likeCheck.error);
    }

    const likeDoc: ILike | null = await Like.findById(likeCheck.objectId);
    if (!likeDoc) {
      return next(ApiError.notFound('Like not found'));
    }

    if (!isLikeOwner(likeDoc, userId)) {
      return next(ApiError.forbidden('You can only remove your own like'));
    }

    await Like.findByIdAndDelete(likeDoc._id);

    const countFilter = likeDoc.post
      ? { post: likeDoc.post }
      : likeDoc.comment
        ? { comment: likeDoc.comment }
        : {};
    const likesCount: number =
      Object.keys(countFilter).length > 0 ? await Like.countDocuments(countFilter) : 0;

    const io = getIoFromRequest(req);
    if (likeDoc.post) {
      const postIdStr = likeDoc.post.toString();
      io?.to(`post:${postIdStr}`).emit('post_liked', {
        postId: postIdStr,
        likesCount,
        actorId: userId,
        liked: false,
      });
    } else if (likeDoc.comment) {
      const commentDoc = await Comment.findById(likeDoc.comment).select('post').lean();
      if (commentDoc?.post) {
        io?.to(`post:${commentDoc.post.toString()}`).emit('comment_liked', {
          postId: commentDoc.post.toString(),
          commentId: likeDoc.comment.toString(),
          likesCount,
          actorId: userId,
          liked: false,
        });
      }
    }

    res.status(200).json({
      success: true,
      liked: false,
      likesCount,
      message: 'Like removed',
    });
  } catch (error) {
    next(error);
  }
};

export const togglePostLike = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const postCheck = await resolveTargetEntity(
      req.params.postId || req.params.id,
      Post,
      'Valid Post ID is required',
      'Post not found'
    );
    if (!postCheck.ok) {
      return next(postCheck.error);
    }

    const postAuthorId =
      (postCheck.doc as unknown as { author?: mongoose.Types.ObjectId }).author?.toString() ??
      undefined;

    await executeToggleLike(req, res, next, {
      targetType: 'post',
      targetObjectId: postCheck.targetObjectId,
      recipientId: postAuthorId,
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 11000
    ) {
      return next(ApiError.conflict('Like already exists'));
    }
    next(error);
  }
};

export const toggleCommentLike = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const commentCheck = await resolveTargetEntity(
      req.params.commentId || req.params.id,
      Comment,
      'Valid Comment ID is required',
      'Comment not found'
    );
    if (!commentCheck.ok) {
      return next(commentCheck.error);
    }

    const commentPostId =
      (commentCheck.doc as unknown as { post?: mongoose.Types.ObjectId }).post?.toString() ??
      undefined;

    await executeToggleLike(req, res, next, {
      targetType: 'comment',
      targetObjectId: commentCheck.targetObjectId,
      postIdForSocket: commentPostId,
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 11000
    ) {
      return next(ApiError.conflict('Like already exists'));
    }
    next(error);
  }
};

export const getPostLikes = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const postCheck = await resolveTargetEntity(
      req.params.postId || req.params.id,
      Post,
      'Valid Post ID is required',
      'Post not found'
    );
    if (!postCheck.ok) {
      return next(postCheck.error);
    }

    const viewerId = resolveOptionalViewerId(req);

    const likes = await Like.find({ post: postCheck.targetObjectId })
      .sort({ createdAt: -1 })
      .populate('user', 'username fullName avatar')
      .lean<LikeDocWithUser[]>();

    const isLikedByMe = viewerId
      ? likes.some((item) => {
          const idValue =
            typeof item.user === 'object' && item.user !== null && '_id' in item.user
              ? String(item.user._id)
              : String(item.user);
          return idValue === viewerId;
        })
      : false;

    res.status(200).json({
      success: true,
      likesCount: likes.length,
      isLikedByMe,
      likes,
    });
  } catch (error) {
    next(error);
  }
};




