import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Server } from 'socket.io';
import Comment, { IComment } from '../models/Comment.js';
import Post from '../models/Post.js';
import Notification from '../models/Notification.js';
import { ApiError } from '../errors/ApiError.js';
import { resolveAuthorizedUserId } from '../utils/auth.js';
import { parseObjectIdParam } from '../utils/params.js';

interface RequestWithIo extends Request {
  io?: Server;
}

const MAX_COMMENT_LENGTH = 500;

interface ICommentWithMeta extends Record<string, unknown> {
  _id: mongoose.Types.ObjectId;
  post: mongoose.Types.ObjectId;
  author: unknown;
  text: string;
  parentComment?: mongoose.Types.ObjectId | null;
  likes?: mongoose.Types.ObjectId[];
  createdAt?: Date;
  updatedAt?: Date;
}

const getIoFromRequest = (req: Request): Server | undefined => {
  const reqWithIo = req as RequestWithIo;
  return reqWithIo.io ?? (req.app?.get('io') as Server | undefined);
};

const resolveExistingPostId = async (
  params: Request['params']
): Promise<
  | {
      ok: true;
      postId: string;
      postObjectId: mongoose.Types.ObjectId;
      postAuthorId?: string;
    }
  | { ok: false; error: ApiError }
> => {
  const idCheck = parseObjectIdParam(params.postId || params.id, 'Valid Post ID is required');
  if (!idCheck.ok) {
    return idCheck;
  }

  const post = await Post.findById(idCheck.objectId).select('_id author').lean<{
    _id: mongoose.Types.ObjectId;
    author?: mongoose.Types.ObjectId | { _id?: mongoose.Types.ObjectId };
  } | null>();

  if (!post) {
    return { ok: false, error: ApiError.notFound('Post not found') };
  }

  const rawAuthor = post.author;
  const postAuthorId =
    rawAuthor && typeof rawAuthor === 'object' && '_id' in rawAuthor && rawAuthor._id
      ? rawAuthor._id.toString()
      : rawAuthor
        ? rawAuthor.toString()
        : undefined;

  return {
    ok: true,
    postId: idCheck.id,
    postObjectId: idCheck.objectId,
    postAuthorId,
  };
};

const validateCommentText = (
  rawText: unknown
): { ok: true; value: string } | { ok: false; error: ApiError } => {
  if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, error: ApiError.badRequest('Comment text is required') };
  }

  const cleanedText: string = rawText.trim();

  if (cleanedText.length > MAX_COMMENT_LENGTH) {
    return {
      ok: false,
      error: ApiError.badRequest(`Comment cannot exceed ${MAX_COMMENT_LENGTH} characters`),
    };
  }

  return { ok: true, value: cleanedText };
};

const formatCommentWithStats = (commentDoc: ICommentWithMeta, allComments: ICommentWithMeta[]) => {
  const commentIdStr = commentDoc._id.toString();
  const likesArray = Array.isArray(commentDoc.likes) ? commentDoc.likes : [];

  const repliesCount = allComments.filter(
    (item) => item.parentComment && item.parentComment.toString() === commentIdStr
  ).length;

  return {
    ...commentDoc,
    parentComment: commentDoc.parentComment ?? null,
    likesCount: likesArray.length,
    repliesCount,
  };
};

export const createComment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const postCheck = await resolveExistingPostId(req.params);
    if (!postCheck.ok) {
      return next(postCheck.error);
    }

    const body = req.body ?? {};

    const textCheck = validateCommentText(body.text);
    if (!textCheck.ok) {
      return next(textCheck.error);
    }

    let parentCommentObjectId: mongoose.Types.ObjectId | null = null;
    if (body.parentComment !== undefined && body.parentComment !== null && body.parentComment !== '') {
      if (
        typeof body.parentComment !== 'string' ||
        !mongoose.Types.ObjectId.isValid(body.parentComment.trim())
      ) {
        return next(ApiError.badRequest('Valid Parent Comment ID is required'));
      }

      const parentCommentDoc = await Comment.findById(body.parentComment.trim()).select('post');
      if (!parentCommentDoc) {
        return next(ApiError.notFound('Parent comment not found'));
      }

      if (parentCommentDoc.post.toString() !== postCheck.postObjectId.toString()) {
        return next(ApiError.badRequest('Parent comment belongs to a different post'));
      }

      parentCommentObjectId = new mongoose.Types.ObjectId(body.parentComment.trim());
    }

    const authorObjectId = new mongoose.Types.ObjectId(userId);

    const newComment: IComment = await Comment.create({
      post: postCheck.postObjectId,
      author: authorObjectId,
      text: textCheck.value,
      parentComment: parentCommentObjectId,
      likes: [],
    });

    if (postCheck.postAuthorId && postCheck.postAuthorId !== userId) {
      try {
        await Notification.create({
          recipient: new mongoose.Types.ObjectId(postCheck.postAuthorId),
          sender: authorObjectId,
          type: 'comment',
          post: postCheck.postObjectId,
          read: false,
        });
      } catch (notifError) {
        console.error('Failed to create comment notification:', notifError);
      }
    }

    const populatedComment = await Comment.findById(newComment._id)
      .populate('author', 'username fullName avatar')
      .lean<ICommentWithMeta>();

    if (!populatedComment) {
      return next(ApiError.notFound('Comment not found after creation'));
    }

    const formattedComment = {
      ...populatedComment,
      parentComment: populatedComment.parentComment ?? null,
      likesCount: 0,
      repliesCount: 0,
    };

    const io = getIoFromRequest(req);
    io?.to(`post:${postCheck.postId}`).emit('comment_created', {
      postId: postCheck.postId,
      comment: formattedComment,
    });

    res.status(201).json({
      success: true,
      comment: formattedComment,
    });
  } catch (error) {
    next(error);
  }
};

export const getPostComments = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const postCheck = await resolveExistingPostId(req.params);
    if (!postCheck.ok) {
      return next(postCheck.error);
    }

    const rawComments = await Comment.find({ post: postCheck.postObjectId })
      .sort({ createdAt: 1 })
      .populate('author', 'username fullName avatar')
      .lean<ICommentWithMeta[]>();

    const formattedComments = rawComments.map((item) =>
      formatCommentWithStats(item, rawComments)
    );

    const commentMap = new Map<
      string,
      ReturnType<typeof formatCommentWithStats> & { replies: unknown[] }
    >();
    for (const comment of formattedComments) {
      commentMap.set(comment._id.toString(), {
        ...comment,
        replies: [],
      });
    }

    const treeComments: unknown[] = [];
    for (const comment of formattedComments) {
      const currentNode = commentMap.get(comment._id.toString());
      if (!currentNode) continue;

      if (comment.parentComment) {
        const parentNode = commentMap.get(comment.parentComment.toString());
        if (parentNode) {
          parentNode.replies.push(currentNode);
        } else {
          treeComments.push(currentNode);
        }
      } else {
        treeComments.push(currentNode);
      }
    }

    res.status(200).json({
      success: true,
      commentsCount: formattedComments.length,
      comments: formattedComments,
      threadedComments: treeComments,
    });
  } catch (error) {
    next(error);
  }
};

export const toggleCommentLike = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const postCheck = await resolveExistingPostId(req.params);
    if (!postCheck.ok) {
      return next(postCheck.error);
    }

    const commentCheck = parseObjectIdParam(
      req.params.commentId || req.params.id,
      'Valid Comment ID is required'
    );
    if (!commentCheck.ok) {
      return next(commentCheck.error);
    }

    const comment = await Comment.findOne({
      _id: commentCheck.objectId,
      post: postCheck.postObjectId,
    });

    if (!comment) {
      return next(ApiError.notFound('Comment not found'));
    }

    const currentLikes = Array.isArray(
      (comment as unknown as { likes?: mongoose.Types.ObjectId[] }).likes
    )
      ? (comment as unknown as { likes: mongoose.Types.ObjectId[] }).likes
      : [];

    const alreadyLiked = currentLikes.some((id) => id.toString() === userId);
    const updateOperator = alreadyLiked
      ? { $pull: { likes: new mongoose.Types.ObjectId(userId) } }
      : { $addToSet: { likes: new mongoose.Types.ObjectId(userId) } };

    const updatedComment = await Comment.findByIdAndUpdate(comment._id, updateOperator, {
      new: true,
    }).lean<ICommentWithMeta>();

    const updatedLikes = Array.isArray(updatedComment?.likes) ? updatedComment.likes : [];
    const liked = !alreadyLiked;
    const likesCount = updatedLikes.length;
    const commentIdStr = comment._id.toString();

    const io = getIoFromRequest(req);
    io?.to(`post:${postCheck.postId}`).emit('comment_liked', {
      postId: postCheck.postId,
      commentId: commentIdStr,
      likesCount,
      actorId: userId,
      liked,
    });

    res.status(200).json({
      success: true,
      liked,
      likesCount,
      commentId: commentIdStr,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteComment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const commentCheck = parseObjectIdParam(
      req.params.commentId || req.params.id,
      'Valid Comment ID is required'
    );
    if (!commentCheck.ok) {
      return next(commentCheck.error);
    }

    const comment = await Comment.findById(commentCheck.objectId);
    if (!comment) {
      return next(ApiError.notFound('Comment not found'));
    }

    const commentAuthorId = comment.author?.toString();
    const post = await Post.findById(comment.post).select('author').lean();
    const postAuthorId = post?.author?.toString();

    if (commentAuthorId !== userId && postAuthorId !== userId) {
      return next(ApiError.forbidden('You cannot delete this comment'));
    }

    const postIdStr = comment.post.toString();
    const commentIdStr = comment._id.toString();

    await Comment.findByIdAndDelete(comment._id);
    await Comment.deleteMany({ parentComment: comment._id });

    if (postAuthorId && commentAuthorId) {
      try {
        await Notification.findOneAndDelete({
          recipient: postAuthorId,
          sender: commentAuthorId,
          post: comment.post,
          type: 'comment',
        }).sort({ createdAt: -1 });
      } catch (notifError) {
        console.error('Failed to delete comment notification:', notifError);
      }
    }

    const io = getIoFromRequest(req);
    io?.to(`post:${postIdStr}`).emit('comment_deleted', {
      postId: postIdStr,
      commentId: commentIdStr,
    });

    res.status(200).json({
      success: true,
      commentId: commentIdStr,
      message: 'Comment deleted',
    });
  } catch (error) {
    next(error);
  }
};





