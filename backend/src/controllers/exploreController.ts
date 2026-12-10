import { Request, Response, NextFunction } from "express";
import mongoose from "mongoose";
import Explore from "../models/Explore.js";
import Post from "../models/Post.js";
import Follow from "../models/Follow.js";
import User from "../models/User.js";
import { ApiError } from "../errors/ApiError.js";
import Notification from "../models/Notification.js";

interface AuthRequest extends Request {
  userId?: string;
}

const getSingleParam = (value: string | string[] | undefined): string => {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }
  return typeof value === "string" ? value.trim() : "";
};

const getCurrentUserId = (req: AuthRequest): string | null => {
  const reqWithUser = req as AuthRequest & {
    user?: { id?: string; _id?: string };
  };

  return (
    reqWithUser.userId || reqWithUser.user?.id || reqWithUser.user?._id || null
  );
};

const shuffleWithSeed = <T>(items: T[], seedInput: string): T[] => {
  const copy = [...items];
  let hash = 2166136261;

  for (let i = 0; i < seedInput.length; i += 1) {
    hash ^= seedInput.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  let state = hash >>> 0;
  const nextRandom = (): number => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRandom() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
};

export const getExploreFeed = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const currentUserId = getCurrentUserId(req);

    if (!currentUserId || !mongoose.Types.ObjectId.isValid(currentUserId)) {
      return next(ApiError.unauthorized("Unauthorized user"));
    }

    const viewerObjectId = new mongoose.Types.ObjectId(currentUserId);
    const viewerExists = await User.exists({ _id: viewerObjectId });

    if (!viewerExists) {
      return next(ApiError.unauthorized("User not found"));
    }

    const rawPage = Number(req.query.page);
    const page =
      Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;

    const rawLimit = Number(req.query.limit);
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(Math.floor(rawLimit), 50)
        : 12;

    const seed =
      typeof req.query.seed === "string" && req.query.seed.trim()
        ? req.query.seed.trim()
        : String(Date.now());

    const follows = await Follow.find({ follower: viewerObjectId }).select(
      "following",
    );
    const followedAuthorIds = follows
      .map((item) => item.following)
      .filter((id): id is mongoose.Types.ObjectId => Boolean(id))
      .map((id) => new mongoose.Types.ObjectId(id.toString()));

    const excludedAuthorIds: mongoose.Types.ObjectId[] = [
      viewerObjectId,
      ...followedAuthorIds,
    ];

    const candidatePosts = await Post.find({
      author: { $nin: excludedAuthorIds },
    })
      .sort({ createdAt: -1, _id: -1 })
      .lean();

    const candidatePostIds = candidatePosts.map((p) => p._id);

    if (followedAuthorIds.length > 0) {
      await Explore.deleteMany({
        viewer: viewerObjectId,
        author: { $in: followedAuthorIds },
      });
    }

    await Explore.deleteMany({
      viewer: viewerObjectId,
      post: { $nin: candidatePostIds },
    });

    if (candidatePosts.length > 0) {
      const operations = candidatePosts.map((p) => ({
        updateOne: {
          filter: { viewer: viewerObjectId, post: p._id },
          update: {
            $set: {
              viewer: viewerObjectId,
              post: p._id,
              author: p.author,
              image: p.image,
              mediaType: p.mediaType,
              title: p.title ?? "",
              caption: p.caption ?? "",
            },
          },
          upsert: true,
        },
      }));

      await Explore.bulkWrite(operations);
    }

    const shuffledPosts = shuffleWithSeed(
      candidatePosts,
      `${currentUserId}:${seed}`,
    );
    const total = shuffledPosts.length;
    const startIndex = (page - 1) * limit;
    const pageSlice = shuffledPosts.slice(startIndex, startIndex + limit);

    const authorIds = Array.from(
      new Set(
        pageSlice
          .map((p) => p.author?.toString())
          .filter(
            (id): id is string =>
              Boolean(id) && mongoose.Types.ObjectId.isValid(id),
          ),
      ),
    ).map((id) => new mongoose.Types.ObjectId(id));

    const authors = await User.find({ _id: { $in: authorIds } })
      .select("_id username fullName avatar")
      .lean();

    const authorMap = new Map(authors.map((u) => [u._id.toString(), u]));

    const posts = pageSlice.map((p) => {
      const authorDoc = p.author
        ? authorMap.get(p.author.toString())
        : undefined;
      return {
        _id: p._id,
        postId: p._id,
        image: p.image,
        mediaType: p.mediaType,
        title: p.title ?? "",
        caption: p.caption ?? "",
        isFollowing: false,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        author: authorDoc
          ? {
              _id: authorDoc._id,
              username: authorDoc.username,
              fullName: authorDoc.fullName,
              avatar: authorDoc.avatar,
            }
          : {
              _id: p.author,
              username: "unknown",
            },
      };
    });

    const totalRemaining = Math.max(0, total - (startIndex + posts.length));
    const hasMore = totalRemaining > 0;

    res.status(200).json({
      success: true,
      posts,
      page,
      limit,
      total,
      totalRemaining,
      hasMore,
    });
  } catch (error) {
    next(error);
  }
};

export const getExplorePostById = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const currentUserId = getCurrentUserId(req);

    if (!currentUserId || !mongoose.Types.ObjectId.isValid(currentUserId)) {
      return next(ApiError.unauthorized("Unauthorized user"));
    }

    const postId = getSingleParam(req.params.postId);

    if (!postId || !mongoose.Types.ObjectId.isValid(postId)) {
      return next(ApiError.badRequest("Invalid post ID"));
    }

    const viewerObjectId = new mongoose.Types.ObjectId(currentUserId);
    const postObjectId = new mongoose.Types.ObjectId(postId);

    const post = await Post.findById(postObjectId).populate(
      "author",
      "username fullName avatar",
    );

    if (!post) {
      return next(ApiError.notFound("Post not found"));
    }

    const authorId =
      typeof post.author === "object" &&
      post.author !== null &&
      "_id" in post.author
        ? post.author._id
        : post.author;

    const followDoc = await Follow.findOne({
      follower: viewerObjectId,
      following: authorId,
    });

    res.status(200).json({
      success: true,
      post,
      isFollowing: Boolean(followDoc),
    });
  } catch (error) {
    next(error);
  }
};

export const toggleExploreFollow = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const currentUserId = getCurrentUserId(req);

    if (!currentUserId || !mongoose.Types.ObjectId.isValid(currentUserId)) {
      return next(ApiError.unauthorized("Unauthorized user"));
    }

    const targetUserId = getSingleParam(req.params.targetUserId);

    if (!targetUserId || !mongoose.Types.ObjectId.isValid(targetUserId)) {
      return next(ApiError.badRequest("Invalid target user ID"));
    }

    if (currentUserId === targetUserId) {
      return next(ApiError.badRequest("Cannot follow yourself"));
    }

    const viewerObjectId = new mongoose.Types.ObjectId(currentUserId);
    const targetObjectId = new mongoose.Types.ObjectId(targetUserId);

    const targetUser =
      await User.findById(targetObjectId).select("_id username");
    if (!targetUser) {
      return next(ApiError.notFound("Target user not found"));
    }

    const existingFollow = await Follow.findOne({
      follower: viewerObjectId,
      following: targetObjectId,
    });

    let isFollowing: boolean;
    if (existingFollow) {
      await Follow.deleteOne({ _id: existingFollow._id });
      await Notification.deleteMany({
        recipient: targetObjectId,
        sender: viewerObjectId,
        type: "follow",
      });
      isFollowing = false;
    } else {
      await Follow.create({
        follower: viewerObjectId,
        following: targetObjectId,
      });
      await Notification.create({
        recipient: targetObjectId,
        sender: viewerObjectId,
        type: "follow",
        read: false,
      });
      await Explore.deleteMany({
        viewer: viewerObjectId,
        author: targetObjectId,
      });
      isFollowing = true;
    }

    res.status(200).json({
      success: true,
      isFollowing,
      targetUserId,
    });
  } catch (error) {
    next(error);
  }
};
