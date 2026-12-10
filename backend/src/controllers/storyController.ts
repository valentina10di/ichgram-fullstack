import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Story, { IStory, IStoryReaction } from '../models/Story.js';
import Follow from '../models/Follow.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { ApiError } from '../errors/ApiError.js';
import { resolveOptionalViewerId, resolveAuthorizedUserId } from '../utils/auth.js';
import { parseObjectIdParam } from '../utils/params.js';


const STORY_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_STORY_CAPTION_LENGTH = 500;
const MAX_REACTION_EMOJI_LENGTH = 16;
const MAX_STORY_COMMENT_LENGTH = 500;

interface PopulatedStoryAuthor {
  _id: mongoose.Types.ObjectId;
  username?: string;
  fullName?: string;
  avatar?: string;
}

interface ActiveStoryLean {
  _id: mongoose.Types.ObjectId;
  author: PopulatedStoryAuthor | mongoose.Types.ObjectId;
  image: string;
  caption?: string;
  viewers?: mongoose.Types.ObjectId[];
  likes?: mongoose.Types.ObjectId[];
  reactions?: IStoryReaction[];
  expiresAt: Date;
  createdAt?: Date;
}

const convertFileToBase64 = (file: Express.Multer.File): string => {
  const base64String = Buffer.from(file.buffer).toString('base64');
  return `data:${file.mimetype};base64,${base64String}`;
};

const getActiveStoriesFilter = (now = new Date()) => ({
  expiresAt: { $gt: now },
});

const extractAuthorId = (author: PopulatedStoryAuthor | mongoose.Types.ObjectId): string => {
  if (typeof author === 'object' && author !== null && '_id' in author) {
    return String(author._id);
  }
  return String(author);
};

const createStoryNotification = async (params: {
  recipientId: mongoose.Types.ObjectId | string;
  senderId: string;
  storyId: mongoose.Types.ObjectId | string;
  kind: 'like' | 'reaction' | 'comment';
  text?: string;
}): Promise<void> => {
  const recipientStr = String(params.recipientId);

  if (recipientStr === params.senderId) {
    return;
  }

  const notificationType: 'like' | 'comment' =
    params.kind === 'comment' ? 'comment' : 'like';

  const formattedText =
    params.kind === 'reaction'
      ? `reacted ${params.text ?? ''} to your story`
      : params.kind === 'like'
        ? 'liked your story'
        : (params.text ?? '');

  await Notification.create({
    recipient: new mongoose.Types.ObjectId(recipientStr),
    sender: new mongoose.Types.ObjectId(params.senderId),
    type: notificationType,
    story: new mongoose.Types.ObjectId(String(params.storyId)),
    text: formattedText,
    read: false,
  });
};

const formatStoryForViewer = (story: ActiveStoryLean, currentUserId: string | null) => {
  const viewersList = Array.isArray(story.viewers) ? story.viewers : [];
  const likesList = Array.isArray(story.likes) ? story.likes : [];
  const reactionsList = Array.isArray(story.reactions) ? story.reactions : [];
  const normalizedUserId = currentUserId ? currentUserId.toLowerCase() : null;

  const isViewed = normalizedUserId
    ? viewersList.some((viewerId) => String(viewerId).toLowerCase() === normalizedUserId)
    : false;

  const isLiked = normalizedUserId
    ? likesList.some((likeUserId) => String(likeUserId).toLowerCase() === normalizedUserId)
    : false;

  return {
    ...story,
    caption: story.caption ?? '',
    isViewed,
    viewsCount: viewersList.length,
    isLiked,
    likesCount: likesList.length,
    reactions: reactionsList,
  };
};

export const createStory = async (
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
      return next(ApiError.badRequest('Story image file is required'));
    }

    if (!req.file.mimetype.startsWith('image/')) {
      return next(ApiError.badRequest('Story file must be an image'));
    }

    const rawCaption: unknown = req.body?.caption;
    let caption = '';
    if (rawCaption !== undefined) {
      if (typeof rawCaption !== 'string') {
        return next(ApiError.badRequest('Story caption must be a string'));
      }
      caption = rawCaption.trim();
      if (caption.length > MAX_STORY_CAPTION_LENGTH) {
        return next(
          ApiError.badRequest(`Story caption cannot exceed ${MAX_STORY_CAPTION_LENGTH} characters`)
        );
      }
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + STORY_TTL_MS);
    const imageBase64 = convertFileToBase64(req.file);

    const createdStory: IStory = await Story.create({
      author: new mongoose.Types.ObjectId(authorId),
      image: imageBase64,
      caption,
      viewers: [],
      likes: [],
      reactions: [],
      expiresAt,
    });

    const populatedStory = await Story.findById(createdStory._id)
      .populate('author', 'username fullName avatar')
      .lean<ActiveStoryLean>();

    res.status(201).json({
      success: true,
      story: populatedStory ? formatStoryForViewer(populatedStory, authorId) : createdStory,
      expiresAt,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const getStoriesFeed = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const currentUserObjectId = new mongoose.Types.ObjectId(currentUserId);
    const now = new Date();

    const followingDocs = await Follow.find({ follower: currentUserObjectId })
      .select('following')
      .lean<{ following: mongoose.Types.ObjectId }[]>();

    const allowedAuthorObjectIds = [
      currentUserObjectId,
      ...followingDocs.map((doc) => doc.following),
    ];

    const activeStories = await Story.find({
      ...getActiveStoriesFilter(now),
      author: { $in: allowedAuthorObjectIds },
    })
      .sort({ createdAt: 1 })
      .populate('author', 'username fullName avatar')
      .lean<ActiveStoryLean[]>();

    const groupsMap = new Map<
      string,
      {
        author: PopulatedStoryAuthor | string;
        hasActiveStory: boolean;
        hasUnviewedStory: boolean;
        storiesCount: number;
        stories: Array<{
          _id: mongoose.Types.ObjectId;
          image: string;
          caption: string;
          expiresAt: Date;
          createdAt?: Date;
          isViewed: boolean;
          viewsCount: number;
          isLiked: boolean;
          likesCount: number;
          reactions: IStoryReaction[];
        }>;
      }
    >();

    for (const story of activeStories) {
      const authorIdStr = extractAuthorId(story.author);
      const formattedStory = formatStoryForViewer(story, currentUserId);

      const formattedItem = {
        _id: formattedStory._id,
        image: formattedStory.image,
        caption: formattedStory.caption,
        expiresAt: formattedStory.expiresAt,
        createdAt: formattedStory.createdAt,
        isViewed: formattedStory.isViewed,
        viewsCount: formattedStory.viewsCount,
        isLiked: formattedStory.isLiked,
        likesCount: formattedStory.likesCount,
        reactions: formattedStory.reactions,
      };

      const existingGroup = groupsMap.get(authorIdStr);
      if (!existingGroup) {
        groupsMap.set(authorIdStr, {
          author: story.author,
          hasActiveStory: true,
          hasUnviewedStory: !formattedStory.isViewed,
          storiesCount: 1,
          stories: [formattedItem],
        });
      } else {
        existingGroup.stories.push(formattedItem);
        existingGroup.storiesCount = existingGroup.stories.length;
        if (!formattedStory.isViewed) {
          existingGroup.hasUnviewedStory = true;
        }
      }
    }

    const allGroups = Array.from(groupsMap.values());
    const ownStoryGroup =
      allGroups.find(
        (group) => extractAuthorId(group.author as PopulatedStoryAuthor) === currentUserId
      ) ?? null;
    const followingStoryGroups = allGroups.filter(
      (group) => extractAuthorId(group.author as PopulatedStoryAuthor) !== currentUserId
    );

    res.status(200).json({
      success: true,
      ownStories: ownStoryGroup,
      feed: followingStoryGroups,
      activeAuthorsCount: allGroups.length,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const getUserStories = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userCheck = parseObjectIdParam(req.params.userId, 'Invalid user ID format');
    if (!userCheck.ok) {
      return next(userCheck.error);
    }

    const userExists = await User.exists({ _id: userCheck.objectId });
    if (!userExists) {
      return next(ApiError.notFound('User not found'));
    }

    const viewerId = resolveOptionalViewerId(req);
    const now = new Date();

    const rawStories = await Story.find({
      ...getActiveStoriesFilter(now),
      author: userCheck.objectId,
    })
      .sort({ createdAt: 1 })
      .populate('author', 'username fullName avatar')
      .lean<ActiveStoryLean[]>();

    const stories = rawStories.map((story) => formatStoryForViewer(story, viewerId));
    const hasActiveStory = stories.length > 0;
    const hasUnviewedStory = stories.some((s) => !s.isViewed);

    res.status(200).json({
      success: true,
      userId: userCheck.id,
      hasActiveStory,
      hasUnviewedStory,
      count: stories.length,
      stories,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const updateStoryCaption = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const storyCheck = parseObjectIdParam(req.params.storyId, 'Invalid story ID format');
    if (!storyCheck.ok) {
      return next(storyCheck.error);
    }

    const rawCaption: unknown = req.body?.caption;
    if (typeof rawCaption !== 'string') {
      return next(ApiError.badRequest('Story caption must be a string'));
    }

    const caption = rawCaption.trim();
    if (caption.length > MAX_STORY_CAPTION_LENGTH) {
      return next(
        ApiError.badRequest(`Story caption cannot exceed ${MAX_STORY_CAPTION_LENGTH} characters`)
      );
    }

    const now = new Date();
    const story: IStory | null = await Story.findOne({
      _id: storyCheck.objectId,
      ...getActiveStoriesFilter(now),
    });

    if (!story) {
      return next(ApiError.notFound('Story not found or already expired'));
    }

    if (story.author.toString() !== userId) {
      return next(ApiError.forbidden('You can only edit your own stories'));
    }

    story.caption = caption;
    await story.save();

    res.status(200).json({
      success: true,
      storyId: storyCheck.id,
      caption: story.caption,
    });
  } catch (error: unknown) {
    next(error);
  }
};
export const markStoryAsViewed = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const viewerId = resolveAuthorizedUserId(req);
    if (!viewerId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const storyCheck = parseObjectIdParam(req.params.storyId, 'Invalid story ID format');
    if (!storyCheck.ok) {
      return next(storyCheck.error);
    }

    const now = new Date();
    const story: IStory | null = await Story.findOne({
      _id: storyCheck.objectId,
      ...getActiveStoriesFilter(now),
    });

    if (!story) {
      return next(ApiError.notFound('Story not found or already expired'));
    }

    const updatedStory = await Story.findByIdAndUpdate(
      story._id,
      { $addToSet: { viewers: new mongoose.Types.ObjectId(viewerId) } },
      { new: true }
    ).lean<ActiveStoryLean | null>();

    const viewsCount = Array.isArray(updatedStory?.viewers) ? updatedStory.viewers.length : 1;

    res.status(200).json({
      success: true,
      storyId: storyCheck.id,
      isViewed: true,
      viewsCount,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const toggleStoryLike = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const storyCheck = parseObjectIdParam(req.params.storyId, 'Invalid story ID format');
    if (!storyCheck.ok) {
      return next(storyCheck.error);
    }

    const now = new Date();
    const story: IStory | null = await Story.findOne({
      _id: storyCheck.objectId,
      ...getActiveStoriesFilter(now),
    });

    if (!story) {
      return next(ApiError.notFound('Story not found or already expired'));
    }

    const userObjectId = new mongoose.Types.ObjectId(userId);
    const likesList = Array.isArray(story.likes) ? story.likes : [];
    const alreadyLiked = likesList.some((id) => String(id) === userId);

    const updatedStory = await Story.findByIdAndUpdate(
      story._id,
      alreadyLiked
        ? { $pull: { likes: userObjectId } }
        : { $addToSet: { likes: userObjectId } },
      { new: true }
    ).lean<ActiveStoryLean | null>();

    if (!alreadyLiked) {
      await createStoryNotification({
        recipientId: story.author,
        senderId: userId,
        storyId: story._id,
        kind: 'like',
      });
    }

    const updatedLikes = Array.isArray(updatedStory?.likes) ? updatedStory.likes : [];

    res.status(200).json({
      success: true,
      storyId: storyCheck.id,
      isLiked: !alreadyLiked,
      likesCount: updatedLikes.length,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const reactToStory = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const storyCheck = parseObjectIdParam(req.params.storyId, 'Invalid story ID format');
    if (!storyCheck.ok) {
      return next(storyCheck.error);
    }

    const rawEmoji: unknown = req.body?.emoji;
    if (typeof rawEmoji !== 'string' || rawEmoji.trim().length === 0) {
      return next(ApiError.badRequest('Reaction emoji is required'));
    }

    const emoji = rawEmoji.trim();
    if (emoji.length > MAX_REACTION_EMOJI_LENGTH) {
      return next(ApiError.badRequest('Reaction emoji is too long'));
    }

    const now = new Date();
    const story: IStory | null = await Story.findOne({
      _id: storyCheck.objectId,
      ...getActiveStoriesFilter(now),
    });

    if (!story) {
      return next(ApiError.notFound('Story not found or already expired'));
    }

    const newReaction: IStoryReaction = {
      user: new mongoose.Types.ObjectId(userId),
      emoji,
      createdAt: now,
    };

    const updatedStory = await Story.findByIdAndUpdate(
      story._id,
      { $push: { reactions: newReaction } },
      { new: true }
    ).lean<ActiveStoryLean | null>();

    await createStoryNotification({
      recipientId: story.author,
      senderId: userId,
      storyId: story._id,
      kind: 'reaction',
      text: emoji,
    });

    const reactions = Array.isArray(updatedStory?.reactions) ? updatedStory.reactions : [newReaction];

    res.status(201).json({
      success: true,
      storyId: storyCheck.id,
      emoji,
      reactionsCount: reactions.length,
      reactions,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const commentOnStory = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const storyCheck = parseObjectIdParam(req.params.storyId, 'Invalid story ID format');
    if (!storyCheck.ok) {
      return next(storyCheck.error);
    }

    const rawText: unknown = req.body?.text;
    if (typeof rawText !== 'string' || rawText.trim().length === 0) {
      return next(ApiError.badRequest('Comment text is required'));
    }

    const text = rawText.trim();
    if (text.length > MAX_STORY_COMMENT_LENGTH) {
      return next(
        ApiError.badRequest(`Comment text cannot exceed ${MAX_STORY_COMMENT_LENGTH} characters`)
      );
    }

    const now = new Date();
    const story: IStory | null = await Story.findOne({
      _id: storyCheck.objectId,
      ...getActiveStoriesFilter(now),
    });

    if (!story) {
      return next(ApiError.notFound('Story not found or already expired'));
    }

    await createStoryNotification({
      recipientId: story.author,
      senderId: userId,
      storyId: story._id,
      kind: 'comment',
      text,
    });

    res.status(201).json({
      success: true,
      storyId: storyCheck.id,
      text,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const deleteStory = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const storyCheck = parseObjectIdParam(req.params.storyId, 'Invalid story ID format');
    if (!storyCheck.ok) {
      return next(storyCheck.error);
    }

    const story: IStory | null = await Story.findById(storyCheck.objectId);
    if (!story) {
      return next(ApiError.notFound('Story not found'));
    }

    if (story.author.toString() !== userId) {
      return next(ApiError.forbidden('You can only delete your own stories'));
    }

    await story.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Story deleted successfully',
      deletedStoryId: storyCheck.id,
    });
  } catch (error: unknown) {
    next(error);
  }
};