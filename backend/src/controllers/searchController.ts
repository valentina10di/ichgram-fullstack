import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Post from '../models/Post.js';
import Follow from '../models/Follow.js';
import { ApiError } from '../errors/ApiError.js';
import { resolveAuthorizedUserId } from '../utils/auth.js';
import { escapeRegex } from '../utils/regex.js';


const MAX_SEARCH_QUERY_LENGTH = 100;
const MAX_SEARCH_USERS_LIMIT = 20;
const DEFAULT_EXPLORE_LIMIT = 20;
const MAX_EXPLORE_LIMIT = 50;

const getQueryString = (value: unknown): string => {
  if (Array.isArray(value)) {
    const firstItem: unknown = value[0];
    return typeof firstItem === 'string' ? firstItem : '';
  }

  return typeof value === 'string' ? value : '';
};

export const searchUsers = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rawQuery: string =
      getQueryString(req.query.query) || getQueryString(req.query.q);
    const cleanedQuery: string = rawQuery.trim();

    if (!cleanedQuery) {
      res.status(200).json({
        success: true,
        usersCount: 0,
        users: [],
      });
      return;
    }

    if (cleanedQuery.length > MAX_SEARCH_QUERY_LENGTH) {
      return next(
        ApiError.badRequest(
          `Search query cannot exceed ${MAX_SEARCH_QUERY_LENGTH} characters`
        )
      );
    }

    const searchRegex = new RegExp(escapeRegex(cleanedQuery), 'i');

    const users = await User.find({
      $or: [{ username: searchRegex }, { fullName: searchRegex }],
    })
      .select('_id username fullName avatar bio')
      .limit(MAX_SEARCH_USERS_LIMIT)
      .lean<
        Array<{
          _id: mongoose.Types.ObjectId;
          username?: string;
          fullName?: string;
          avatar?: string;
          bio?: string;
        }>
      >();

    const currentUserId = resolveAuthorizedUserId(req);
    let followingSet = new Set<string>();

    if (currentUserId && users.length > 0) {
      const userIds = users.map((u) => u._id);
      const followingDocs = await Follow.find({
        follower: new mongoose.Types.ObjectId(currentUserId),
        following: { $in: userIds },
      })
        .select('following')
        .lean<Array<{ following: mongoose.Types.ObjectId }>>();

      followingSet = new Set(followingDocs.map((doc) => String(doc.following)));
    }

    const enrichedUsers = users.map((u) => {
      const userIdStr = String(u._id);
      return {
        ...u,
        isSelf: currentUserId ? userIdStr === currentUserId : false,
        isFollowing: followingSet.has(userIdStr),
      };
    });

    res.status(200).json({
      success: true,
      usersCount: enrichedUsers.length,
      users: enrichedUsers,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const getExplorePosts = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rawLimit: string = getQueryString(req.query.limit);
    const parsedLimit: number = Number(rawLimit);

    let limit: number = DEFAULT_EXPLORE_LIMIT;
    if (
      rawLimit.trim() !== '' &&
      !Number.isNaN(parsedLimit) &&
      parsedLimit >= 1 &&
      parsedLimit <= MAX_EXPLORE_LIMIT
    ) {
      limit = Math.floor(parsedLimit);
    }

    const posts = await Post.aggregate([
      { $sample: { size: limit } },
      {
        $lookup: {
          from: 'users',
          localField: 'author',
          foreignField: '_id',
          as: 'authorDoc',
        },
      },
      {
        $unwind: {
          path: '$authorDoc',
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $addFields: {
          author: {
            _id: '$authorDoc._id',
            username: '$authorDoc.username',
            fullName: '$authorDoc.fullName',
            avatar: '$authorDoc.avatar',
          },
        },
      },
      {
        $project: {
          authorDoc: 0,
          __v: 0,
        },
      },
    ]);

    if (!Array.isArray(posts)) {
      return next(ApiError.internal('Failed to load explore posts'));
    }

    res.status(200).json({
      success: true,
      postsCount: posts.length,
      posts,
    });
  } catch (error: unknown) {
    next(error);
  }
};





