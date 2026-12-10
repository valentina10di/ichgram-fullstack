import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Follow, { IFollow } from '../models/Follow.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { ApiError } from '../errors/ApiError.js';
import { resolveAuthorizedUserId, resolveOptionalViewerId } from '../utils/auth.js';
import { parseObjectIdParam } from '../utils/params.js';
import { parsePaginationParams } from '../utils/pagination.js';
import { getSocketServer } from '../utils/socket.js';

const FOLLOW_DEFAULT_LIMIT = 20;
const FOLLOW_MAX_LIMIT = 100;

interface PopulatedUserSummary {
  _id: mongoose.Types.ObjectId;
  username?: string;
  fullName?: string;
  avatar?: string;
  bio?: string;
}

interface FollowDocWithPopulated {
  _id: mongoose.Types.ObjectId;
  follower: PopulatedUserSummary | mongoose.Types.ObjectId;
  following: PopulatedUserSummary | mongoose.Types.ObjectId;
  createdAt?: Date;
}

const resolveTargetUserId = async (
  params: Request['params']
): Promise<{ ok: true; userId: string; userObjectId: mongoose.Types.ObjectId } | { ok: false; error: ApiError }> => {
  
  const idCheck = parseObjectIdParam(params.userId, 'Invalid user ID format');
  if (!idCheck.ok) {
    return idCheck;
  }

  const userExists = await User.exists({ _id: idCheck.objectId });
  if (!userExists) {
    return { ok: false, error: ApiError.notFound('User not found') };
  }

  return { ok: true, userId: idCheck.id, userObjectId: idCheck.objectId };
};

const validateFollowActionPair = async (
  req: Request,
  selfActionMessage: string
): Promise<
  | {
      ok: true;
      actorId: string;
      actorObjectId: mongoose.Types.ObjectId;
      targetUserId: string;
      targetObjectId: mongoose.Types.ObjectId;
    }
  | { ok: false; error: ApiError }
> => {
 
  const actorId = resolveAuthorizedUserId(req);
  if (!actorId) {
    return { ok: false, error: ApiError.unauthorized('Unauthorized') };
  }

  const targetCheck = parseObjectIdParam(req.params.userId, 'Invalid user ID format');
  if (!targetCheck.ok) {
    return targetCheck;
  }

  const targetUserId = targetCheck.id;

  if (actorId === targetUserId) {
    return { ok: false, error: ApiError.badRequest(selfActionMessage) };
  }

  const targetUserExists = await User.exists({ _id: targetCheck.objectId });
  if (!targetUserExists) {
    return { ok: false, error: ApiError.notFound('Target user not found') };
  }

  return {
    ok: true,
    actorId,
    actorObjectId: new mongoose.Types.ObjectId(actorId),
    targetUserId,
    targetObjectId: targetCheck.objectId,
  };
};

const extractUserIdString = (
  userField: PopulatedUserSummary | mongoose.Types.ObjectId | string
): string => {
  if (typeof userField === 'string') {
    return userField;
  }

  if (typeof userField === 'object' && userField !== null && '_id' in userField) {
    return String(userField._id);
  }

  return String(userField);
};

export const getFollowers = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const targetCheck = await resolveTargetUserId(req.params);
    if (!targetCheck.ok) {
      return next(targetCheck.error);
    }

    const pagination = parsePaginationParams(req.query.page, req.query.limit, {
      defaultLimit: FOLLOW_DEFAULT_LIMIT,
      maxLimit: FOLLOW_MAX_LIMIT,
    });
    if (!pagination.ok) {
      return next(pagination.error);
    }

    const { userId, userObjectId } = targetCheck;
    const { page, limit, skip } = pagination;
    const viewerId = resolveOptionalViewerId(req);

    const [followersCount, followingCount, followersDocs] = await Promise.all([
      Follow.countDocuments({ following: userObjectId }),
      Follow.countDocuments({ follower: userObjectId }),
      Follow.find({ following: userObjectId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('follower', 'username fullName avatar bio')
        .lean<FollowDocWithPopulated[]>(),
    ]);

    let viewerFollowingSet = new Set<string>();
    if (viewerId && followersDocs.length > 0) {
      const candidateIds = followersDocs.map((doc) => extractUserIdString(doc.follower));
      const viewerFollows = await Follow.find({
        follower: new mongoose.Types.ObjectId(viewerId),
        following: { $in: candidateIds },
      })
        .select('following')
        .lean<{ following: mongoose.Types.ObjectId }[]>();

      viewerFollowingSet = new Set(viewerFollows.map((item) => item.following.toString()));
    }

    const followers = followersDocs.map((doc) => {
      const followerIdStr = extractUserIdString(doc.follower);
      return {
        followId: doc._id,
        user: doc.follower,
        isFollowing: viewerFollowingSet.has(followerIdStr),
        followedAt: doc.createdAt,
      };
    });

    const totalPages = followersCount > 0 ? Math.ceil(followersCount / limit) : 0;

    res.status(200).json({
      success: true,
      userId,
      followersCount,
      followingCount,
      followers,
      pagination: {
        page,
        limit,
        total: followersCount,
        totalPages,
        hasMore: page < totalPages,
      },
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const getFollowing = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const targetCheck = await resolveTargetUserId(req.params);
    if (!targetCheck.ok) {
      return next(targetCheck.error);
    }

    const pagination = parsePaginationParams(req.query.page, req.query.limit, {
      defaultLimit: FOLLOW_DEFAULT_LIMIT,
      maxLimit: FOLLOW_MAX_LIMIT,
    });
    if (!pagination.ok) {
      return next(pagination.error);
    }

    const { userId, userObjectId } = targetCheck;
    const { page, limit, skip } = pagination;
    const viewerId = resolveOptionalViewerId(req);

    const [followersCount, followingCount, followingDocs] = await Promise.all([
      Follow.countDocuments({ following: userObjectId }),
      Follow.countDocuments({ follower: userObjectId }),
      Follow.find({ follower: userObjectId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('following', 'username fullName avatar bio')
        .lean<FollowDocWithPopulated[]>(),
    ]);

    let viewerFollowingSet = new Set<string>();
    if (viewerId && followingDocs.length > 0) {
      const candidateIds = followingDocs.map((doc) => extractUserIdString(doc.following));
      const viewerFollows = await Follow.find({
        follower: new mongoose.Types.ObjectId(viewerId),
        following: { $in: candidateIds },
      })
        .select('following')
        .lean<{ following: mongoose.Types.ObjectId }[]>();

      viewerFollowingSet = new Set(viewerFollows.map((item) => item.following.toString()));
    }

    const following = followingDocs.map((doc) => {
      const followingIdStr = extractUserIdString(doc.following);
      return {
        followId: doc._id,
        user: doc.following,
        isFollowing: viewerFollowingSet.has(followingIdStr),
        followedAt: doc.createdAt,
      };
    });

    const totalPages = followingCount > 0 ? Math.ceil(followingCount / limit) : 0;

    res.status(200).json({
      success: true,
      userId,
      followersCount,
      followingCount,
      following,
      pagination: {
        page,
        limit,
        total: followingCount,
        totalPages,
        hasMore: page < totalPages,
      },
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const getFollowStatus = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const targetCheck = await resolveTargetUserId(req.params);
    if (!targetCheck.ok) {
      return next(targetCheck.error);
    }

    const { userId: targetUserId, userObjectId: targetObjectId } = targetCheck;
    const viewerId = resolveAuthorizedUserId(req) ?? resolveOptionalViewerId(req);

    const [followersCount, followingCount, followRelation] = await Promise.all([
      Follow.countDocuments({ following: targetObjectId }),
      Follow.countDocuments({ follower: targetObjectId }),
      viewerId && viewerId !== targetUserId
        ? Follow.exists({
            follower: new mongoose.Types.ObjectId(viewerId),
            following: targetObjectId,
          })
        : Promise.resolve(null),
    ]);

    res.status(200).json({
      success: true,
      userId: targetUserId,
      isOwnProfile: viewerId === targetUserId,
      isFollowing: Boolean(followRelation),
      followersCount,
      followingCount,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const followUser = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const pairCheck = await validateFollowActionPair(req, 'You cannot follow yourself');
    if (!pairCheck.ok) {
      return next(pairCheck.error);
    }

    const { actorId: followerId, actorObjectId: followerObjectId, targetUserId: followingId, targetObjectId: followingObjectId } =
      pairCheck;

    const existingFollow: IFollow | null = await Follow.findOne({
      follower: followerObjectId,
      following: followingObjectId,
    });

    if (existingFollow) {
      return next(ApiError.conflict('You are already following this user'));
    }

    const createdFollow: IFollow = await Follow.create({
      follower: followerObjectId,
      following: followingObjectId,
    });

    const populatedFollow = await createdFollow.populate([
      { path: 'follower', select: 'username fullName avatar' },
      { path: 'following', select: 'username fullName avatar' },
    ]);

    const createdNotification = await Notification.create({
      recipient: followingObjectId,
      sender: followerObjectId,
      type: 'follow',
      read: false,
    });

    const populatedNotification = await createdNotification.populate(
      'sender',
      'username fullName avatar'
    );

    const io = getSocketServer(req);
    if (io) {
      io.to(followingId).emit('newNotification', populatedNotification);
    }

    const followersCount = await Follow.countDocuments({ following: followingObjectId });

    res.status(201).json({
      success: true,
      message: 'Successfully followed user',
      isFollowing: true,
      followersCount,
      follow: populatedFollow,
    });
  } catch (error: unknown) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 11000
    ) {
      return next(ApiError.conflict('You are already following this user'));
    }

    next(error);
  }
};

export const unfollowUser = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const pairCheck = await validateFollowActionPair(req, 'You cannot unfollow yourself');
    if (!pairCheck.ok) {
      return next(pairCheck.error);
    }

    const { actorObjectId: followerObjectId, targetUserId: followingId, targetObjectId: followingObjectId } =
      pairCheck;

    const deletedFollow: IFollow | null = await Follow.findOneAndDelete({
      follower: followerObjectId,
      following: followingObjectId,
    });

    if (!deletedFollow) {
      return next(ApiError.notFound('Follow relationship not found'));
    }

    await Notification.deleteMany({
      recipient: followingObjectId,
      sender: followerObjectId,
      type: 'follow',
    });

    const followersCount = await Follow.countDocuments({ following: followingObjectId });

    res.status(200).json({
      success: true,
      message: 'Successfully unfollowed user',
      isFollowing: false,
      followersCount,
      unfollowedUserId: followingId,
    });
  } catch (error: unknown) {
    next(error);
  }
};




