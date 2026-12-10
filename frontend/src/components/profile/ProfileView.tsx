import {
  type ChangeEvent,
  type SyntheticEvent,
  type TouchEvent as ReactTouchEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import EmojiPicker, { Theme, type EmojiClickData } from "emoji-picker-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import api from "../../services/axios";
import { socket } from "../../services/socket";
import { API_URL } from "../../utils/constants";
import { usePostComments } from "../../hooks/usePostComments";
import { useStoryAvatar } from "../../hooks/useStoryAvatar";
import { StoryViewerModal } from "../stories/StoryViewerModal";
import Button from "../button/Button";
import { LikeButton } from "../like/LikeButton";
import { FollowButton } from "../follow/FollowButton";
import { CommentItem, type CommentItemData } from "../comment/CommentItem";

import websiteIcon from "../../assets/websiteIcon.svg";
import smileIcon from "../../assets/icons/smileIcon.svg";
import styles from "./ProfileView.module.css";

const BIO_PREVIEW_LIMIT = 115;
const MAX_COMMENT_LENGTH = 1000;
const EMPTY_COMMENTS: CommentItemData[] = [];

export interface PostModalComment {
  id: string;
  username: string;
  avatarUrl: string;
  text: string;
  timeAgo: string;
  likesCount: number;
  isLiked?: boolean;
}

export interface ProfilePostItem {
  id: string;
  imageUrl: string;
  imageAlt: string;
  mediaType?: "image" | "video";
  caption: string;
  timeAgo: string;
  likesCount: number;
  isLiked?: boolean;
  comments: PostModalComment[];
}

export interface UserProfileData {
  id: string;
  username: string;
  fullName?: string;
  avatarText: string;
  avatarUrl?: string;
  hasActiveStory: boolean;
  hasStory?: boolean;
  isStorySeen?: boolean;
  isOwnProfile: boolean;
  isFollowing: boolean;
  postsCount: number;
  followersCount: number;
  followingCount: number;
  bio?: string;
  websiteLabel: string;
  websiteUrl: string;
  posts: ProfilePostItem[];
}

interface BackendComment {
  _id?: string;
  id?: string;
  text?: string;
  createdAt?: string;
  likesCount?: number;
  likes?: unknown[];
  isLiked?: boolean;
  author?: {
    _id?: string;
    id?: string;
    username?: string;
    avatar?: string;
  };
  user?: {
    _id?: string;
    id?: string;
    username?: string;
    avatar?: string;
  };
}

function resolveMediaSrc(rawSrc?: string): string {
  if (!rawSrc) return "";
  if (
    rawSrc.startsWith("data:") ||
    rawSrc.startsWith("http://") ||
    rawSrc.startsWith("https://") ||
    rawSrc.startsWith("blob:")
  ) {
    return rawSrc;
  }

  const baseOrigin = API_URL.replace(/\/api\/?$/, "");
  const normalizedPath = rawSrc.startsWith("/") ? rawSrc : `/${rawSrc}`;
  return `${baseOrigin}${normalizedPath}`;
}

function buildAvatarInitials(username?: string, fullName?: string): string {
  const source = (fullName || username || "U").trim();
  if (!source) return "U";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatRelativeTime(isoDate?: string): string {
  if (!isoDate) return "Just now";
  const timestamp = new Date(isoDate).getTime();
  if (Number.isNaN(timestamp)) return "Just now";

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 1) return "Just now";
  if (diffSeconds < 60) return `${diffSeconds}s`;

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h`;

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d`;
}

function mapCreatedCommentFromRaw(
  raw: unknown,
  fallbackUsername: string,
  fallbackAvatar: string,
): CommentItemData {
  const comment = (raw || {}) as BackendComment;
  const authorObj = comment.author || comment.user;
  const username = authorObj?.username || fallbackUsername;
  const avatarUrl = resolveMediaSrc(authorObj?.avatar) || fallbackAvatar;
  const likesCount =
    typeof comment.likesCount === "number"
      ? comment.likesCount
      : Array.isArray(comment.likes)
        ? comment.likes.length
        : 0;

  return {
    id: String(comment._id || comment.id || Math.random()),
    username,
    avatarUrl,
    text: comment.text || "",
    timeAgo: formatRelativeTime(comment.createdAt),
    likesCount,
    isLiked: Boolean(comment.isLiked),
  };
}

function formatStatNumber(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export interface ProfileViewProps {
  profile?: UserProfileData;
  showEditButton?: boolean;
  mode?: "own" | "other";
  currentUserId?: string;
  currentUsername?: string;
  currentUserAvatar?: string;
  onMessageClick?: () => void;
}

export function ProfileView({
  profile: externalProfile,
  showEditButton = false,
  mode,
  currentUserId = "",
  currentUsername = "",
  currentUserAvatar = "",
  onMessageClick,
}: ProfileViewProps) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();

  const [profileData, setProfileData] = useState<UserProfileData | null>(
    externalProfile ?? null,
  );
  const [isLoading] = useState<boolean>(!externalProfile && !id);
  const [errorMessage] = useState<string | null>(
    !externalProfile && !id ? "Profile not found." : null,
  );

  const canEditProfile =
    mode === "own" || showEditButton || Boolean(profileData?.isOwnProfile);
  const initialHasStory = Boolean(
    profileData?.hasStory ?? profileData?.hasActiveStory,
  );

  const [isFollowing, setIsFollowing] = useState<boolean>(
    Boolean(externalProfile?.isFollowing),
  );
  const [followersCount, setFollowersCount] = useState<number>(
    externalProfile?.followersCount ?? 0,
  );
  const [followingCount, setFollowingCount] = useState<number>(
    externalProfile?.followingCount ?? 0,
  );
  const [isStorySeen, setIsStorySeen] = useState<boolean>(
    Boolean(externalProfile?.isStorySeen),
  );
  const [isStoryViewerOpen, setIsStoryViewerOpen] = useState<boolean>(false);
  const [storyLikesMap, setStoryLikesMap] = useState<
    Record<string, { isLiked: boolean; likesCount: number }>
  >({});

  useEffect(() => {
    if (!profileData?.id) return;
    let isCancelled = false;

    const loadProfileStoryLikes = async () => {
      try {
        const res = await api.get<{
          stories?: Array<{
            _id?: string;
            id?: string;
            isLiked?: boolean;
            likesCount?: number;
            likes?: unknown[];
          }>;
        }>(`/stories/user/${profileData.id}`);

        if (isCancelled || !Array.isArray(res.data?.stories)) return;

        const nextMap: Record<string, { isLiked: boolean; likesCount: number }> =
          {};
        for (const raw of res.data.stories) {
          const storyId = String(raw._id || raw.id || "");
          if (!storyId) continue;
          const likesCount =
            typeof raw.likesCount === "number"
              ? raw.likesCount
              : Array.isArray(raw.likes)
                ? raw.likes.length
                : 0;
          nextMap[storyId] = {
            isLiked: Boolean(raw.isLiked),
            likesCount,
          };
        }
        setStoryLikesMap(nextMap);
      } catch (err) {
        console.error("Failed to load profile story likes:", err);
      }
    };

    void loadProfileStoryLikes();
    return () => {
      isCancelled = true;
    };
  }, [profileData?.id]);
  const [isBioExpanded, setIsBioExpanded] = useState<boolean>(false);
  const [selectedPost, setSelectedPost] = useState<ProfilePostItem | null>(
    null,
  );
  const [isPostLiked, setIsPostLiked] = useState<boolean>(false);
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState<boolean>(false);

  const [isPostActionsOpen, setIsPostActionsOpen] = useState<boolean>(false);
  const [isEditingPost, setIsEditingPost] = useState<boolean>(false);
  const [editCaptionInput, setEditCaptionInput] = useState<string>("");
  const [isPostSaving, setIsPostSaving] = useState<boolean>(false);
  const [isPostDeleting, setIsPostDeleting] = useState<boolean>(false);
  const [copyToastMessage, setCopyToastMessage] = useState<string | null>(null);

  const [isMobile, setIsMobile] = useState<boolean>(
    () => window.innerWidth <= 640,
  );

  const commentInputRef = useRef<HTMLInputElement | null>(null);
  const storyFileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((message: string) => {
    setCopyToastMessage(message);
    window.setTimeout(() => {
      setCopyToastMessage((current) => (current === message ? null : current));
    }, 2200);
  }, []);

  const {
    storyGroup: profileStoryGroup,
    ringStatus: storyRingStatus,
    isUploading: isStoryUploading,
    uploadStoryFiles,
    updateStoryCaption,
    deleteStoryById,
    markStoryViewed,
  } = useStoryAvatar({
    userId: profileData?.id,
    username: profileData?.username,
    fullName: profileData?.fullName,
    avatarUrl: profileData?.avatarUrl,
    canManage: canEditProfile,
    initialHasStory,
    initialIsSeen: isStorySeen,
  });

  useEffect(() => {
    if (!externalProfile) return;
    setProfileData(externalProfile);
    setIsFollowing(externalProfile.isFollowing);
    setFollowersCount(externalProfile.followersCount);
    setFollowingCount(externalProfile.followingCount);
    setIsStorySeen(Boolean(externalProfile.isStorySeen));
    setIsBioExpanded(false);
    setIsPostActionsOpen(false);
    setIsEditingPost(false);
    setSelectedPost((prev) => {
      if (!prev) return null;
      const updated = externalProfile.posts.find((item) => item.id === prev.id);
      return updated ?? null;
    });
  }, [externalProfile]);

  const handleCommentsSync = useCallback(
    (targetPostId: string, nextComments: CommentItemData[]) => {
      setSelectedPost((prev) =>
        prev && prev.id === targetPostId
          ? { ...prev, comments: nextComments }
          : prev,
      );

      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              posts: prev.posts.map((post) =>
                post.id === targetPostId
                  ? { ...post, comments: nextComments }
                  : post,
              ),
            }
          : prev,
      );
    },
    [],
  );

  const handlePostLikeSync = useCallback(
    (
      targetPostId: string,
      nextLikesCount: number,
      nextIsLiked?: boolean,
    ) => {
      setSelectedPost((prev) => {
        if (!prev || prev.id !== targetPostId) return prev;
        if (typeof nextIsLiked === "boolean") {
          setIsPostLiked(nextIsLiked);
        }
        return {
          ...prev,
          likesCount: nextLikesCount,
          isLiked:
            typeof nextIsLiked === "boolean" ? nextIsLiked : prev.isLiked,
        };
      });

      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              posts: prev.posts.map((post) =>
                post.id === targetPostId
                  ? {
                      ...post,
                      likesCount: nextLikesCount,
                      isLiked:
                        typeof nextIsLiked === "boolean"
                          ? nextIsLiked
                          : post.isLiked,
                    }
                  : post,
              ),
            }
          : prev,
      );
    },
    [],
  );

  const {
    comments: modalComments,
    commentInput,
    setCommentInput,
    swipingId: swipingCommentId,
    swipeOffsetX,
    handleAddComment: submitComment,
    handleDeleteComment,
    handleCommentLikeChange,
    handleTouchStart: handleCommentTouchStart,
    handleTouchMove: handleCommentTouchMove,
    handleTouchEnd: handleCommentTouchEnd,
  } = usePostComments({
    postId: selectedPost?.id,
    initialComments: selectedPost?.comments ?? EMPTY_COMMENTS,
    currentUserId,
    currentUsername: currentUsername || profileData?.username || "user",
    currentAvatarUrl: currentUserAvatar || profileData?.avatarUrl || "",
    isMobile,
    mapCreatedComment: mapCreatedCommentFromRaw,
    onCommentsSync: handleCommentsSync,
    onPostLikeSync: handlePostLikeSync,
    onError: showToast,
    onCommentAdded: () => setIsEmojiPickerOpen(false),
  });

  useEffect(() => {
    if (!selectedPost?.id) return;

    const targetPostId = selectedPost.id;
    const handleSocketPostLiked = (payload: {
      postId?: string;
      likesCount?: number;
      liked?: boolean;
    }) => {
      if (String(payload?.postId || "") !== targetPostId) return;
      if (typeof payload.likesCount === "number") {
        handlePostLikeSync(targetPostId, payload.likesCount, payload.liked);
      }
    };

    socket.on("post_liked", handleSocketPostLiked);
    return () => {
      socket.off("post_liked", handleSocketPostLiked);
    };
  }, [selectedPost?.id, handlePostLikeSync]);

  useEffect(() => {
    if (!selectedPost) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (isEditingPost) {
          setIsEditingPost(false);
        } else if (isPostActionsOpen) {
          setIsPostActionsOpen(false);
        } else if (isEmojiPickerOpen) {
          setIsEmojiPickerOpen(false);
        } else {
          setSelectedPost(null);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedPost, isEditingPost, isPostActionsOpen, isEmojiPickerOpen]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 640px)");
    const handleChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);

    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  const handleOpenPostModal = useCallback(
    (post: ProfilePostItem) => {
      setSelectedPost(post);
      setIsPostLiked(Boolean(post.isLiked));
      setCommentInput("");
      setIsEmojiPickerOpen(false);
      setIsPostActionsOpen(false);
      setIsEditingPost(false);
      setEditCaptionInput(post.caption);
    },
    [setCommentInput],
  );

  useEffect(() => {
    const state = location.state as { openPostId?: string } | null;
    const targetPostId = state?.openPostId;
    if (!targetPostId || !profileData?.posts?.length) return;

    const foundPost = profileData.posts.find((p) => p.id === targetPostId);
    if (foundPost) {
      handleOpenPostModal(foundPost);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [
    location.state,
    location.pathname,
    profileData?.posts,
    navigate,
    handleOpenPostModal,
  ]);

  const applyFollowState = useCallback(
    (nextFollowing: boolean, serverFollowersCount?: number) => {
      setIsFollowing((prevFollowing) => {
        if (prevFollowing === nextFollowing) {
          if (typeof serverFollowersCount === "number") {
            setFollowersCount(serverFollowersCount);
          }
          return prevFollowing;
        }

        const delta = nextFollowing ? 1 : -1;
        setFollowersCount((prevCount) => {
          if (typeof serverFollowersCount === "number") {
            return serverFollowersCount;
          }
          return Math.max(0, prevCount + delta);
        });

        return nextFollowing;
      });
    },
    [],
  );

  useEffect(() => {
    if (!profileData?.id) return;

    const handleExternalFollowChanged = (event: Event) => {
      const customEvent = event as CustomEvent<{
        targetUserId?: string;
        isFollowing?: boolean;
        followersCount?: number;
      }>;
      const detail = customEvent.detail;
      if (!detail || detail.targetUserId !== profileData.id) return;

      if (typeof detail.isFollowing === "boolean") {
        applyFollowState(detail.isFollowing, detail.followersCount);
      } else if (typeof detail.followersCount === "number") {
        setFollowersCount(detail.followersCount);
      }
    };

    window.addEventListener("follow:changed", handleExternalFollowChanged);
    return () => {
      window.removeEventListener("follow:changed", handleExternalFollowChanged);
    };
  }, [profileData?.id, applyFollowState]);

  const handleOpenMessages = () => {
    if (onMessageClick) {
      onMessageClick();
      return;
    }

    if (!profileData?.id) {
      navigate("/messages");
      return;
    }

    navigate(`/messages?userId=${encodeURIComponent(profileData.id)}`, {
      state: {
        recipientId: profileData.id,
        recipientHandle: profileData.username,
        recipientAvatar: profileData.avatarUrl || "",
      },
    });
  };

  const handleStoryFilesSelected = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!canEditProfile || files.length === 0) return;

    const ok = await uploadStoryFiles(files);
    showToast(
      ok
        ? files.length > 1
          ? "Stories added"
          : "Story added"
        : "Could not add story",
    );
  };

  const handleAvatarClick = () => {
    if (profileStoryGroup && profileStoryGroup.stories.length > 0) {
      setIsStoryViewerOpen(true);
    }
  };

  const handlePlusBadgeClick = (event: SyntheticEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!canEditProfile) return;
    storyFileInputRef.current?.click();
  };

  const handleToggleStoryLike = useCallback(
    async (storyId: string): Promise<boolean> => {
      try {
        const response = await api.patch<{
          success?: boolean;
          isLiked?: boolean;
          likesCount?: number;
        }>(`/stories/${storyId}/like`);

        const data = response.data;
        if (data && data.success === false) {
          return false;
        }

        setStoryLikesMap((prev) => {
          const current = prev[storyId] ?? { isLiked: false, likesCount: 0 };
          const nextLiked =
            typeof data?.isLiked === "boolean"
              ? data.isLiked
              : !current.isLiked;
          const nextCount =
            typeof data?.likesCount === "number"
              ? data.likesCount
              : nextLiked
                ? current.likesCount + 1
                : Math.max(0, current.likesCount - 1);

          return {
            ...prev,
            [storyId]: {
              isLiked: nextLiked,
              likesCount: nextCount,
            },
          };
        });

        return true;
      } catch (err) {
        console.error("Failed to toggle story like:", err);
        return false;
      }
    },
    [],
  );

  const handleAddCommentForm = async (event: SyntheticEvent<HTMLFormElement>) => {
    await submitComment(event);
  };

const handleCopyPostLink = async () => {
  if (!selectedPost) return;
  const postUrl = `${window.location.origin}/posts/${selectedPost.id}`;

  let copied = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(postUrl);
      copied = true;
    }
  } catch {
    copied = false;
  }

  setIsPostActionsOpen(false);
  showToast(copied ? "Link copied" : "Could not copy link");
};

  const handleGoToPost = () => {
    if (!selectedPost) return;
    setIsPostActionsOpen(false);
    setIsEditingPost(false);
  };

  const handleStartEditPost = () => {
    if (!selectedPost || !canEditProfile) return;
    setEditCaptionInput(selectedPost.caption);
    setIsPostActionsOpen(false);
    setIsEditingPost(true);
  };

  const handleSaveEditPost = async (
    event: SyntheticEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (!selectedPost || !canEditProfile || isPostSaving) return;

    const trimmedCaption = editCaptionInput.trim();
    const targetPostId = selectedPost.id;
    setIsPostSaving(true);

    try {
      let updatedCaption = trimmedCaption;
      try {
        const res = await api.patch(`/posts/${targetPostId}`, {
          caption: trimmedCaption,
        });
        const serverPost = res.data?.post || res.data;
        if (typeof serverPost?.caption === "string") {
          updatedCaption = serverPost.caption;
        }
      } catch {
        const res = await api.put(`/posts/${targetPostId}`, {
          caption: trimmedCaption,
        });
        const serverPost = res.data?.post || res.data;
        if (typeof serverPost?.caption === "string") {
          updatedCaption = serverPost.caption;
        }
      }

      setSelectedPost((current) =>
        current && current.id === targetPostId
          ? {
              ...current,
              caption: updatedCaption,
              imageAlt: updatedCaption
                ? updatedCaption.slice(0, 80)
                : current.imageAlt,
            }
          : current,
      );

      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              posts: prev.posts.map((item) =>
                item.id === targetPostId
                  ? {
                      ...item,
                      caption: updatedCaption,
                      imageAlt: updatedCaption
                        ? updatedCaption.slice(0, 80)
                        : item.imageAlt,
                    }
                  : item,
              ),
            }
          : prev,
      );

      setIsEditingPost(false);
      showToast("Post updated");
    } catch (err) {
      console.error("Failed to update post:", err);
      showToast("Could not update post");
    } finally {
      setIsPostSaving(false);
    }
  };

  const handleDeletePost = async () => {
    if (!selectedPost || !canEditProfile || isPostDeleting) return;

    const targetPostId = selectedPost.id;
    setIsPostDeleting(true);

    try {
      await api.delete(`/posts/${targetPostId}`);

      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              posts: prev.posts.filter((item) => item.id !== targetPostId),
              postsCount: Math.max(0, prev.postsCount - 1),
            }
          : prev,
      );

      setIsPostActionsOpen(false);
      setIsEditingPost(false);
      setSelectedPost(null);
      showToast("Post deleted");
    } catch (err) {
      console.error("Failed to delete post:", err);
      showToast("Could not delete post");
    } finally {
      setIsPostDeleting(false);
    }
  };

  const handleSelectEmoji = (emojiData: EmojiClickData) => {
    const emoji = emojiData.emoji;
    const input = commentInputRef.current;

    if (!input) {
      setCommentInput((prev) => (prev + emoji).slice(0, MAX_COMMENT_LENGTH));
      return;
    }

    const start = input.selectionStart ?? commentInput.length;
    const end = input.selectionEnd ?? commentInput.length;

    const updated = (
      commentInput.slice(0, start) +
      emoji +
      commentInput.slice(end)
    ).slice(0, MAX_COMMENT_LENGTH);

    setCommentInput(updated);

    requestAnimationFrame(() => {
      input.focus();
      const nextCursor = Math.min(start + emoji.length, MAX_COMMENT_LENGTH);
      input.setSelectionRange(nextCursor, nextCursor);
    });
  };

  if (isLoading) {
    
    return (
      <section className={styles.profilePage} aria-label="User profile">
        <div className={styles.profileContainer}>
          <p>Loading profile...</p>
        </div>
      </section>
    );
  }

  if (errorMessage || !profileData) {
    return (
      <section className={styles.profilePage} aria-label="User profile">
        <div className={styles.profileContainer}>
          <p>{errorMessage || "Profile not found."}</p>
        </div>
      </section>
    );
  }

  const remainingChars = MAX_COMMENT_LENGTH - commentInput.length;

  const fullBioText = (profileData.bio || "").trim();
  const canToggleBio = fullBioText.length > BIO_PREVIEW_LIMIT;
  const shouldTruncateBio = canToggleBio && !isBioExpanded;
  const visibleBioText = shouldTruncateBio
    ? fullBioText.slice(0, BIO_PREVIEW_LIMIT).trimEnd()
    : fullBioText;

    const syncedProfileStoryGroup = profileStoryGroup
    ? {
        ...profileStoryGroup,
        stories: profileStoryGroup.stories.map((story) => {
          const saved = storyLikesMap[story.id];
          if (!saved) return story;
          return {
            ...story,
            isLiked: saved.isLiked,
            likesCount: saved.likesCount,
          };
        }),
      }
    : null;

  return (
    <section className={styles.profilePage} aria-label="User profile">
      <div className={styles.profileContainer}>
        <header className={styles.profileHeader}>
          <div className={styles.avatarWrapper}>
            <button
              type="button"
              onClick={handleAvatarClick}
              aria-label={
                storyRingStatus === "none"
                  ? "Add story"
                  : storyRingStatus === "viewed"
                    ? "View seen story"
                    : "View active story"
              }
              className={`${styles.avatarRing} ${
                storyRingStatus === "none"
                  ? styles.avatarRingNone
                  : storyRingStatus === "viewed"
                    ? styles.avatarRingSeen
                    : styles.avatarRingActive
              }`}
            >
              <div className={styles.avatarInner}>
                {profileData.avatarUrl ? (
                  <img
                    src={profileData.avatarUrl}
                    alt={`${profileData.username} avatar`}
                    className={styles.avatarImage}
                  />
                ) : (
                  <div className={styles.avatarLogoFallback}>
                    <span className={styles.avatarLogoTitle}>
                      {profileData.avatarText}
                    </span>
                  </div>
                )}
              </div>
            </button>

            {canEditProfile && (
              <>
                <button
                  type="button"
                  onClick={handlePlusBadgeClick}
                  aria-label="Create story"
                  className={styles.storyPlusBadge}
                >
                  +
                </button>
                <input
                  ref={storyFileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  onChange={(event) => void handleStoryFilesSelected(event)}
                  style={{ display: "none" }}
                />
              </>
            )}
          </div>

          <div className={styles.infoColumn}>
            <div className={styles.topRow}>
              <h1 className={styles.username}>{profileData.username}</h1>

              {canEditProfile ? (
                <Button
                  className={`${styles.compactBtn} ${styles.editProfileBtn}`}
                  onClick={() => navigate("/profile/edit")}
                >
                  Edit profile
                </Button>
              ) : (
                <div className={styles.actionButtons}>
                  <FollowButton
                    targetUserId={profileData.id}
                    initialIsFollowing={isFollowing}
                    followText="Follow"
                    followingText="Following"
                    onFollowChange={(nextFollowing, updatedFollowersCount) => {
                      applyFollowState(nextFollowing, updatedFollowersCount);
                    }}
                  >
                    {({
                      isFollowing: btnFollowing,
                      isLoading: btnLoading,
                      label,
                      onClick,
                    }) => (
                      <Button
                        type="button"
                        disabled={btnLoading}
                        onClick={onClick}
                        className={`${styles.compactBtn} ${styles.followBtn} ${
                          btnFollowing ? styles.followBtnActive : ""
                        }`}
                      >
                        {label}
                      </Button>
                    )}
                  </FollowButton>

                  <Button
                    className={`${styles.compactBtn} ${styles.secondaryBtn}`}
                    onClick={handleOpenMessages}
                  >
                    Message
                  </Button>
                </div>
              )}
            </div>

            <ul className={styles.statsRow}>
              <li className={styles.statItem}>
                <strong className={styles.statValue}>
                  {formatStatNumber(profileData.postsCount)}
                </strong>{" "}
                <span className={styles.statLabel}>posts</span>
              </li>
              <li className={styles.statItem}>
                <strong className={styles.statValue}>
                  {formatStatNumber(followersCount)}
                </strong>{" "}
                <span className={styles.statLabel}>followers</span>
              </li>
              <li className={styles.statItem}>
                <strong className={styles.statValue}>
                  {formatStatNumber(followingCount)}
                </strong>{" "}
                <span className={styles.statLabel}>following</span>
              </li>
            </ul>

            <div className={styles.bioBlock}>
              {visibleBioText && (
                <p className={styles.bioText}>
                  {visibleBioText}
                  {shouldTruncateBio && (
                    <>
                      {" ... "}
                      <button
                        type="button"
                        className={styles.moreBtn}
                        onClick={() => setIsBioExpanded(true)}
                      >
                        more
                      </button>
                    </>
                  )}
                  {canToggleBio && isBioExpanded && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className={styles.moreBtn}
                        onClick={() => setIsBioExpanded(false)}
                      >
                        less
                      </button>
                    </>
                  )}
                </p>
              )}

              {profileData.websiteLabel && profileData.websiteUrl && (
                <a
                  href={profileData.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.websiteLink}
                >
                  <img
                    src={websiteIcon}
                    alt=""
                    aria-hidden="true"
                    className={styles.websiteIcon}
                  />
                  <span>{profileData.websiteLabel}</span>
                </a>
              )}
            </div>
          </div>
        </header>

        <div className={styles.postsGrid}>
          {profileData.posts.map((post) => (
            <article
              key={post.id}
              className={styles.postTile}
              onClick={() => handleOpenPostModal(post)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleOpenPostModal(post);
                }
              }}
            >
              {post.mediaType === "video" ? (
                <video
                  src={post.imageUrl}
                  className={styles.postImage}
                  muted
                  playsInline
                  preload="metadata"
                />
              ) : (
                <img
                  src={post.imageUrl}
                  alt={post.imageAlt}
                  loading="lazy"
                  className={styles.postImage}
                />
              )}
            </article>
          ))}
        </div>
      </div>

     {isStoryViewerOpen && syncedProfileStoryGroup && (
        <StoryViewerModal
          groups={[syncedProfileStoryGroup]}
          initialGroupIndex={0}
          canManage={canEditProfile}
          isUploading={isStoryUploading}
          onClose={() => setIsStoryViewerOpen(false)}
          onStoryViewed={(_authorId, storyId) => {
            void markStoryViewed(storyId);
            setIsStorySeen(true);
          }}
          onUploadFiles={uploadStoryFiles}
          onUpdateCaption={updateStoryCaption}
          onDeleteStory={deleteStoryById}
          onToggleLike={handleToggleStoryLike}
        />
      )}

      {selectedPost && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="Post details"
          onClick={() => setSelectedPost(null)}
        >
          <div
            className={styles.modalCard}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalMediaSide}>
              {selectedPost.mediaType === "video" ? (
                <video
                  src={selectedPost.imageUrl}
                  className={styles.modalImage}
                  controls
                  autoPlay
                  playsInline
                />
              ) : (
                <>
                  <img
                    src={selectedPost.imageUrl}
                    alt=""
                    aria-hidden="true"
                    className={styles.modalImageBg}
                  />
                  <img
                    src={selectedPost.imageUrl}
                    alt={selectedPost.imageAlt}
                    className={styles.modalImage}
                  />
                </>
              )}
            </div>

            <div className={styles.modalDetailsSide}>
              <div className={styles.modalHeader}>
                <div className={styles.modalAuthor}>
                  {profileData.avatarUrl ? (
                    <img
                      src={profileData.avatarUrl}
                      alt={`${profileData.username} avatar`}
                      className={styles.modalCommentAvatar}
                    />
                  ) : (
                    <div className={styles.modalMiniAvatar}>
                      {profileData.avatarText}
                    </div>
                  )}
                  <span className={styles.modalAuthorName}>
                    {profileData.username}
                  </span>
                  {!canEditProfile && (
                    <>
                      <span className={styles.modalDot}>•</span>
                      <FollowButton
                        targetUserId={profileData.id}
                        initialIsFollowing={isFollowing}
                        followText="Follow"
                        followingText="Following"
                        className={styles.modalFollowLink}
                        onFollowChange={(nextFollowing, updatedFollowersCount) => {
                          applyFollowState(nextFollowing, updatedFollowersCount);
                        }}
                      />
                    </>
                  )}
                </div>

                <button
                  type="button"
                  aria-label="Post options"
                  aria-expanded={isPostActionsOpen}
                  className={styles.modalMoreBtn}
                  onClick={() => setIsPostActionsOpen(true)}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width={20}
                    height={20}
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <circle cx="5" cy="12" r="1.75" />
                    <circle cx="12" cy="12" r="1.75" />
                    <circle cx="19" cy="12" r="1.75" />
                  </svg>
                </button>
              </div>

              <div className={styles.modalCommentsList}>
                <div className={styles.modalCommentRow}>
                  {profileData.avatarUrl ? (
                    <img
                      src={profileData.avatarUrl}
                      alt={`${profileData.username} avatar`}
                      className={styles.modalCommentAvatar}
                    />
                  ) : (
                    <div className={styles.modalMiniAvatar}>
                      {profileData.avatarText}
                    </div>
                  )}
                  <div className={styles.modalCommentBody}>
                    <p className={styles.modalCommentText}>
                      <strong className={styles.modalCommentAuthor}>
                        {profileData.username}
                      </strong>{" "}
                      {selectedPost.caption}
                    </p>
                    <span className={styles.modalMetaTime}>
                      {selectedPost.timeAgo}
                    </span>
                  </div>
                </div>

                {modalComments.map((comment) => {
                  const activeViewerName =
                    currentUsername || profileData.username;
                  const isOwnComment = comment.username === activeViewerName;
                  const currentOffset =
                    isOwnComment && swipingCommentId === comment.id
                      ? swipeOffsetX
                      : 0;

                  return (
                    <CommentItem
                      key={comment.id}
                      comment={comment}
                      isOwnComment={isOwnComment}
                      isMobile={isMobile}
                      swipeOffsetX={currentOffset}
                      getInitials={buildAvatarInitials}
                      onDelete={handleDeleteComment}
                      onLikeChange={handleCommentLikeChange}
                      onTouchStart={(
                        e: ReactTouchEvent<HTMLDivElement>,
                        commentId: string,
                        canSwipe: boolean,
                      ) => handleCommentTouchStart(e, commentId, canSwipe)}
                      onTouchMove={(e: ReactTouchEvent<HTMLDivElement>) =>
                        handleCommentTouchMove(e)
                      }
                      onTouchEnd={(commentId: string) =>
                        handleCommentTouchEnd(commentId)
                      }
                      classes={{
                        row: styles.modalCommentRow,
                        ownRow: styles.ownCommentRow,
                        avatar: styles.modalCommentAvatar,
                        miniAvatar: styles.modalMiniAvatar,
                        body: styles.modalCommentBody,
                        text: styles.modalCommentText,
                        author: styles.modalCommentAuthor,
                        metaRow: styles.modalMetaRow,
                        rightActions: styles.commentRightActions,
                        deleteBtn: styles.deleteCommentIconBtn,
                        likeBtn: styles.modalCommentLikeBtn,
                        likeBtnActive: styles.modalCommentLikeBtnActive,
                        heartIcon: styles.modalCommentHeartIcon,
                      }}
                    />
                  );
                })}
              </div>

              <div className={styles.modalFooter}>
                <div className={styles.modalActions}>
                  <LikeButton
                    targetId={selectedPost.id}
                    targetType="post"
                    initialLiked={isPostLiked}
                    initialCount={selectedPost.likesCount}
                    showCount={false}
                    className={styles.modalIconBtn}
                    activeClassName={styles.modalIconBtnLiked}
                    onLikeChange={(nextLiked, nextCount) => {
                      setIsPostLiked(nextLiked);
                      handlePostLikeSync(
                        selectedPost.id,
                        nextCount,
                        nextLiked,
                      );
                    }}
                  >
                    {({ isLiked: liked }) => (
                      <svg
                        viewBox="0 0 24 24"
                        width={24}
                        height={24}
                        className={styles.modalHeartIcon}
                        aria-hidden="true"
                      >
                        <path
                          d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                          fill={isLikedIconFill(liked)}
                          stroke={isLikedIconStroke(liked)}
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </LikeButton>
                  <span className={styles.modalLikesCount}>
                    {formatStatNumber(selectedPost.likesCount)} likes
                  </span>
                </div>

                <span className={styles.modalFooterDate}>
                  {selectedPost.timeAgo}
                </span>

                <div className={styles.modalCommentFormWrapper}>
                  {isEmojiPickerOpen && (
                    <div
                      className={styles.emojiPickerPopover}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <EmojiPicker
                        onEmojiClick={handleSelectEmoji}
                        theme={Theme.LIGHT}
                        reactionsDefaultOpen={isMobile}
                        width={isMobile ? "100%" : 280}
                        height={isMobile ? 210 : 260}
                        columns={isMobile ? 6 : 7}
                        previewConfig={{ showPreview: false }}
                      />
                    </div>
                  )}

                  <form
                    className={styles.modalCommentForm}
                    onSubmit={handleAddCommentForm}
                  >
                    <button
                      type="button"
                      aria-label="Toggle emoji picker"
                      className={styles.modalEmojiTriggerBtn}
                      onClick={() => setIsEmojiPickerOpen((prev) => !prev)}
                    >
                      <img
                        src={smileIcon}
                        alt=""
                        aria-hidden="true"
                        className={styles.modalEmojiIcon}
                      />
                    </button>

                    <input
                      ref={commentInputRef}
                      id="post-comment-input"
                      name="comment"
                      type="text"
                      value={commentInput}
                      maxLength={MAX_COMMENT_LENGTH}
                      onChange={(e) =>
                        setCommentInput(
                          e.target.value.slice(0, MAX_COMMENT_LENGTH),
                        )
                      }
                      placeholder="Add comment"
                      aria-label="Add comment"
                      className={styles.modalCommentInput}
                    />

                    <Button
                      type="submit"
                      disabled={!commentInput.trim()}
                      className={styles.modalSendBtn}
                    >
                      Send
                    </Button>
                  </form>

                  {copyToastMessage && (
                    <div className={styles.postActionToast} role="status">
                      {copyToastMessage}
                    </div>
                  )}

                  {commentInput.length > 0 && (
                    <div
                      className={`${styles.modalCharCounter} ${
                        remainingChars <= 50 ? styles.modalCharCounterWarn : ""
                      }`}
                    >
                      {remainingChars} characters left
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {isPostActionsOpen && (
            <div
              className={styles.postActionsBackdrop}
              role="dialog"
              aria-modal="true"
              aria-label="Post actions"
              onClick={(e) => {
                e.stopPropagation();
                setIsPostActionsOpen(false);
              }}
            >
              <div
                className={styles.postActionsModal}
                onClick={(e) => e.stopPropagation()}
              >
                {canEditProfile && (
                  <>
                    <button
                      type="button"
                      disabled={isPostDeleting}
                      className={`${styles.postActionOption} ${styles.postActionOptionDanger}`}
                      onClick={handleDeletePost}
                    >
                      {isPostDeleting ? "Deleting..." : "Delete"}
                    </button>

                    <button
                      type="button"
                      className={styles.postActionOption}
                      onClick={handleStartEditPost}
                    >
                      Edit
                    </button>
                  </>
                )}

                <button
                  type="button"
                  className={styles.postActionOption}
                  onClick={handleGoToPost}
                >
                  Go to post
                </button>

                <button
                  type="button"
                  className={styles.postActionOption}
                  onClick={handleCopyPostLink}
                >
                  Copy link
                </button>

                <button
                  type="button"
                  className={styles.postActionOption}
                  onClick={() => setIsPostActionsOpen(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {isEditingPost && canEditProfile && (
            <div
              className={styles.postActionsBackdrop}
              role="dialog"
              aria-modal="true"
              aria-label="Edit post"
              onClick={(e) => {
                e.stopPropagation();
                if (!isPostSaving) setIsEditingPost(false);
              }}
            >
              <div
                className={styles.postActionsModal}
                onClick={(e) => e.stopPropagation()}
              >
                <form
                  onSubmit={handleSaveEditPost}
                  style={{
                    padding: "16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                  }}
                >
                  <textarea
                    rows={4}
                    value={editCaptionInput}
                    onChange={(e) => setEditCaptionInput(e.target.value)}
                    placeholder="Edit caption..."
                    aria-label="Edit caption"
                    style={{
                      width: "100%",
                      resize: "vertical",
                      padding: "10px",
                      border: "1px solid #dbdbdb",
                      borderRadius: "8px",
                      fontFamily: "inherit",
                      fontSize: "14px",
                    }}
                  />
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      gap: "8px",
                    }}
                  >
                    <button
                      type="button"
                      disabled={isPostSaving}
                      onClick={() => setIsEditingPost(false)}
                      style={{
                        padding: "8px 14px",
                        border: "1px solid #efefef",
                        borderRadius: "8px",
                        background: "#efefef",
                        cursor: "pointer",
                        fontSize: "13px",
                        fontWeight: 600,
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isPostSaving}
                      style={{
                        padding: "8px 14px",
                        border: "none",
                        borderRadius: "8px",
                        background: "#0095f6",
                        color: "#ffffff",
                        cursor: "pointer",
                        fontSize: "13px",
                        fontWeight: 600,
                      }}
                    >
                      {isPostSaving ? "Saving..." : "Save"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function isLikedIconFill(isLiked: boolean): string {
  return isLiked ? "#ed4956" : "none";
}

function isLikedIconStroke(isLiked: boolean): string {
  return isLiked ? "#ed4956" : "#000000";
}











