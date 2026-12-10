export type StoryRingStatus = "none" | "unviewed" | "viewed";

export interface StoryAuthor {
  id: string;
  username: string;
  fullName?: string;
  avatarUrl?: string;
}

export interface StoryReactionItem {
  userId: string;
  emoji: string;
  createdAt?: string;
}

export interface StoryItem {
  id: string;
  authorId: string;
  username: string;
  avatarUrl?: string;
  mediaUrl: string;
  mediaType: "image" | "video";
  caption: string;
  createdAt?: string;
  expiresAt?: string;
  isViewed: boolean;
  viewsCount: number;
  isLiked?: boolean;
  likesCount?: number;
  reactions?: StoryReactionItem[];
}

export interface StoryGroup {
  author: StoryAuthor;
  hasActiveStory: boolean;
  hasUnviewedStory: boolean;
  stories: StoryItem[];
}

export interface RawStoryApiItem {
  _id?: string;
  id?: string;
  image?: string;
  mediaUrl?: string;
  mediaType?: "image" | "video";
  caption?: string;
  createdAt?: string;
  expiresAt?: string;
  isViewed?: boolean;
  viewsCount?: number;
}

export interface RawStoryApiGroup {
  author?: {
    _id?: string;
    id?: string;
    username?: string;
    fullName?: string;
    avatar?: string;
  };
  hasActiveStory?: boolean;
  hasUnviewedStory?: boolean;
  stories?: RawStoryApiItem[];
}

export function getStoryRingStatus(
  hasActiveStory: boolean,
  hasUnviewedStory: boolean,
): StoryRingStatus {
  if (!hasActiveStory) {
    return "none";
  }

  if (hasUnviewedStory) {
    return "unviewed";
  }

  return "viewed";
}

export function getStoryInitials(username?: string, fullName?: string): string {
  const source = (fullName || username || "U").trim();
  if (!source) return "U";

  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  return source.slice(0, 2).toUpperCase();
}