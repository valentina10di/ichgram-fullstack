import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import { fetchFeedPosts } from "../../redux/thunks/postsThunks";
import { PostCard, type FeedPost } from "../../components/post/PostCard";
import {
  PostModal,
  type PostModalAuthorData,
  type PostModalPostData,
} from "../../components/post/PostModal";
import { StoryViewerModal } from "../../components/stories/StoryViewerModal";
import type { StoryGroup } from "../../types/storyTypes";
import api from "../../services/axios";
import { API_ROUTES } from "../../utils/constants";
import updatesDoneIcon from "../../assets/updates-done-icon.svg";
import styles from "./HomePage.module.css";

type PostAuthorLike = {
  _id?: string;
  id?: string;
  username?: string;
  avatar?: string;
};

type PostWithOptionalId = FeedPost & {
  _id?: string;
  userId?: string;
  author?: PostAuthorLike | string;
};

type StoryAuthorPayload = {
  _id?: string;
  id?: string;
  username?: string;
  fullName?: string;
  avatar?: string;
};

type StoryItemPayload = {
  _id?: string;
  id?: string;
  image?: string;
  imageUrl?: string;
  mediaUrl?: string;
  mediaType?: "image" | "video";
  caption?: string;
  createdAt?: string;
  expiresAt?: string;
  isViewed?: boolean;
  viewedByMe?: boolean;
  seen?: boolean;
  likesCount?: number;
  isLiked?: boolean;
  viewsCount?: number;
};

type StoryGroupPayload = {
  author?: StoryAuthorPayload | string;
  hasActiveStory?: boolean;
  hasUnviewedStory?: boolean;
  stories?: StoryItemPayload[];
};

type StoriesFeedResponse = {
  success?: boolean;
  ownStories?: StoryGroupPayload | null;
  feed?: StoryGroupPayload[];
};

function resolvePostAuthorId(post: PostWithOptionalId): string | undefined {
  if (post.authorId) return String(post.authorId);
  if (post.userId) return String(post.userId);
  if (typeof post.author === "string") return post.author;
  if (post.author && typeof post.author === "object") {
    const rawId = post.author._id ?? post.author.id;
    return rawId ? String(rawId) : undefined;
  }
  return undefined;
}

function resolvePostAuthorUsername(post: PostWithOptionalId): string {
  if (post.username) return String(post.username);
  if (post.author && typeof post.author === "object" && post.author.username) {
    return String(post.author.username);
  }
  return "";
}

function resolveStoryMediaType(
  rawStory: StoryItemPayload,
  mediaUrl: string,
): "image" | "video" {
  if (rawStory.mediaType === "video" || rawStory.mediaType === "image") {
    return rawStory.mediaType;
  }

  const lower = mediaUrl.toLowerCase();
  if (
    lower.startsWith("data:video/") ||
    lower.endsWith(".mp4") ||
    lower.endsWith(".webm") ||
    lower.endsWith(".mov")
  ) {
    return "video";
  }

  return "image";
}

function buildAuthorInitials(username?: string): string {
  const source = (username || "U").trim();
  if (!source) return "U";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function HomePage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const postsState = useAppSelector((state) => state.posts);
  const authUser = useAppSelector((state) => state.auth?.user);

  const reduxPosts: PostWithOptionalId[] = useMemo(
    () => (Array.isArray(postsState?.items) ? postsState.items : []),
    [postsState?.items],
  );
  const isLoading: boolean = Boolean(postsState?.isLoading);
  const error: string | null = postsState?.error ?? null;

  const [feedOverrides, setFeedOverrides] = useState<
    Record<string, Partial<FeedPost>>
  >({});
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [rawStoryGroups, setRawStoryGroups] = useState<StoryGroupPayload[]>([]);
  const [viewedStoryIds, setViewedStoryIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [storyViewerState, setStoryViewerState] = useState<{
    groupIndex: number;
    storyIndex: number;
  } | null>(null);

  const currentUserId = String(
    (authUser as { _id?: string; id?: string } | null)?._id ??
      (authUser as { _id?: string; id?: string } | null)?.id ??
      "",
  );
  const currentUsername = String(
    (authUser as { username?: string } | null)?.username ?? "",
  );
  const currentUserAvatar = String(
    (authUser as { avatar?: string } | null)?.avatar ?? "",
  );

  useEffect(() => {
    void dispatch(fetchFeedPosts());
  }, [dispatch]);

  useEffect(() => {
    let isCancelled = false;

    const loadStoriesFeed = async () => {
      try {
        const response = await api.get<StoriesFeedResponse>(
          `${API_ROUTES.STORIES}/feed`,
        );
        const feedGroups = Array.isArray(response.data?.feed)
          ? response.data.feed
          : [];

        if (!isCancelled) {
          setRawStoryGroups(feedGroups);
        }
      } catch (err: unknown) {
        console.error("Failed to load stories feed:", err);
        if (!isCancelled) {
          setRawStoryGroups([]);
        }
      }
    };

    void loadStoriesFeed();

    return () => {
      isCancelled = true;
    };
  }, []);

  const normalizedPosts: FeedPost[] = useMemo(
    () =>
      reduxPosts.map((post, index) => {
        const id = String(post.id ?? post._id ?? index);
        const resolvedAuthorId = resolvePostAuthorId(post);
        const resolvedUsername = resolvePostAuthorUsername(post);
        const override = feedOverrides[id] ?? {};

        return {
          ...post,
          ...override,
          id,
          username: override.username ?? resolvedUsername,
          authorId: override.authorId ?? resolvedAuthorId,
          commentsCount:
            typeof override.commentsCount === "number"
              ? override.commentsCount
              : (post.commentsCount ?? 0),
        };
      }),
    [reduxPosts, feedOverrides],
  );

  const visibleFeedPosts: FeedPost[] = useMemo(() => {
    const normalizedCurrentUsername = currentUsername.trim().toLowerCase();

    return normalizedPosts.filter((post) => {
      const postAuthorId = post.authorId ? String(post.authorId) : "";
      const postUsername = (post.username || "").trim().toLowerCase();

      if (currentUserId && postAuthorId && postAuthorId === currentUserId) {
        return false;
      }

      if (
        normalizedCurrentUsername &&
        postUsername &&
        postUsername === normalizedCurrentUsername
      ) {
        return false;
      }

      return true;
    });
  }, [normalizedPosts, currentUserId, currentUsername]);

  const storyGroups: StoryGroup[] = useMemo(() => {
    const groups: StoryGroup[] = [];

    for (const rawGroup of rawStoryGroups) {
      const rawItems = Array.isArray(rawGroup.stories) ? rawGroup.stories : [];
      if (rawGroup.hasActiveStory === false || rawItems.length === 0) {
        continue;
      }

      const authorObj =
        rawGroup.author && typeof rawGroup.author === "object"
          ? rawGroup.author
          : undefined;
      const groupAuthorId = String(
        authorObj?._id ??
          authorObj?.id ??
          (typeof rawGroup.author === "string" ? rawGroup.author : ""),
      );
      const groupUsername = String(authorObj?.username ?? "user");
      const groupAvatarUrl = String(authorObj?.avatar ?? "");

      const mappedStories = rawItems.map((item, idx) => {
        const storyId = String(
          item._id ?? item.id ?? `${groupAuthorId || groupUsername}-story-${idx}`,
        );
        const mediaUrl = String(item.image ?? item.mediaUrl ?? item.imageUrl ?? "");
        const viewed =
          Boolean(item.isViewed ?? item.viewedByMe ?? item.seen) ||
          viewedStoryIds.has(storyId);

        return {
          id: storyId,
          authorId: groupAuthorId,
          username: groupUsername,
          avatarUrl: groupAvatarUrl,
          mediaUrl,
          mediaType: resolveStoryMediaType(item, mediaUrl),
          caption: typeof item.caption === "string" ? item.caption : "",
          createdAt: item.createdAt,
          expiresAt: item.expiresAt,
          isViewed: viewed,
          likesCount: typeof item.likesCount === "number" ? item.likesCount : 0,
          isLiked: Boolean(item.isLiked),
          viewsCount: typeof item.viewsCount === "number" ? item.viewsCount : 0,
        };
      });

      groups.push({
        author: {
          id: groupAuthorId,
          username: groupUsername,
          fullName: authorObj?.fullName,
          avatarUrl: groupAvatarUrl,
        },
        hasActiveStory: true,
        hasUnviewedStory: mappedStories.some((item) => !item.isViewed),
        stories: mappedStories,
      });
    }

    return groups;
  }, [rawStoryGroups, viewedStoryIds]);

  const findStoryGroupIndexByPost = useCallback(
    (post: FeedPost): number => {
      const targetAuthorId = post.authorId ? String(post.authorId) : "";
      const targetUsername = (post.username || "").trim().toLowerCase();

      return storyGroups.findIndex((group) => {
        if (targetAuthorId && group.author.id === targetAuthorId) {
          return true;
        }
        if (
          targetUsername &&
          group.author.username.trim().toLowerCase() === targetUsername
        ) {
          return true;
        }
        return false;
      });
    },
    [storyGroups],
  );

  const navigateToAuthorProfile = useCallback(
    (authorId?: string) => {
      if (!authorId) return;
      if (currentUserId && String(authorId) === currentUserId) {
        navigate("/profile");
      } else {
        navigate(`/profile/${authorId}`);
      }
    },
    [currentUserId, navigate],
  );

  const handleAvatarClick = useCallback(
    (post: FeedPost) => {
      const groupIdx = findStoryGroupIndexByPost(post);
      if (groupIdx !== -1) {
        const firstUnreadIdx = storyGroups[groupIdx].stories.findIndex(
          (item) => !item.isViewed,
        );
        setStoryViewerState({
          groupIndex: groupIdx,
          storyIndex: firstUnreadIdx >= 0 ? firstUnreadIdx : 0,
        });
        return;
      }

      navigateToAuthorProfile(post.authorId);
    },
    [findStoryGroupIndexByPost, storyGroups, navigateToAuthorProfile],
  );

  const handleAuthorNameClick = useCallback(
    (post: FeedPost) => {
      navigateToAuthorProfile(post.authorId);
    },
    [navigateToAuthorProfile],
  );

  const handleStoryViewed = useCallback(
    async (_authorId: string, storyId: string) => {
      setViewedStoryIds((prev) => {
        if (prev.has(storyId)) return prev;
        const next = new Set(prev);
        next.add(storyId);
        return next;
      });

      try {
        await api.patch(`${API_ROUTES.STORIES}/${storyId}/view`);
      } catch (err: unknown) {
        console.error("Failed to mark story as viewed:", err);
      }
    },
    [],
  );

  const handleToggleStoryLike = useCallback(
    async (storyId: string): Promise<boolean> => {
      try {
        const response = await api.patch<{
          success?: boolean;
          storyId?: string;
          isLiked?: boolean;
          likesCount?: number;
        }>(`/stories/${storyId}/like`);

        const data = response.data;
        if (data && data.success === false) {
          return false;
        }

        setRawStoryGroups((prevGroups) =>
          prevGroups.map((group) => ({
            ...group,
            stories: Array.isArray(group.stories)
              ? group.stories.map((item) => {
                  const currentId = String(item._id ?? item.id ?? "");
                  if (currentId !== storyId) return item;

                  const fallbackLiked = !Boolean(item.isLiked);
                  const nextLiked =
                    typeof data?.isLiked === "boolean"
                      ? data.isLiked
                      : fallbackLiked;
                  const currentCount =
                    typeof item.likesCount === "number" ? item.likesCount : 0;
                  const nextCount =
                    typeof data?.likesCount === "number"
                      ? data.likesCount
                      : nextLiked
                        ? currentCount + 1
                        : Math.max(0, currentCount - 1);

                  return {
                    ...item,
                    isLiked: nextLiked,
                    likesCount: nextCount,
                  };
                })
              : group.stories,
          })),
        );

        return true;
      } catch (err: unknown) {
        console.error("Failed to toggle story like:", err);
        return false;
      }
    },
    [],
  );

  const selectedFeedPost: FeedPost | null = useMemo(
    () => normalizedPosts.find((p) => p.id === selectedPostId) ?? null,
    [normalizedPosts, selectedPostId],
  );

  const handleCommentsSync = useCallback(
    (targetPostId: string, nextComments: { length: number }) => {
      setFeedOverrides((prev) => ({
        ...prev,
        [targetPostId]: {
          ...prev[targetPostId],
          commentsCount: nextComments.length,
        },
      }));
    },
    [],
  );

  const handlePostLikeSync = useCallback(
    (targetPostId: string, nextLikesCount: number, nextIsLiked?: boolean) => {
      setFeedOverrides((prev) => ({
        ...prev,
        [targetPostId]: {
          ...prev[targetPostId],
          likesCount: nextLikesCount,
          ...(typeof nextIsLiked === "boolean" ? { isLiked: nextIsLiked } : {}),
        },
      }));
    },
    [],
  );

  const handlePostUpdated = useCallback(
    (targetPostId: string, updatedCaption: string) => {
      setFeedOverrides((prev) => ({
        ...prev,
        [targetPostId]: {
          ...prev[targetPostId],
          caption: updatedCaption,
        },
      }));
    },
    [],
  );

  const handlePostDeleted = useCallback(
    (targetPostId: string) => {
      setSelectedPostId((current) =>
        current === targetPostId ? null : current,
      );
      void dispatch(fetchFeedPosts());
    },
    [dispatch],
  );

  const handleFollowChange = useCallback(
    (targetAuthorId: string | undefined, nextFollowing: boolean) => {
      if (!targetAuthorId) return;

      setFeedOverrides((prev) => {
        const nextMap = { ...prev };
        for (const item of normalizedPosts) {
          if (item.authorId === targetAuthorId) {
            nextMap[item.id] = {
              ...nextMap[item.id],
              isFollowing: nextFollowing,
            };
          }
        }
        return nextMap;
      });

      window.dispatchEvent(
        new CustomEvent("follow:changed", {
          detail: { targetUserId: targetAuthorId, isFollowing: nextFollowing },
        }),
      );
    },
    [normalizedPosts],
  );

  const modalPostData: PostModalPostData | null = useMemo(() => {
    if (!selectedFeedPost) return null;
    return {
      id: selectedFeedPost.id,
      imageUrl: selectedFeedPost.mediaUrl || selectedFeedPost.imageUrl || "",
      imageAlt: selectedFeedPost.imageAlt,
      mediaType: selectedFeedPost.mediaType,
      caption: selectedFeedPost.caption,
      timeAgo: selectedFeedPost.timeAgo,
      likesCount: selectedFeedPost.likesCount,
      isLiked: selectedFeedPost.isLiked,
      comments: [],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPostId]);

  const isOwnSelectedPost = Boolean(
    currentUserId &&
      selectedFeedPost?.authorId &&
      currentUserId === selectedFeedPost.authorId,
  );

  const modalAuthorData: PostModalAuthorData = useMemo(
    () => ({
      id: selectedFeedPost?.authorId ?? "",
      username: selectedFeedPost?.username ?? "user",
      avatarUrl: selectedFeedPost?.avatarUrl,
      avatarText: buildAuthorInitials(selectedFeedPost?.username),
      isFollowing: Boolean(selectedFeedPost?.isFollowing),
      canEdit: isOwnSelectedPost,
    }),
    [
      selectedFeedPost?.authorId,
      selectedFeedPost?.username,
      selectedFeedPost?.avatarUrl,
      selectedFeedPost?.isFollowing,
      isOwnSelectedPost,
    ],
  );

  const handleCloseModal = useCallback(() => {
    setSelectedPostId(null);
  }, []);

  const handleModalFollowChange = useCallback(
    (nextFollowing: boolean) => {
      handleFollowChange(selectedFeedPost?.authorId, nextFollowing);
    },
    [handleFollowChange, selectedFeedPost?.authorId],
  );

  return (
    <section className={styles.homePage} aria-label="Home feed">
      {isLoading && <p className={styles.statusText}>Loading...</p>}

      {error && <p className={styles.errorText}>{error}</p>}

      <div className={styles.postsGrid}>
        {visibleFeedPosts.map((post) => {
          const groupIdx = findStoryGroupIndexByPost(post);
          const matchedGroup = groupIdx !== -1 ? storyGroups[groupIdx] : null;
          return (
            <PostCard
              key={post.id}
              post={post}
              hasStory={Boolean(matchedGroup)}
              hasUnreadStory={Boolean(matchedGroup?.hasUnviewedStory)}
              onAvatarClick={() => handleAvatarClick(post)}
              onAuthorClick={() => handleAuthorNameClick(post)}
              onOpenPost={(clickedPost) => setSelectedPostId(clickedPost.id)}
            />
          );
        })}
      </div>

      {!isLoading && !error && visibleFeedPosts.length > 0 && (
        <div className={styles.endOfFeed}>
          <img
            src={updatesDoneIcon}
            alt=""
            aria-hidden="true"
            className={styles.doneIcon}
          />
          <h2 className={styles.doneTitle}>You&apos;ve seen all the updates</h2>
          <p className={styles.doneSubtitle}>You have viewed all new publications</p>
        </div>
      )}

      {storyViewerState && storyGroups.length > 0 && (
        <StoryViewerModal
          groups={storyGroups}
          initialGroupIndex={storyViewerState.groupIndex}
          initialStoryIndex={storyViewerState.storyIndex}
          canManage={false}
          onClose={() => setStoryViewerState(null)}
          onStoryViewed={handleStoryViewed}
          onToggleLike={handleToggleStoryLike}
        />
      )}

      <PostModal
        post={modalPostData}
        author={modalAuthorData}
        currentUserId={currentUserId}
        currentUsername={currentUsername}
        currentUserAvatar={currentUserAvatar}
        onClose={handleCloseModal}
        onCommentsSync={handleCommentsSync}
        onPostLikeSync={handlePostLikeSync}
        onPostUpdated={handlePostUpdated}
        onPostDeleted={handlePostDeleted}
        onFollowChange={handleModalFollowChange}
      />
    </section>
  );
}

