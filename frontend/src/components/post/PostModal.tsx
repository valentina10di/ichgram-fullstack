import {
  type SyntheticEvent,
  type TouchEvent as ReactTouchEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import EmojiPicker, { Theme, type EmojiClickData } from "emoji-picker-react";
import api from "../../services/axios";
import { socket } from "../../services/socket";
import { API_URL } from "../../utils/constants";
import { usePostComments } from "../../hooks/usePostComments";
import Button from "../button/Button";
import { LikeButton } from "../like/LikeButton";
import { FollowButton } from "../follow/FollowButton";
import { CommentItem, type CommentItemData } from "../comment/CommentItem";
import smileIcon from "../../assets/icons/smileIcon.svg";
import styles from "../profile/ProfileView.module.css";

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

export interface PostModalPostData {
  id: string;
  imageUrl: string;
  imageAlt: string;
  mediaType?: "image" | "video";
  caption: string;
  timeAgo: string;
  likesCount: number;
  isLiked?: boolean;
  comments: PostModalComment[];
  commentsCount?: number;
}

export interface PostModalAuthorData {
  id: string;
  username: string;
  avatarUrl?: string;
  avatarText: string;
  isFollowing: boolean;
  canEdit: boolean;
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

function isLikedIconFill(isLiked: boolean): string {
  return isLiked ? "#ed4956" : "none";
}

function isLikedIconStroke(isLiked: boolean): string {
  return isLiked ? "#ed4956" : "#000000";
}

export interface PostModalProps {
  post: PostModalPostData | null;
  author: PostModalAuthorData;
  currentUserId?: string;
  currentUsername?: string;
  currentUserAvatar?: string;
  onClose: () => void;
  onCommentsSync?: (postId: string, nextComments: CommentItemData[]) => void;
  onCommentCreated?: (postId: string, createdComment: CommentItemData) => void;
  onPostLikeSync?: (
    postId: string,
    nextLikesCount: number,
    nextIsLiked?: boolean,
  ) => void;
  onPostUpdated?: (postId: string, updatedCaption: string) => void;
  onPostDeleted?: (postId: string) => void;
  onFollowChange?: (nextFollowing: boolean, updatedFollowersCount?: number) => void;
  onGoToPost?: (postId: string) => void;
}

export function PostModal({
  post,
  author,
  currentUserId = "",
  currentUsername = "",
  currentUserAvatar = "",
  onClose,
  onCommentsSync,
  onCommentCreated,
  onPostLikeSync,
  onPostUpdated,
  onPostDeleted,
  onFollowChange,
  onGoToPost,
}: PostModalProps) {
  const [isPostLiked, setIsPostLiked] = useState<boolean>(Boolean(post?.isLiked));
  const [likesCount, setLikesCount] = useState<number>(post?.likesCount ?? 0);
  const [caption, setCaption] = useState<string>(post?.caption ?? "");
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

  const showToast = useCallback((message: string) => {
    setCopyToastMessage(message);
    window.setTimeout(() => {
      setCopyToastMessage((current) => (current === message ? null : current));
    }, 2200);
  }, []);

  useEffect(() => {
    if (!post) return;
    setIsPostLiked(Boolean(post.isLiked));
    setLikesCount(post.likesCount);
    setCaption(post.caption);
    setEditCaptionInput(post.caption);
    setIsEmojiPickerOpen(false);
    setIsPostActionsOpen(false);
    setIsEditingPost(false);
  }, [post]);

  const handleLikeSyncInternal = useCallback(
    (
      targetPostId: string,
      nextLikesCount: number,
      nextIsLiked?: boolean,
    ) => {
      if (!post || post.id !== targetPostId) return;
      setLikesCount(nextLikesCount);
      if (typeof nextIsLiked === "boolean") {
        setIsPostLiked(nextIsLiked);
      }
      onPostLikeSync?.(targetPostId, nextLikesCount, nextIsLiked);
    },
    [post, onPostLikeSync],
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
    postId: post?.id,
    initialComments: post?.comments ?? EMPTY_COMMENTS,
    currentUserId,
    currentUsername: currentUsername || author.username || "user",
    currentAvatarUrl: currentUserAvatar || author.avatarUrl || "",
    isMobile,
    mapCreatedComment: mapCreatedCommentFromRaw,
    onCommentsSync,
    onCommentCreated,
    onPostLikeSync: handleLikeSyncInternal,
    onError: showToast,
    onCommentAdded: () => setIsEmojiPickerOpen(false),
  });

  useEffect(() => {
    if (!post?.id) return;

    const targetPostId = post.id;
    const handleSocketPostLiked = (payload: {
      postId?: string;
      likesCount?: number;
      liked?: boolean;
    }) => {
      if (String(payload?.postId || "") !== targetPostId) return;
      if (typeof payload.likesCount === "number") {
        handleLikeSyncInternal(targetPostId, payload.likesCount, payload.liked);
      }
    };

    socket.on("post_liked", handleSocketPostLiked);
    return () => {
      socket.off("post_liked", handleSocketPostLiked);
    };
  }, [post?.id, handleLikeSyncInternal]);

  useEffect(() => {
    if (!post) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (isEditingPost) {
          setIsEditingPost(false);
        } else if (isPostActionsOpen) {
          setIsPostActionsOpen(false);
        } else if (isEmojiPickerOpen) {
          setIsEmojiPickerOpen(false);
        } else {
          onClose();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [post, isEditingPost, isPostActionsOpen, isEmojiPickerOpen, onClose]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 640px)");
    const handleChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);

    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  if (!post) return null;

  const remainingChars = MAX_COMMENT_LENGTH - commentInput.length;

  const handleAddCommentForm = async (event: SyntheticEvent<HTMLFormElement>) => {
    await submitComment(event);
  };

  const handleCopyPostLink = async () => {
    const postUrl = `${window.location.origin}/posts/${post.id}`;

    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(postUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      const textarea = document.createElement("textarea");
      textarea.value = postUrl;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
      document.body.removeChild(textarea);
    }

    setIsPostActionsOpen(false);
    showToast(copied ? "Link copied" : "Could not copy link");
  };

  const handleGoToPost = () => {
    setIsPostActionsOpen(false);
    setIsEditingPost(false);
    onGoToPost?.(post.id);
  };

  const handleStartEditPost = () => {
    if (!author.canEdit) return;
    setEditCaptionInput(caption);
    setIsPostActionsOpen(false);
    setIsEditingPost(true);
  };

  const handleSaveEditPost = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!author.canEdit || isPostSaving) return;

    const trimmedCaption = editCaptionInput.trim();
    const targetPostId = post.id;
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

      setCaption(updatedCaption);
      setIsEditingPost(false);
      onPostUpdated?.(targetPostId, updatedCaption);
      showToast("Post updated");
    } catch (err) {
      console.error("Failed to update post:", err);
      showToast("Could not update post");
    } finally {
      setIsPostSaving(false);
    }
  };

  const handleDeletePost = async () => {
    if (!author.canEdit || isPostDeleting) return;

    const targetPostId = post.id;
    setIsPostDeleting(true);

    try {
      await api.delete(`/posts/${targetPostId}`);
      setIsPostActionsOpen(false);
      setIsEditingPost(false);
      onPostDeleted?.(targetPostId);
      onClose();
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

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Post details"
      onClick={onClose}
    >
      <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalMediaSide}>
          {post.mediaType === "video" ? (
            <video
              src={post.imageUrl}
              className={styles.modalImage}
              controls
              autoPlay
              playsInline
            />
          ) : (
            <>
              <img
                src={post.imageUrl}
                alt=""
                aria-hidden="true"
                className={styles.modalImageBg}
              />
              <img
                src={post.imageUrl}
                alt={post.imageAlt}
                className={styles.modalImage}
              />
            </>
          )}
        </div>

        <div className={styles.modalDetailsSide}>
          <div className={styles.modalHeader}>
            <div className={styles.modalAuthor}>
              {author.avatarUrl ? (
                <img
                  src={author.avatarUrl}
                  alt={`${author.username} avatar`}
                  className={styles.modalCommentAvatar}
                />
              ) : (
                <div className={styles.modalMiniAvatar}>
                  {author.avatarText}
                </div>
              )}
              <span className={styles.modalAuthorName}>{author.username}</span>
              {!author.canEdit && author.id && (
                <>
                  <span className={styles.modalDot}>•</span>
                  <FollowButton
                    targetUserId={author.id}
                    initialIsFollowing={author.isFollowing}
                    followText="Follow"
                    followingText="Following"
                    className={styles.modalFollowLink}
                    onFollowChange={(nextFollowing, updatedFollowersCount) => {
                      onFollowChange?.(nextFollowing, updatedFollowersCount);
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
              {author.avatarUrl ? (
                <img
                  src={author.avatarUrl}
                  alt={`${author.username} avatar`}
                  className={styles.modalCommentAvatar}
                />
              ) : (
                <div className={styles.modalMiniAvatar}>
                  {author.avatarText}
                </div>
              )}
              <div className={styles.modalCommentBody}>
                <p className={styles.modalCommentText}>
                  <strong className={styles.modalCommentAuthor}>
                    {author.username}
                  </strong>{" "}
                  {caption}
                </p>
                <span className={styles.modalMetaTime}>{post.timeAgo}</span>
              </div>
            </div>

            {modalComments.map((comment) => {
              const activeViewerName = currentUsername || author.username;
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
                targetId={post.id}
                targetType="post"
                initialLiked={isPostLiked}
                initialCount={likesCount}
                showCount={false}
                className={styles.modalIconBtn}
                activeClassName={styles.modalIconBtnLiked}
                onLikeChange={(nextLiked, nextCount) => {
                  handleLikeSyncInternal(post.id, nextCount, nextLiked);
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
                {formatStatNumber(likesCount)} likes
              </span>
            </div>

            <span className={styles.modalFooterDate}>{post.timeAgo}</span>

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
                    setCommentInput(e.target.value.slice(0, MAX_COMMENT_LENGTH))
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
            {author.canEdit && (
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

      {isEditingPost && author.canEdit && (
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
  );
}