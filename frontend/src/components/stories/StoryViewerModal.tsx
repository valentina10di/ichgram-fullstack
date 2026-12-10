import {
  type ChangeEvent,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  getStoryInitials,
  type StoryGroup,
  type StoryItem,
} from "../../types/storyTypes";
import styles from "./StoryViewerModal.module.css";

const STORY_DURATION_MS = 5000;

const STORY_EMOJIS = ["❤️", "🔥", "😂", "😍", "😮", "👏", "😢", "🙌"] as const;

export interface StoryViewerModalProps {
  groups: StoryGroup[];
  initialGroupIndex: number;
  initialStoryIndex?: number;
  canManage?: boolean;
  isUploading?: boolean;
  onClose: () => void;
  onStoryViewed?: (authorId: string, storyId: string) => void;
  onUploadFiles?: (files: File[]) => Promise<boolean>;
  onUpdateCaption?: (storyId: string, caption: string) => Promise<boolean>;
  onDeleteStory?: (storyId: string) => Promise<boolean>;
  onToggleLike?: (storyId: string) => Promise<boolean>;
  onReactStory?: (storyId: string, emoji: string) => Promise<boolean>;
  onSendComment?: (storyId: string, text: string) => Promise<boolean>;
}

export function StoryViewerModal({
  groups,
  initialGroupIndex,
  initialStoryIndex = 0,
  canManage = false,
  isUploading = false,
  onClose,
  onStoryViewed,
  onUploadFiles,
  onUpdateCaption,
  onDeleteStory,
  onToggleLike,
  onReactStory,
  onSendComment,
}: StoryViewerModalProps) {
  const [groupIndex, setGroupIndex] = useState<number>(initialGroupIndex);
  const [storyIndex, setStoryIndex] = useState<number>(initialStoryIndex);

  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [timerTick, setTimerTick] = useState<number>(0);

  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const [isEditingCaption, setIsEditingCaption] = useState<boolean>(false);
  const [captionDraft, setCaptionDraft] = useState<string>("");
  const [isSavingCaption, setIsSavingCaption] = useState<boolean>(false);
  const [isDeletingStory, setIsDeletingStory] = useState<boolean>(false);

  const [optimisticLiked, setOptimisticLiked] = useState<boolean>(false);
  const [optimisticLikesCount, setOptimisticLikesCount] = useState<number>(0);
  const [isTogglingLike, setIsTogglingLike] = useState<boolean>(false);

  const [commentText, setCommentText] = useState<string>("");
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState<boolean>(false);
  const [isSendingComment, setIsSendingComment] = useState<boolean>(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const commentInputRef = useRef<HTMLInputElement | null>(null);

  const viewedIdsRef = useRef<Set<string>>(new Set());

  const activeGroup = groups[groupIndex] ?? null;
  const activeStory: StoryItem | null =
    activeGroup?.stories[storyIndex] ?? null;

  const showViewerToast = useCallback((message: string) => {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((current) => (current === message ? null : current));
    }, 1800);
  }, []);

  useEffect(() => {
    setGroupIndex(initialGroupIndex);
    setStoryIndex(initialStoryIndex);
    setProgressPercent(0);
    setIsMenuOpen(false);
    setIsEditingCaption(false);
    setIsEmojiPickerOpen(false);
    setIsTogglingLike(false);
    setCommentText("");
    setToastMessage(null);
  }, [initialGroupIndex, initialStoryIndex]);

  useEffect(() => {
    setIsMenuOpen(false);
    setIsEditingCaption(false);
    setIsEmojiPickerOpen(false);
    setIsTogglingLike(false);
    setCaptionDraft(activeStory?.caption ?? "");
    setOptimisticLiked(Boolean(activeStory?.isLiked));
    setOptimisticLikesCount(activeStory?.likesCount ?? 0);
  }, [
    activeStory?.id,
    activeStory?.caption,
    activeStory?.isLiked,
    activeStory?.likesCount,
  ]);

  const progressRef = useRef(progressPercent);
  progressRef.current = progressPercent;

  const isAdvancingRef = useRef(false);

  const handleNext = useCallback(() => {
    isAdvancingRef.current = false;
    progressRef.current = 0;

    if (!activeGroup) {
      onClose();
      return;
    }

    if (storyIndex + 1 < activeGroup.stories.length) {
      setStoryIndex((prev) => prev + 1);
      setProgressPercent(0);
      return;
    }

    if (groupIndex + 1 < groups.length) {
      setGroupIndex((prev) => prev + 1);
      setStoryIndex(0);
      setProgressPercent(0);
      return;
    }

    onClose();
  }, [activeGroup, storyIndex, groupIndex, groups.length, onClose]);

  const handlePrev = useCallback(() => {
    isAdvancingRef.current = false;
    progressRef.current = 0;

    if (storyIndex > 0) {
      setStoryIndex((prev) => prev - 1);
      setProgressPercent(0);
      return;
    }

    if (groupIndex > 0) {
      const prevGroup = groups[groupIndex - 1];
      setGroupIndex((prev) => prev - 1);
      setStoryIndex(Math.max(0, (prevGroup?.stories.length ?? 1) - 1));
      setProgressPercent(0);
    }
  }, [storyIndex, groupIndex, groups]);

  useEffect(() => {
    if (!activeStory) return;
    if (viewedIdsRef.current.has(activeStory.id)) return;
    viewedIdsRef.current.add(activeStory.id);

    if (!activeStory.isViewed) {
      onStoryViewed?.(activeStory.authorId, activeStory.id);
    }
  }, [activeStory, onStoryViewed]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isTyping =
        isEditingCaption || document.activeElement === commentInputRef.current;

      if (event.key === "Escape") {
        if (isEmojiPickerOpen) {
          setIsEmojiPickerOpen(false);
        } else if (isEditingCaption) {
          setIsEditingCaption(false);
        } else if (isMenuOpen) {
          setIsMenuOpen(false);
        } else {
          onClose();
        }
      } else if (!isTyping && event.key === "ArrowRight") {
        handleNext();
      } else if (!isTyping && event.key === "ArrowLeft") {
        handlePrev();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isEditingCaption,
    isEmojiPickerOpen,
    isMenuOpen,
    onClose,
    handleNext,
    handlePrev,
  ]);

  const isInteracting =
    isPaused ||
    isMenuOpen ||
    isEditingCaption ||
    isEmojiPickerOpen ||
    isUploading ||
    isDeletingStory ||
    isSendingComment ||
    commentText.trim().length > 0;

  const handleNextRef = useRef(handleNext);
  handleNextRef.current = handleNext;

  useEffect(() => {
    isAdvancingRef.current = false;
  }, [activeStory?.id]);

  useEffect(() => {
    if (!activeStory?.id || isInteracting) {
      return;
    }

    isAdvancingRef.current = false;
    const startedAt =
      Date.now() - (progressRef.current / 100) * STORY_DURATION_MS;

    const intervalId = window.setInterval(() => {
      if (isAdvancingRef.current) return;

      const elapsed = Date.now() - startedAt;
      const next = Math.min(100, (elapsed / STORY_DURATION_MS) * 100);
      setProgressPercent(next);

      if (next >= 100) {
        isAdvancingRef.current = true;
        window.clearInterval(intervalId);
        window.setTimeout(() => {
          handleNextRef.current();
        }, 0);
      }
    }, 50);

    return () => window.clearInterval(intervalId);
  }, [activeStory?.id, isInteracting, timerTick]);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    setIsMenuOpen(false);

    if (!canManage || !onUploadFiles || files.length === 0 || isUploading) {
      return;
    }

    const ok = await onUploadFiles(files);
    showViewerToast(
      ok
        ? files.length > 1
          ? `Added ${files.length} stories`
          : "Story added"
        : "Could not add story",
    );
  };

  const handleCaptionSubmit = async (
    event: SyntheticEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (!canManage || !activeStory || !onUpdateCaption || isSavingCaption) {
      return;
    }

    setIsSavingCaption(true);
    const ok = await onUpdateCaption(activeStory.id, captionDraft);
    setIsSavingCaption(false);

    if (ok) {
      setIsEditingCaption(false);
      showViewerToast("Caption saved");
    } else {
      showViewerToast("Could not save caption");
    }
  };

  const handleDeleteClick = async () => {
    if (!canManage || !activeStory || !onDeleteStory || isDeletingStory) {
      return;
    }

    setIsMenuOpen(false);
    setIsDeletingStory(true);
    const ok = await onDeleteStory(activeStory.id);
    setIsDeletingStory(false);

    if (ok) {
      showViewerToast("Story deleted");
      if (activeGroup && activeGroup.stories.length <= 1) {
        onClose();
      } else {
        setStoryIndex((prev) => Math.max(0, prev - 1));
        setProgressPercent(0);
        progressRef.current = 0;
      }
    } else {
      showViewerToast("Could not delete story");
    }
  };

  const handleLikeClick = async () => {
    if (!activeStory || isTogglingLike) {
      return;
    }

    const prevLiked = optimisticLiked;
    const prevCount = optimisticLikesCount;
    const nextLiked = !prevLiked;
    const nextCount = nextLiked ? prevCount + 1 : Math.max(0, prevCount - 1);

    setOptimisticLiked(nextLiked);
    setOptimisticLikesCount(nextCount);

    if (!onToggleLike) {
      setTimerTick((n) => n + 1);
      return;
    }

    setIsTogglingLike(true);
    try {
      const ok = await onToggleLike(activeStory.id);
      if (!ok) {
        setOptimisticLiked(prevLiked);
        setOptimisticLikesCount(prevCount);
        showViewerToast("Could not update like");
      }
    } catch {
      setOptimisticLiked(prevLiked);
      setOptimisticLikesCount(prevCount);
      showViewerToast("Could not update like");
    } finally {
      setIsTogglingLike(false);
      setTimerTick((n) => n + 1);
    }
  };

  const handlePickEmoji = async (emoji: string) => {
    if (!activeStory) return;

    setCommentText((prev) => `${prev}${emoji}`);
    setIsEmojiPickerOpen(false);
    commentInputRef.current?.focus();

    if (onReactStory) {
      await onReactStory(activeStory.id, emoji);
    }
  };

  const handleCommentSubmit = async (
    event: SyntheticEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    const trimmed = commentText.trim();
    if (!activeStory || !trimmed || isSendingComment) {
      return;
    }

    if (!onSendComment) {
      setCommentText("");
      setIsEmojiPickerOpen(false);
      showViewerToast("Sent");
      setTimerTick((n) => n + 1);
      return;
    }

    setIsSendingComment(true);
    try {
      const ok = await onSendComment(activeStory.id, trimmed);
      if (ok) {
        setCommentText("");
        setIsEmojiPickerOpen(false);
        showViewerToast("Reply sent");
      } else {
        showViewerToast("Could not send reply");
      }
    } catch {
      showViewerToast("Could not send reply");
    } finally {
      setIsSendingComment(false);
      setTimerTick((n) => n + 1);
    }
  };

  if (!activeGroup || !activeStory) {
    return null;
  }

  return (
    <div
      className={styles.viewerBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label={`Story by ${activeGroup.author.username}`}
      onClick={onClose}
    >
      <div
        className={styles.viewerCard}
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        <div className={styles.viewerStage}>
          <div className={styles.topOverlay}>
            <div className={styles.progressBars}>
              {activeGroup.stories.map((item, idx) => {
                let widthPercent = 0;
                if (idx < storyIndex) widthPercent = 100;
                else if (idx === storyIndex) widthPercent = progressPercent;

                return (
                  <div key={item.id} className={styles.progressTrack}>
                    <div
                      className={styles.progressFill}
                      style={{ width: `${widthPercent}%` }}
                    />
                  </div>
                );
              })}
            </div>

            <div className={styles.viewerHeader}>
              <div className={styles.viewerAuthorBox}>
                {activeGroup.author.avatarUrl ? (
                  <img
                    src={activeGroup.author.avatarUrl}
                    alt={activeGroup.author.username}
                    className={styles.viewerAvatar}
                  />
                ) : (
                  <span className={styles.viewerAvatarFallback}>
                    {getStoryInitials(
                      activeGroup.author.username,
                      activeGroup.author.fullName,
                    )}
                  </span>
                )}
                <span className={styles.viewerAuthorName}>
                  {activeGroup.author.username}
                </span>
              </div>

              <div className={styles.viewerControls}>
                {canManage && (
                  <div className={styles.moreMenuWrapper}>
                    <button
                      type="button"
                      aria-label="Story options"
                      aria-expanded={isMenuOpen}
                      onClick={() => setIsMenuOpen((prev) => !prev)}
                      className={styles.iconBtn}
                    >
                      •••
                    </button>

                    {isMenuOpen && (
                      <div className={styles.moreDropdown} role="menu">
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isUploading}
                          onClick={() => fileInputRef.current?.click()}
                          className={styles.menuItem}
                        >
                          {isUploading ? "Uploading..." : "+ Add story"}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsMenuOpen(false);
                            setCaptionDraft(activeStory.caption);
                            setIsEditingCaption(true);
                          }}
                          className={styles.menuItem}
                        >
                          Edit caption
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isDeletingStory}
                          onClick={() => void handleDeleteClick()}
                          className={`${styles.menuItem} ${styles.menuItemDanger}`}
                        >
                          {isDeletingStory ? "Deleting..." : "Delete story"}
                        </button>
                      </div>
                    )}

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,video/*"
                      multiple
                      onChange={(e) => void handleFileChange(e)}
                      className={styles.hiddenInput}
                    />
                  </div>
                )}

                <button
                  type="button"
                  aria-label="Close stories"
                  onClick={onClose}
                  className={styles.iconBtn}
                >
                  ✕
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Previous story"
            onClick={handlePrev}
            className={`${styles.tapZone} ${styles.tapZoneLeft}`}
          />

          {activeStory.mediaType === "video" ? (
            <video
              src={activeStory.mediaUrl}
              className={styles.viewerMedia}
              autoPlay
              muted
              playsInline
              controls={false}
            />
          ) : (
            <img
              src={activeStory.mediaUrl}
              alt={activeStory.caption || activeGroup.author.username}
              className={styles.viewerMedia}
            />
          )}

          <button
            type="button"
            aria-label="Next story"
            onClick={handleNext}
            className={`${styles.tapZone} ${styles.tapZoneRight}`}
          />
        </div>

        <div className={styles.bottomPanel}>
          {canManage && isEditingCaption ? (
            <form
              onSubmit={(e) => void handleCaptionSubmit(e)}
              className={styles.captionEditForm}
            >
              <input
                type="text"
                maxLength={500}
                value={captionDraft}
                onChange={(e) => setCaptionDraft(e.target.value)}
                placeholder="Edit caption..."
                className={styles.captionEditInput}
              />
              <button
                type="submit"
                disabled={isSavingCaption}
                className={styles.captionSaveBtn}
              >
                {isSavingCaption ? "..." : "Save"}
              </button>
            </form>
          ) : (
            activeStory.caption && (
              <p className={styles.viewerCaption}>{activeStory.caption}</p>
            )
          )}

          <div className={styles.likeRow}>
            <button
              type="button"
              disabled={isTogglingLike}
              aria-pressed={optimisticLiked}
              aria-label={optimisticLiked ? "Unlike story" : "Like story"}
              onClick={() => void handleLikeClick()}
              className={`${styles.heartBtn} ${
                optimisticLiked ? styles.heartBtnLiked : ""
              }`}
            >
              <span className={styles.heartIcon}>
                {optimisticLiked ? "♥" : "♡"}
              </span>
              <span className={styles.likesCount}>{optimisticLikesCount}</span>
            </button>
          </div>

          {isEmojiPickerOpen && (
            <div
              className={styles.emojiPopover}
              role="group"
              aria-label="Emoji picker"
            >
              {STORY_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => void handlePickEmoji(emoji)}
                  className={styles.emojiOptionBtn}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => void handleCommentSubmit(e)}
            className={styles.commentForm}
          >
            <button
              type="button"
              aria-label="Toggle emoji picker"
              aria-expanded={isEmojiPickerOpen}
              onClick={() => setIsEmojiPickerOpen((prev) => !prev)}
              className={styles.emojiTriggerBtn}
            >
              ☺
            </button>

            <input
              id="story-comment-input"
              name="storyComment"
              ref={commentInputRef}
              type="text"
              maxLength={400}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={`Reply to ${activeGroup.author.username}...`}
              className={styles.commentInput}
            />

            <button
              type="submit"
              disabled={isSendingComment || commentText.trim().length === 0}
              aria-label="Send comment"
              className={styles.sendBtn}
            >
              ➤
            </button>
          </form>
        </div>
        {toastMessage && (
          <div className={styles.viewerToast} role="status">
            {toastMessage}
          </div>
        )}
      </div>
    </div>
  );
}
