import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../services/axios";
import { API_URL } from "../utils/constants";
import {
  getStoryRingStatus,
  type RawStoryApiItem,
  type StoryGroup,
  type StoryItem,
  type StoryRingStatus,
} from "../types/storyTypes";

function resolveMediaUrl(rawUrl?: string): string {
  if (!rawUrl) return "";

  if (
    rawUrl.startsWith("data:") ||
    rawUrl.startsWith("http://") ||
    rawUrl.startsWith("https://") ||
    rawUrl.startsWith("blob:")
  ) {
    return rawUrl;
  }

  const baseOrigin = API_URL.replace(/\/api\/?$/, "");
  const normalizedPath = rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`;
  return `${baseOrigin}${normalizedPath}`;
}

function resolveMediaType(
  rawItem: RawStoryApiItem,
  resolvedUrl: string,
): "image" | "video" {
  if (rawItem.mediaType === "video" || rawItem.mediaType === "image") {
    return rawItem.mediaType;
  }

  const lowerUrl = resolvedUrl.toLowerCase();
  if (
    lowerUrl.startsWith("data:video/") ||
    lowerUrl.endsWith(".mp4") ||
    lowerUrl.endsWith(".webm") ||
    lowerUrl.endsWith(".mov")
  ) {
    return "video";
  }

  return "image";
}

function mapRawStory(
  raw: RawStoryApiItem,
  userId: string,
  username: string,
  avatarUrl: string,
  index: number,
): StoryItem {
  const mediaUrl = resolveMediaUrl(raw.mediaUrl || raw.image);

  return {
    id: String(raw._id || raw.id || `${userId}-story-${index}`),
    authorId: userId,
    username,
    avatarUrl,
    mediaUrl,
    mediaType: resolveMediaType(raw, mediaUrl),
    caption: typeof raw.caption === "string" ? raw.caption : "",
    createdAt: raw.createdAt,
    expiresAt: raw.expiresAt,
    isViewed: Boolean(raw.isViewed),
    viewsCount: typeof raw.viewsCount === "number" ? raw.viewsCount : 0,
  };
}

export interface UseStoryAvatarParams {
  userId?: string;
  username?: string;
  fullName?: string;
  avatarUrl?: string;
  canManage?: boolean;
  initialHasStory?: boolean;
  initialIsSeen?: boolean;
}

export function useStoryAvatar({
  userId,
  username = "user",
  fullName,
  avatarUrl = "",
  canManage = false,
  initialHasStory = false,
  initialIsSeen = false,
}: UseStoryAvatarParams) {
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [hasActiveStory, setHasActiveStory] = useState<boolean>(initialHasStory);
  const [hasUnviewedStory, setHasUnviewedStory] = useState<boolean>(
    initialHasStory ? !initialIsSeen : false,
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  const resolvedAvatarUrl = useMemo(() => resolveMediaUrl(avatarUrl), [avatarUrl]);

  const refreshStories = useCallback(async () => {
    if (!userId) {
      setStories([]);
      setHasActiveStory(false);
      setHasUnviewedStory(false);
      return;
    }

    setIsLoading(true);
    try {
      const response = await api.get<{
        hasActiveStory?: boolean;
        hasUnviewedStory?: boolean;
        stories?: RawStoryApiItem[];
      }>(`/stories/user/${userId}`);

      const rawList = Array.isArray(response.data?.stories)
        ? response.data.stories
        : [];

      const mapped = rawList.map((item, idx) =>
        mapRawStory(item, userId, username, resolvedAvatarUrl, idx),
      );

      setStories(mapped);

      const active =
        typeof response.data?.hasActiveStory === "boolean"
          ? response.data.hasActiveStory
          : mapped.length > 0;
      setHasActiveStory(active);

      const unviewed =
        typeof response.data?.hasUnviewedStory === "boolean"
          ? response.data.hasUnviewedStory
          : mapped.some((story) => !story.isViewed);
      setHasUnviewedStory(active ? unviewed : false);
    } catch (error: unknown) {
      console.error("Failed to load user stories in useStoryAvatar:", error);
    } finally {
      setIsLoading(false);
    }
  }, [userId, username, resolvedAvatarUrl]);

  useEffect(() => {
    void refreshStories();
  }, [refreshStories]);

  const ringStatus: StoryRingStatus = useMemo(
    () => getStoryRingStatus(hasActiveStory || stories.length > 0, hasUnviewedStory),
    [hasActiveStory, stories.length, hasUnviewedStory],
  );

  const storyGroup: StoryGroup | null = useMemo(() => {
    if (!userId || stories.length === 0) {
      return null;
    }

    return {
      author: {
        id: userId,
        username,
        fullName,
        avatarUrl: resolvedAvatarUrl,
      },
      hasActiveStory: true,
      hasUnviewedStory,
      stories,
    };
  }, [userId, username, fullName, resolvedAvatarUrl, hasUnviewedStory, stories]);

  const markStoryViewed = useCallback(async (storyId: string) => {
    setStories((prev) => {
      const next = prev.map((item) =>
        item.id === storyId ? { ...item, isViewed: true } : item,
      );
      setHasUnviewedStory(next.some((item) => !item.isViewed));
      return next;
    });

    try {
      await api.patch(`/stories/${storyId}/view`);
    } catch (error: unknown) {
      console.error("Failed to mark story as viewed:", error);
    }
  }, []);

  const uploadStoryFiles = useCallback(
    async (files: File[]): Promise<boolean> => {
      if (!canManage || files.length === 0 || isUploading) {
        return false;
      }

      setIsUploading(true);
      try {
        for (const file of files) {
          const formData = new FormData();
          formData.append("image", file);
          await api.post("/stories", formData, {
            headers: { "Content-Type": "multipart/form-data" },
          });
        }
        await refreshStories();
        return true;
      } catch (error: unknown) {
        console.error("Failed to upload story files:", error);
        return false;
      } finally {
        setIsUploading(false);
      }
    },
    [canManage, isUploading, refreshStories],
  );

  const updateStoryCaption = useCallback(
    async (storyId: string, caption: string): Promise<boolean> => {
      if (!canManage) return false;

      const trimmed = caption.trim();
      try {
        await api.patch(`/stories/${storyId}`, { caption: trimmed });
        setStories((prev) =>
          prev.map((item) =>
            item.id === storyId ? { ...item, caption: trimmed } : item,
          ),
        );
        return true;
      } catch (error: unknown) {
        console.error("Failed to update story caption:", error);
        return false;
      }
    },
    [canManage],
  );

  const deleteStoryById = useCallback(
    async (storyId: string): Promise<boolean> => {
      if (!canManage) return false;

      try {
        await api.delete(`/stories/${storyId}`);
        await refreshStories();
        return true;
      } catch (error: unknown) {
        console.error("Failed to delete story:", error);
        return false;
      }
    },
    [canManage, refreshStories],
  );

  return {
    stories,
    storyGroup,
    ringStatus,
    hasActiveStory: hasActiveStory || stories.length > 0,
    hasUnviewedStory,
    isLoading,
    isUploading,
    refreshStories,
    markStoryViewed,
    uploadStoryFiles,
    updateStoryCaption,
    deleteStoryById,
  };
}