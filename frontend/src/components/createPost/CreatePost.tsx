import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type SyntheticEvent,
} from "react";
import EmojiPicker, { type EmojiClickData } from "emoji-picker-react";
import uploadIcon from "../../assets/update-img 1.svg";
import smileIcon from "../../assets/icons/smileIcon.svg";
import { API_URL, CREATE_POST_CONFIG } from "../../utils/constants";
import styles from "./CreatePost.module.css";

export interface CreatePostPayload {
  caption: string;
  file: File | null;
  previewUrl: string | null;
  mediaType: "image" | "video";
}

interface CreatePostProps {
  isOpen?: boolean;
  username: string;
  avatarSrc?: string;
  formId?: string;
  onClose?: () => void;
  onChangeCanShare?: (canShare: boolean) => void;
  onSubmitPost?: (payload: CreatePostPayload) => Promise<void> | void;
}

function resolveAvatarUrl(rawAvatar?: string): string | undefined {
  if (!rawAvatar) return undefined;
  if (
    rawAvatar.startsWith("data:") ||
    rawAvatar.startsWith("http://") ||
    rawAvatar.startsWith("https://") ||
    rawAvatar.startsWith("blob:")
  ) {
    return rawAvatar;
  }

  const baseOrigin = API_URL.replace(/\/api\/?$/, "");
  const normalizedPath = rawAvatar.startsWith("/")
    ? rawAvatar
    : `/${rawAvatar}`;
  return `${baseOrigin}${normalizedPath}`;
}

export const CreatePost = ({
  isOpen = true,
  username,
  avatarSrc,
  formId = "create-post-form",
  onClose,
  onChangeCanShare,
  onSubmitPost,
}: CreatePostProps) => {
  const [caption, setCaption] = useState<string>("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const emojiPickerWrapperRef = useRef<HTMLDivElement | null>(null);

  let mediaType: "image" | "video" = "image";
  if (selectedFile && selectedFile.type.startsWith("video/")) {
    mediaType = "video";
  }

  const hasCaptionText = caption.trim().length > 0;
  const hasSelectedFile = selectedFile !== null;
  const canShare = (hasCaptionText || hasSelectedFile) && !isSubmitting;

  useEffect(() => {
    if (onChangeCanShare) {
      onChangeCanShare(canShare);
    }
  }, [canShare, onChangeCanShare]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (isEmojiPickerOpen) {
          setIsEmojiPickerOpen(false);
          return;
        }
        if (isSubmitting) {
          return;
        }
        if (onClose) {
          onClose();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, isEmojiPickerOpen, isSubmitting, onClose]);

  useEffect(() => {
    if (!isEmojiPickerOpen) {
      return;
    }

    const handleOutsideClick = (event: MouseEvent) => {
      const targetNode = event.target as Node;
      if (
        emojiPickerWrapperRef.current &&
        !emojiPickerWrapperRef.current.contains(targetNode)
      ) {
        setIsEmojiPickerOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [isEmojiPickerOpen]);

  if (!isOpen) {
    return null;
  }

  const handleCaptionChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = event.target.value.slice(
      0,
      CREATE_POST_CONFIG.maxCaptionLength,
    );
    setCaption(nextValue);
    if (submitError) {
      setSubmitError(null);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    const chosenFile = files && files.length > 0 ? files[0] : null;

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setSelectedFile(chosenFile);
    setSubmitError(null);

    if (chosenFile) {
      const nextPreviewUrl = URL.createObjectURL(chosenFile);
      setPreviewUrl(nextPreviewUrl);
    } else {
      setPreviewUrl(null);
    }

    event.target.value = "";
  };

  const handleToggleEmojiPicker = () => {
    setIsEmojiPickerOpen((prevState) => !prevState);
  };

  const handleEmojiSelect = (emojiData: EmojiClickData) => {
    const emoji = emojiData.emoji;
    const maxLength = CREATE_POST_CONFIG.maxCaptionLength;
    const textareaElement = textareaRef.current;

    if (textareaElement) {
      const selectionStart = textareaElement.selectionStart ?? caption.length;
      const selectionEnd = textareaElement.selectionEnd ?? caption.length;
      const beforeText = caption.slice(0, selectionStart);
      const afterText = caption.slice(selectionEnd);
      const combinedText = `${beforeText}${emoji}${afterText}`.slice(
        0,
        maxLength,
      );
      setCaption(combinedText);

      const nextCursorPosition = Math.min(
        selectionStart + emoji.length,
        maxLength,
      );
      setIsEmojiPickerOpen(false);

      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(
            nextCursorPosition,
            nextCursorPosition,
          );
        }
      });
      return;
    }

    const updatedWithEmoji = `${caption}${emoji}`.slice(0, maxLength);
    setCaption(updatedWithEmoji);
    setIsEmojiPickerOpen(false);
  };

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canShare || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      if (onSubmitPost) {
        await onSubmitPost({
          caption: caption.trim(),
          file: selectedFile,
          previewUrl,
          mediaType,
        });
      }

      setCaption("");
      setSelectedFile(null);
      setPreviewUrl(null);
      setIsEmojiPickerOpen(false);
    } catch (error) {
      console.error("Failed to share post:", error);
      setSubmitError("Failed to publish post. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  let mediaPreviewContent = (
    <div className={styles.uploadPlaceholder}>
      <img
        src={uploadIcon}
        alt=""
        aria-hidden="true"
        className={styles.uploadIcon}
      />
      <span className={styles.uploadText}>Upload photo or video</span>
    </div>
  );

  if (previewUrl && mediaType === "video") {
    mediaPreviewContent = (
      <video
        src={previewUrl}
        controls
        playsInline
        className={styles.previewMedia}
      />
    );
  } else if (previewUrl) {
    mediaPreviewContent = (
      <img
        src={previewUrl}
        alt="Selected post preview"
        className={styles.previewMedia}
      />
    );
  }

  const displayAvatarSrc = resolveAvatarUrl(avatarSrc);

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Create new post"
      onClick={() => {
        if (!isSubmitting && onClose) {
          onClose();
        }
      }}
    >
      <div
        className={styles.modalCard}
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <div className={styles.modalHeader}>
          <button
            type="button"
            className={styles.closeBtn}
            disabled={isSubmitting}
            onClick={() => {
              setIsEmojiPickerOpen(false);
              onClose?.();
            }}
            aria-label="Close create post modal"
          >
            ✕
          </button>
          <span className={styles.modalTitle}>Create new post</span>
          <button
            type="submit"
            form={formId}
            disabled={!canShare}
            className={styles.shareBtn}
          >
            {isSubmitting ? "Sharing..." : "Share"}
          </button>
        </div>

        <form id={formId} className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.body}>
            <section className={styles.uploadPane} aria-label="Upload media">
              <label className={styles.uploadArea}>
                <input
                  type="file"
                  accept="image/*,video/*"
                  disabled={isSubmitting}
                  onChange={handleFileChange}
                  className={styles.fileInput}
                />
                {mediaPreviewContent}
              </label>
            </section>

            <section className={styles.detailsPane} aria-label="Post details">
              <div className={styles.captionSection}>
                <div className={styles.authorRow}>
                  {displayAvatarSrc ? (
                    <img
                      src={displayAvatarSrc}
                      alt={username}
                      className={styles.avatar}
                    />
                  ) : (
                    <span className={styles.avatarFallback}>
                      {username.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className={styles.username}>{username}</span>
                </div>

                <div className={styles.captionBox}>
                  <textarea
                    id="post-caption"
                    name="caption"
                    ref={textareaRef}
                    className={styles.textarea}
                    value={caption}
                    disabled={isSubmitting}
                    onChange={handleCaptionChange}
                    placeholder="Write a caption..."
                    aria-label="Write a caption"
                  />

                  <div className={styles.captionFooter}>
                    <div
                      ref={emojiPickerWrapperRef}
                      className={styles.emojiWrapper}
                    >
                      <button
                        type="button"
                        className={styles.emojiBtn}
                        disabled={isSubmitting}
                        onClick={handleToggleEmojiPicker}
                        aria-expanded={isEmojiPickerOpen}
                        aria-label="Open emoji picker"
                      >
                        <img
                          src={smileIcon}
                          alt=""
                          aria-hidden="true"
                          className={styles.emojiIcon}
                        />
                      </button>

                      {isEmojiPickerOpen && (
                        <div
                          className={styles.emojiModal}
                          role="dialog"
                          aria-label="Choose an emoji"
                        >
                          <EmojiPicker
                            onEmojiClick={handleEmojiSelect}
                            searchDisabled={false}
                            skinTonesDisabled={false}
                            width="100%"
                            height={340}
                          />
                        </div>
                      )}
                    </div>

                    <span className={styles.counter}>
                      {caption.length}/{CREATE_POST_CONFIG.maxCaptionLength}
                    </span>
                  </div>
                </div>

                {submitError && (
                  <p
                    role="alert"
                    style={{
                      color: "#d93025",
                      marginTop: "8px",
                      fontSize: "13px",
                    }}
                  >
                    {submitError}
                  </p>
                )}
              </div>

              <div className={styles.detailsEmptySpace} aria-hidden="true" />
            </section>
          </div>
        </form>
      </div>
    </div>
  );
};
