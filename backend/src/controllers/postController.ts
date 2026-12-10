import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffprobeStatic from 'ffprobe-static';
import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Post, { IPost, PostMediaType } from '../models/Post.js';
import Comment from '../models/Comment.js';
import Like from '../models/Like.js';
import Follow from '../models/Follow.js';
import { ApiError } from '../errors/ApiError.js';
import { resolveAuthorizedUserId, resolveOptionalViewerId } from '../utils/auth.js';
import { parseObjectIdParam } from '../utils/params.js';
import { parsePaginationParams } from '../utils/pagination.js';
import { deleteLocalUploadFile } from '../utils/fileCleanup.js';


const execFileAsync = promisify(execFile);

const POST_DEFAULT_LIMIT = 12;
const POST_MAX_LIMIT = 50;
const MAX_CAPTION_LENGTH = 2200;
const MAX_VIDEO_DURATION_SECONDS = 15;
const POST_VIDEOS_URL_PREFIX = '/uploads/posts/';
const POST_BACKDROP_FALLBACK = '#141416';
const VIDEO_POSTER_SEEK_SECONDS = '00:00:00.5';

const convertFileToBase64 = (file: Express.Multer.File): string => {
  const base64String = Buffer.from(file.buffer).toString('base64');
  return `data:${file.mimetype};base64,${base64String}`;
};

const removeFileIfExists = async (filePath: string): Promise<void> => {
  if (!fs.existsSync(filePath)) {
    return;
  }

  await fs.promises.unlink(filePath);
};

const normalizeBackdropColor = (rawColor: unknown): string => {
  if (typeof rawColor !== 'string') {
    return POST_BACKDROP_FALLBACK;
  }

  const trimmed = rawColor.trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return trimmed;
  }

  return POST_BACKDROP_FALLBACK;
};

const normalizePosterUrl = (rawPosterUrl: unknown): string => {
  if (typeof rawPosterUrl !== 'string') {
    return '';
  }

  return rawPosterUrl.trim();
};

const getVideoDurationSeconds = async (videoFilePath: string): Promise<number> => {
  const ffprobeBinaryPath = ffprobeStatic.path;

  if (!ffprobeBinaryPath) {
    throw new Error('ffprobe binary path is not available');
  }

  const { stdout } = await execFileAsync(ffprobeBinaryPath, [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'json',
    videoFilePath,
  ]);

  const parsedOutput = JSON.parse(stdout) as {
    format?: {
      duration?: string;
    };
  };

  const rawDuration = parsedOutput.format?.duration;
  const durationInSeconds = Number(rawDuration);

  if (!Number.isFinite(durationInSeconds) || durationInSeconds <= 0) {
    throw new Error('Could not determine video duration');
  }

  return durationInSeconds;
};

const generateVideoPoster = async (
  videoDiskPath: string,
  videoFileName: string
): Promise<string> => {
  const parsedName = path.parse(videoFileName);
  const posterFileName = `${parsedName.name}-poster.jpg`;
  const posterDiskPath = path.join(path.dirname(videoDiskPath), posterFileName);

  await execFileAsync('ffmpeg', [
    '-y',
    '-ss',
    VIDEO_POSTER_SEEK_SECONDS,
    '-i',
    videoDiskPath,
    '-frames:v',
    '1',
    '-q:v',
    '3',
    posterDiskPath,
  ]);

  return `${POST_VIDEOS_URL_PREFIX}${posterFileName}`;
};

type PreparedVideoResult =
  | {
      ok: true;
      mediaUrl: string;
      posterUrl: string;
    }
  | {
      ok: false;
      error: ApiError;
    };


const prepareUploadedVideo = async (
  file: Express.Multer.File,
  fallbackPosterUrl = ''
): Promise<PreparedVideoResult> => {
  const videoDiskPath = file.path;
  const videoFileName = file.filename;

  if (!videoDiskPath || !videoFileName) {
    return {
      ok: false,
      error: ApiError.badRequest('Uploaded video file path is missing'),
    };
  }

  let durationSeconds = 0;
  try {
    durationSeconds = await getVideoDurationSeconds(videoDiskPath);
  } catch {
    await removeFileIfExists(videoDiskPath).catch(() => undefined);
    return {
      ok: false,
      error: ApiError.badRequest('Unable to verify video duration'),
    };
  }

  if (durationSeconds > MAX_VIDEO_DURATION_SECONDS) {
    await removeFileIfExists(videoDiskPath).catch(() => undefined);
    return {
      ok: false,
      error: ApiError.badRequest(
        `Video duration must not exceed ${MAX_VIDEO_DURATION_SECONDS} seconds`
      ),
    };
  }

  const mediaUrl = `${POST_VIDEOS_URL_PREFIX}${videoFileName}`;
  let posterUrl = '';

  try {
    posterUrl = await generateVideoPoster(videoDiskPath, videoFileName);
  } catch {
    posterUrl = fallbackPosterUrl;
  }

  return {
    ok: true,
    mediaUrl,
    posterUrl,
  };
};

const resolveSeed = (rawSeed: unknown): { ok: true; seed: number } | { ok: false; message: string } => {
  if (rawSeed === undefined) {
    const randomSeed = Math.floor(Math.random() * 1_000_000_000) + 1;
    return { ok: true, seed: randomSeed };
  }

  const parsedSeed = Number(rawSeed);
  if (!Number.isInteger(parsedSeed) || parsedSeed < 1) {
    return { ok: false, message: 'Query parameter "seed" must be a positive integer' };
  }

  return { ok: true, seed: parsedSeed };
};

const computeSeededRank = (idStr: string, seed: number): number => {
  let hash = seed >>> 0;
  for (let i = 0; i < idStr.length; i += 1) {
    hash ^= idStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967296;
};

const validateCaption = (
  rawCaption: unknown,
  rawDescription: unknown
): { ok: true; hasValue: boolean; value: string } | { ok: false; message: string } => {
  const sourceValue = rawCaption !== undefined ? rawCaption : rawDescription;

  if (sourceValue === undefined) {
    return { ok: true, hasValue: false, value: '' };
  }

  if (typeof sourceValue !== 'string') {
    return { ok: false, message: 'Post caption must be a string' };
  }

  const normalized = sourceValue.trim();

  if (normalized.length > MAX_CAPTION_LENGTH) {
    return {
      ok: false,
      message: `Post caption must be ${MAX_CAPTION_LENGTH} characters or fewer`,
    };
  }

  return { ok: true, hasValue: true, value: normalized };
};

const enrichPostsWithEngagement = async <
  T extends { _id: mongoose.Types.ObjectId; author?: unknown; toObject?: () => Record<string, unknown> },
>(
  posts: T[],
  viewerId: string | null
) => {
  if (posts.length === 0) {
    return [];
  }

  const postIds = posts.map((post) => post._id);

  const authorIds = Array.from(
    new Set(
      posts
        .map((post) => {
          const authorField = post.author;
          if (!authorField) return '';
          if (typeof authorField === 'string') return authorField;
          if (typeof authorField === 'object' && '_id' in authorField) {
            return String((authorField as { _id?: unknown })._id ?? '');
          }
          return String(authorField);
        })
        .filter((idStr) => mongoose.Types.ObjectId.isValid(idStr))
    )
  );

  const [allComments, allLikes, viewerFollows] = await Promise.all([
    Comment.find({ post: { $in: postIds } })
      .sort({ createdAt: 1 })
      .populate('author', 'username fullName avatar')
      .lean(),
    Like.find({ post: { $in: postIds } }).lean(),
    viewerId && mongoose.Types.ObjectId.isValid(viewerId) && authorIds.length > 0
      ? Follow.find({
          follower: new mongoose.Types.ObjectId(viewerId),
          following: { $in: authorIds.map((idStr) => new mongoose.Types.ObjectId(idStr)) },
        })
          .select('following')
          .lean<{ following: mongoose.Types.ObjectId }[]>()
      : Promise.resolve([]),
  ]);

  const followedAuthorIdSet = new Set(
    viewerFollows.map((item) => item.following.toString())
  );

  const commentsByPostId = new Map<string, typeof allComments>();
  for (const comment of allComments) {
    const key = comment.post.toString();
    const list = commentsByPostId.get(key) ?? [];
    list.push(comment);
    commentsByPostId.set(key, list);
  }

  const likesByPostId = new Map<string, typeof allLikes>();
  for (const like of allLikes) {
    if (!like.post) continue;
    const key = like.post.toString();
    const list = likesByPostId.get(key) ?? [];
    list.push(like);
    likesByPostId.set(key, list);
  }

  return posts.map((postDoc) => {
    const postObj = typeof postDoc.toObject === 'function' ? postDoc.toObject() : { ...postDoc };
    const postIdStr = postDoc._id.toString();

    const rawAuthor = postObj.author;
    const resolvedAuthorId =
      typeof rawAuthor === 'string'
        ? rawAuthor
        : rawAuthor && typeof rawAuthor === 'object' && '_id' in rawAuthor
          ? String((rawAuthor as { _id?: unknown })._id ?? '')
          : '';

    const postComments = (commentsByPostId.get(postIdStr) ?? []).map((comment) => {
      const commentLikes = Array.isArray(comment.likes) ? comment.likes : [];
      return {
        ...comment,
        likesCount: commentLikes.length,
        isLiked: viewerId
          ? commentLikes.some((uid) => uid.toString() === viewerId)
          : false,
      };
    });

    const postLikes = likesByPostId.get(postIdStr) ?? [];
    const isLikedByMe = viewerId
      ? postLikes.some((like) => like.user?.toString() === viewerId)
      : false;

    const isFollowingAuthor =
      viewerId && resolvedAuthorId
        ? followedAuthorIdSet.has(resolvedAuthorId)
        : false;

    return {
      ...postObj,
      authorId: resolvedAuthorId || undefined,
      isFollowing: isFollowingAuthor,
      comments: postComments,
      likesCount: postLikes.length,
      isLiked: isLikedByMe,
      isLikedByMe,
    };
  });
};


export const getAllPosts = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const pagination = parsePaginationParams(req.query.page, req.query.limit, {
      defaultLimit: POST_DEFAULT_LIMIT,
      maxLimit: POST_MAX_LIMIT,
    });
    if (!pagination.ok) {
      return next(pagination.error);
    }

    const { page, limit, skip } = pagination;
    const isRandom = req.query.random === 'true';
    const feedMode = typeof req.query.feed === 'string' ? req.query.feed.trim() : '';
    const viewerId = resolveOptionalViewerId(req);

    // Получаем список ID тех, на кого подписан текущий пользователь
    let followingIds: mongoose.Types.ObjectId[] = [];
    if (viewerId && mongoose.Types.ObjectId.isValid(viewerId)) {
      const followDocs = await Follow.find({
        follower: new mongoose.Types.ObjectId(viewerId),
      })
        .select('following')
        .lean<{ following: mongoose.Types.ObjectId }[]>();

      followingIds = followDocs.map((doc) => doc.following);
    }

    // Формируем фильтр для Home (feed=following) и Explore (feed=explore)
    let filter: Record<string, unknown> = {};

    if (feedMode === 'following') {
      if (!viewerId || followingIds.length === 0) {
        res.status(200).json({
          success: true,
          posts: [],
          pagination: {
            page,
            limit,
            total: 0,
            totalPages: 0,
            hasMore: false,
          },
        });
        return;
      }
      filter = { author: { $in: followingIds } };
    } else if (feedMode === 'explore' && viewerId && mongoose.Types.ObjectId.isValid(viewerId)) {
      filter = {
        author: {
          $nin: [...followingIds, new mongoose.Types.ObjectId(viewerId)],
        },
      };
    }

    const total = await Post.countDocuments(filter);
    const totalPages = total > 0 ? Math.ceil(total / limit) : 0;

    if (isRandom) {
      const seedResult = resolveSeed(req.query.seed);
      if (!seedResult.ok) {
        return next(ApiError.badRequest(seedResult.message));
      }

      const { seed } = seedResult;

      const allPostsWithAuthor = await Post.find(filter)
        .populate('author', 'username fullName avatar')
        .lean();

      const sortedBySeed = [...allPostsWithAuthor].sort((a, b) => {
        const rankA = computeSeededRank(a._id.toString(), seed);
        const rankB = computeSeededRank(b._id.toString(), seed);
        return rankA - rankB;
      });

      const paginatedRandomPosts = sortedBySeed.slice(skip, skip + limit);
      const enrichedRandomPosts = await enrichPostsWithEngagement(paginatedRandomPosts, viewerId);

      res.status(200).json({
        success: true,
        posts: enrichedRandomPosts,
        seed,
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasMore: page < totalPages,
        },
      });
      return;
    }

    const posts = await Post.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('author', 'username fullName avatar');

    const enrichedPosts = await enrichPostsWithEngagement(posts, viewerId);

    res.status(200).json({
      success: true,
      posts: enrichedPosts,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasMore: page < totalPages,
      },
    });
  } catch (error) {
    next(error);
  }
};


export const getUserPosts = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userCheck = parseObjectIdParam(req.params.userId, 'Invalid user ID format');
    if (!userCheck.ok) {
      return next(userCheck.error);
    }

    const pagination = parsePaginationParams(req.query.page, req.query.limit, {
      defaultLimit: POST_DEFAULT_LIMIT,
      maxLimit: POST_MAX_LIMIT,
    });
    if (!pagination.ok) {
      return next(pagination.error);
    }

    const { page, limit, skip } = pagination;
    const filter = { author: userCheck.objectId };

    const total = await Post.countDocuments(filter);
    const totalPages = total > 0 ? Math.ceil(total / limit) : 0;

    const posts = await Post.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('author', 'username fullName avatar');

    const viewerId = resolveOptionalViewerId(req);
    const enrichedPosts = await enrichPostsWithEngagement(posts, viewerId);

    res.status(200).json({
      success: true,
      posts: enrichedPosts,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasMore: page < totalPages,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getPostById = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const postCheck = parseObjectIdParam(req.params.id, 'Invalid post ID format');
    if (!postCheck.ok) {
      return next(postCheck.error);
    }

    const post = await Post.findById(postCheck.objectId).populate(
      'author',
      'username fullName avatar'
    );

    if (!post) {
      return next(ApiError.notFound('Post not found'));
    }

    const viewerId = resolveOptionalViewerId(req);
    const [enrichedPost] = await enrichPostsWithEngagement([post], viewerId);

    res.status(200).json({
      success: true,
      post: enrichedPost,
    });
  } catch (error) {
    next(error);
  }
};

export const createPost = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authorId = resolveAuthorizedUserId(req);
    if (!authorId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    if (!req.file) {
      return next(ApiError.badRequest('Post media file is required'));
    }

    const isImage = req.file.mimetype.startsWith('image/');
    const isVideo = req.file.mimetype.startsWith('video/');

    if (!isImage && !isVideo) {
      return next(ApiError.badRequest('Post file must be an image or a video'));
    }

    const body = req.body ?? {};
    const captionCheck = validateCaption(body.caption, body.description);
    if (!captionCheck.ok) {
      if (isVideo && req.file.path) {
        await removeFileIfExists(req.file.path).catch(() => undefined);
      }
      return next(ApiError.badRequest(captionCheck.message));
    }

    let mediaValue = '';
    let mediaType: PostMediaType = 'image';
    let posterUrl = '';

    if (isImage) {
      mediaValue = convertFileToBase64(req.file);
      mediaType = 'image';
    } else {
      const preparedVideo = await prepareUploadedVideo(
        req.file,
        normalizePosterUrl(body.posterUrl)
      );
      if (!preparedVideo.ok) {
        return next(preparedVideo.error);
      }

      mediaValue = preparedVideo.mediaUrl;
      posterUrl = preparedVideo.posterUrl;
      mediaType = 'video';
    }

    const backdropColor = normalizeBackdropColor(body.backdropColor);

    const createdPost = await Post.create({
      author: new mongoose.Types.ObjectId(authorId),
      image: mediaValue,
      posterUrl,
      backdropColor,
      mediaType,
      caption: captionCheck.hasValue ? captionCheck.value : '',
    });

    const newPost = await Post.findById(createdPost._id).populate(
      'author',
      'username fullName avatar'
    );

    res.status(201).json({
      success: true,
      post: newPost,
    });
  } catch (error) {
    if (req.file?.mimetype.startsWith('video/') && req.file.path) {
      await removeFileIfExists(req.file.path).catch(() => undefined);
    }
    next(error);
  }
};

export const updatePost = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const postCheck = parseObjectIdParam(req.params.id, 'Invalid post ID format');
    if (!postCheck.ok) {
      return next(postCheck.error);
    }

    const post = await Post.findById(postCheck.objectId);
    if (!post) {
      return next(ApiError.notFound('Post not found'));
    }

    if (post.author.toString() !== userId) {
      return next(ApiError.forbidden('You can only edit your own posts'));
    }

    const previousMediaValue = post.image;
    const previousPosterUrl = post.posterUrl ?? '';

    const body = req.body ?? {};
    const captionCheck = validateCaption(body.caption, body.description);
    if (!captionCheck.ok) {
      if (req.file?.mimetype.startsWith('video/') && req.file.path) {
        await removeFileIfExists(req.file.path).catch(() => undefined);
      }
      return next(ApiError.badRequest(captionCheck.message));
    }

    const updateData: Partial<IPost> = {};

    if (captionCheck.hasValue) {
      updateData.caption = captionCheck.value;
    }

    if (body.backdropColor !== undefined) {
      updateData.backdropColor = normalizeBackdropColor(body.backdropColor);
    }

    const isMediaReplaced = Boolean(req.file);

    if (req.file) {
      const isImage = req.file.mimetype.startsWith('image/');
      const isVideo = req.file.mimetype.startsWith('video/');

      if (!isImage && !isVideo) {
        return next(ApiError.badRequest('Post file must be an image or a video'));
      }

      if (isImage) {
        updateData.image = convertFileToBase64(req.file);
        updateData.mediaType = 'image';
        updateData.posterUrl = '';
      } else {
        const fallbackPoster =
          body.posterUrl !== undefined ? normalizePosterUrl(body.posterUrl) : '';
        const preparedVideo = await prepareUploadedVideo(req.file, fallbackPoster);

        if (!preparedVideo.ok) {
          return next(preparedVideo.error);
        }

        updateData.image = preparedVideo.mediaUrl;
        updateData.posterUrl = preparedVideo.posterUrl;
        updateData.mediaType = 'video';
      }
    } else if (body.posterUrl !== undefined) {
      updateData.posterUrl = normalizePosterUrl(body.posterUrl);
    }

    const updatedPost = await Post.findByIdAndUpdate(postCheck.objectId, updateData, {
      new: true,
      runValidators: true,
    }).populate('author', 'username fullName avatar');

    if (
      isMediaReplaced &&
      updatedPost &&
      previousMediaValue &&
      previousMediaValue !== updatedPost.image
    ) {
      deleteLocalUploadFile(previousMediaValue);
    }

    if (
      updatedPost &&
      previousPosterUrl &&
      previousPosterUrl !== (updatedPost.posterUrl ?? '')
    ) {
      deleteLocalUploadFile(previousPosterUrl);
    }

    res.status(200).json({
      success: true,
      post: updatedPost,
    });
  } catch (error) {
    if (req.file?.mimetype.startsWith('video/') && req.file.path) {
      await removeFileIfExists(req.file.path).catch(() => undefined);
    }
    next(error);
  }
};

export const deletePost = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const postCheck = parseObjectIdParam(req.params.id, 'Invalid post ID format');
    if (!postCheck.ok) {
      return next(postCheck.error);
    }

    const post = await Post.findById(postCheck.objectId);
    if (!post) {
      return next(ApiError.notFound('Post not found'));
    }

    if (post.author.toString() !== userId) {
      return next(ApiError.forbidden('You can only delete your own posts'));
    }

    deleteLocalUploadFile(post.image);
    if (post.posterUrl) {
      deleteLocalUploadFile(post.posterUrl);
    }

    await Post.findByIdAndDelete(postCheck.objectId);

    res.status(200).json({
      success: true,
      message: 'Post deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};




