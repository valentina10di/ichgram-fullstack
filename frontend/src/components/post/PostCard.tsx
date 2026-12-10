import { useEffect, useRef, useState, type CSSProperties } from "react";
import commentIcon from "../../assets/icons/comment-icon.svg";
import { FollowButton } from "../follow/FollowButton";
import styles from "./PostCard.module.css";

export type PostMediaType = "image" | "video";
export const MAX_POST_VIDEO_SECONDS = 15;

const MOBILE_BREAKPOINT_PX = 768;

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/api\/?$/, "");

export interface FeedPost {
  id: string;
  authorId?: string;
  username: string;
  avatarUrl: string;
  timeAgo: string;
  isFollowing: boolean;
  mediaType?: PostMediaType;
  mediaUrl?: string;
  posterUrl?: string;
  videoDurationSec?: number;
  imageUrl?: string;
  imageAlt: string;
  likesCount: number;
  isLiked?: boolean;
  caption: string;
  previewComment?: {
    username: string;
    text: string;
  };
  commentsCount: number;
}

export interface PostCardProps {
  post: FeedPost;
  hasStory?: boolean;
  hasUnreadStory?: boolean;
  showStoryPlusButton?: boolean;
  onAvatarClick?: () => void;
  onAuthorClick?: () => void;
  onOpenPost?: (post: FeedPost) => void;
}

function formatLikesCount(count: number | undefined | null): string {
  const safeCount =
    typeof count === "number" && Number.isFinite(count) ? count : 0;
  return safeCount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function getIsMobileViewport(): boolean {
  if (typeof window === "undefined") return false;

  return window.innerWidth < MOBILE_BREAKPOINT_PX;
}

function resolveMediaUrl(rawUrl: string | undefined | null): string {
  const trimmed = (rawUrl ?? "").trim();

  if (!trimmed) return "";
  if (/^(https?:\/\/|data:|blob:)/i.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith("/uploads/")) {
    return `${API_BASE_URL}${trimmed}`;
  }

  return trimmed;
}

export function PostCard({
  post,
  hasStory = false,
  hasUnreadStory = false,
  onAvatarClick,
  onAuthorClick,
  onOpenPost,
}: PostCardProps) {
  const [liked, setLiked] = useState<boolean>(Boolean(post.isLiked));
  const [likes, setLikes] = useState<number>(
    typeof post.likesCount === "number" ? post.likesCount : 0,
  );

  const [following, setFollowing] = useState<boolean>(post.isFollowing);
  const [expandedCaption, setExpandedCaption] = useState<boolean>(false);

  const [mediaError, setMediaError] = useState<string | null>(null);
  const [imageLoadError, setImageLoadError] = useState<boolean>(false);

  const [isMobile, setIsMobile] = useState<boolean>(getIsMobileViewport);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [showMobileOverlay, setShowMobileOverlay] = useState<boolean>(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hideOverlayTimerRef = useRef<number | null>(null);

  const resolvedMediaUrl = resolveMediaUrl(post.mediaUrl ?? post.imageUrl);
  const resolvedAvatarUrl = resolveMediaUrl(post.avatarUrl);

  const [videoBackdropUrl, setVideoBackdropUrl] = useState<string>(
    resolveMediaUrl(post.posterUrl),
  );

  const isVideoPost =
    post.mediaType === "video" ||
    /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(resolvedMediaUrl);

  const isPresetDurationTooLong =
    isVideoPost &&
    typeof post.videoDurationSec === "number" &&
    post.videoDurationSec > MAX_POST_VIDEO_SECONDS;

  const clearHideOverlayTimer = () => {
    if (hideOverlayTimerRef.current !== null) {
      window.clearTimeout(hideOverlayTimerRef.current);

      hideOverlayTimerRef.current = null;
    }
  };

  const scheduleMobileOverlayHide = () => {
    clearHideOverlayTimer();

    hideOverlayTimerRef.current = window.setTimeout(() => {
      setShowMobileOverlay(false);
    }, 1200);
  };

  const releaseVideoBuffer = (videoEl: HTMLVideoElement | null) => {
    if (!videoEl) return;
    videoEl.pause();
    videoEl.removeAttribute("src");
    videoEl.load();
    setIsPlaying(false);
    setShowMobileOverlay(true);
  };

  useEffect(() => {
    setLiked(Boolean(post.isLiked));

    setLikes(typeof post.likesCount === "number" ? post.likesCount : 0);
  }, [post.id, post.isLiked, post.likesCount]);

  useEffect(() => {
    setFollowing(post.isFollowing);
  }, [post.id, post.authorId, post.isFollowing]);

  useEffect(() => {
    if (!post.authorId) return;

    const handleExternalFollowChanged = (event: Event) => {
      const customEvent = event as CustomEvent<{
        targetUserId?: string;
        isFollowing?: boolean;
      }>;
      const detail = customEvent.detail;
      if (!detail || detail.targetUserId !== post.authorId) return;

      if (typeof detail.isFollowing === "boolean") {
        setFollowing(detail.isFollowing);
      }
    };

    window.addEventListener("follow:changed", handleExternalFollowChanged);
    return () => {
      window.removeEventListener("follow:changed", handleExternalFollowChanged);
    };
  }, [post.authorId]);

  useEffect(() => {
    setVideoBackdropUrl(resolveMediaUrl(post.posterUrl));
  }, [post.id, post.posterUrl, resolvedMediaUrl]);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(getIsMobileViewport());
    };

    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      clearHideOverlayTimer();
    };
  }, []);

  useEffect(() => {
    const videoEl = videoRef.current;

    if (!isVideoPost || !videoEl) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting && !videoEl.paused) {
          videoEl.pause();
        }
      },

      { threshold: 0.35 },
    );

    observer.observe(videoEl);
    return () => {
      observer.disconnect();

      videoEl.pause();
    };
  }, [isVideoPost, resolvedMediaUrl]);

  useEffect(() => {
    clearHideOverlayTimer();
    setIsPlaying(false);
    setShowMobileOverlay(true);
    setImageLoadError(false);

    if (!isVideoPost) {
      setMediaError(null);
      return;
    }

    if (!resolvedMediaUrl) {
      setMediaError("Не указана ссылка на видеофайл.");
      return;
    }

    if (isPresetDurationTooLong) {
      setMediaError(
        `Видео длится ${post.videoDurationSec} сек. — лимит ${MAX_POST_VIDEO_SECONDS} сек.`,
      );
      return;
    }

    setMediaError(null);
  }, [
    post.id,
    post.videoDurationSec,
    resolvedMediaUrl,
    isVideoPost,
    isPresetDurationTooLong,
  ]);

  const handleVideoMetadataLoaded = () => {
    const videoEl = videoRef.current;

    if (!videoEl || !Number.isFinite(videoEl.duration)) return;

    if (videoEl.duration > MAX_POST_VIDEO_SECONDS + 0.5) {
      releaseVideoBuffer(videoEl);

      setMediaError(
        `Видео длится ${Math.round(videoEl.duration)} сек. — допустимы ролики до ${MAX_POST_VIDEO_SECONDS} сек.`,
      );
    } else {
      setMediaError(null);
    }
  };

  const handleVideoLoadedData = () => {
    if ((post.posterUrl ?? "").trim()) {
      return;
    }
    const videoEl = videoRef.current;

    if (!videoEl) {
      return;
    }

    try {
      const canvas = document.createElement("canvas");
      canvas.width = 24;
      canvas.height = 24;
      const context = canvas.getContext("2d");
      if (!context) {
        return;
      }

      context.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      const frameDataUrl = canvas.toDataURL("image/jpeg", 0.6);
      setVideoBackdropUrl(frameDataUrl);
    } catch {
      // Если чтение кадра ограничено политикой CORS, оставляем базовый фон контейнера
    }
  };

  const handleVideoError = () => {
    const videoEl = videoRef.current;
    const code = videoEl?.error?.code;
    releaseVideoBuffer(videoEl);

    if (code === MediaError.MEDIA_ERR_NETWORK) {
      setMediaError(
        "Ошибка сети при загрузке видео. Проверьте подключение или ссылку.",
      );
    } else if (code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) {
      setMediaError(
        "Видео не загрузилось: ссылка недоступна или формат/кодек не поддерживается.",
      );
    } else if (code === MediaError.MEDIA_ERR_DECODE) {
      setMediaError(
        "Видеофайл повреждён или не может быть воспроизведён в браузере.",
      );
    } else {
      setMediaError(
        "Не удалось загрузить видео. Проверьте ссылку или попробуйте другой файл.",
      );
    }
  };

  const handleMobileVideoTap = () => {
    if (!isMobile) return;
    const videoEl = videoRef.current;

    if (!videoEl) return;
    setShowMobileOverlay(true);

    if (videoEl.paused) {
      void videoEl.play();
      scheduleMobileOverlayHide();
    } else {
      clearHideOverlayTimer();

      videoEl.pause();
    }
  };

  const handleToggleLike = () => {
    const nextLiked = !liked;
    setLiked(nextLiked);
    setLikes((currentLikes) =>
      nextLiked ? currentLikes + 1 : Math.max(0, currentLikes - 1),
    );
  };

  const handleToggleFollow = () => {
    setFollowing((prev) => !prev);
  };

  const maxCaptionLength = 42;

  const isLongCaption = post.caption.length > maxCaptionLength;

  const displayedCaption =
    !expandedCaption && isLongCaption
      ? `${post.caption.slice(0, maxCaptionLength).trim()}...`
      : post.caption;

  const hasVideoError = isVideoPost && Boolean(mediaError);

  const resolvedPosterUrl = resolveMediaUrl(post.posterUrl);

  const videoStageStyle = resolvedPosterUrl
    ? ({ "--poster-bg": `url("${resolvedPosterUrl}")` } as CSSProperties)
    : undefined;

  const avatarFallbackLetter = (post.username || "U").slice(0, 1).toUpperCase();

  const avatarRingClassName = [
    styles.avatarRing,
    hasStory
      ? hasUnreadStory
        ? styles.avatarRingStoryUnread
        : styles.avatarRingStorySeen
      : "",
    onAvatarClick ? styles.avatarRingInteractive : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article className={styles.card}>
      <header className={styles.header}>
        <div
          className={avatarRingClassName}
          onClick={onAvatarClick ? () => onAvatarClick() : undefined}
          role={onAvatarClick ? "button" : undefined}
          tabIndex={onAvatarClick ? 0 : undefined}
          aria-label={
            hasStory
              ? `View ${post.username}'s story`
              : `Open ${post.username}'s profile`
          }
          onKeyDown={(e) => {
            if (onAvatarClick && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              onAvatarClick();
            }
          }}
        >
          {resolvedAvatarUrl ? (
            <img
              src={resolvedAvatarUrl}
              alt={`${post.username} avatar`}
              className={styles.avatar}
            />
          ) : (
            <span className={styles.avatarFallback} aria-hidden="true">
              {avatarFallbackLetter}
            </span>
          )}
        </div>

        <div className={styles.headerMeta}>
          <a
            href={`#profile-${post.username}`}
            className={styles.username}
            onClick={(e) => {
              e.preventDefault();
              onAuthorClick?.();
            }}
          >
            {post.username}
          </a>

          {post.timeAgo && (
            <>
              <span className={styles.dot} aria-hidden="true">
                •
              </span>

              <span className={styles.timestamp}>{post.timeAgo}</span>
            </>
          )}

          {post.authorId ? (
            <FollowButton
              targetUserId={post.authorId}
              initialIsFollowing={following}
              followText="follow"
              followingText="following"
              className={styles.followBtn}
              activeClassName={styles.followBtnActive}
              onFollowChange={(nextFollowing) => {
                setFollowing(nextFollowing);
              }}
            />
          ) : (
            <button
              type="button"
              onClick={handleToggleFollow}
              className={`${styles.followBtn} ${
                following ? styles.followBtnActive : ""
              }`}
            >
              {following ? "following" : "follow"}
            </button>
          )}
        </div>
      </header>

      <div
        className={styles.mediaWrapper}
        onClick={() => {
          if (!isVideoPost) {
            onOpenPost?.(post);
          }
        }}
        role={!isVideoPost && onOpenPost ? "button" : undefined}
        tabIndex={!isVideoPost && onOpenPost ? 0 : undefined}
        onKeyDown={(e) => {
          if (
            !isVideoPost &&
            onOpenPost &&
            (e.key === "Enter" || e.key === " ")
          ) {
            e.preventDefault();

            onOpenPost(post);
          }
        }}
      >
        {isVideoPost ? (
          hasVideoError ? (
            <div className={styles.mediaError} role="alert">
              {mediaError}
            </div>
          ) : (
            <div className={styles.videoStage} style={videoStageStyle}>
              {videoBackdropUrl && (
                <div
                  aria-hidden="true"
                  className={styles.blurBackdrop}
                  style={{ backgroundImage: `url("${videoBackdropUrl}")` }}
                />
              )}

              <video
                ref={videoRef}
                src={resolvedMediaUrl}
                poster={resolvedPosterUrl || undefined}
                controls={!isMobile}
                playsInline
                preload="metadata"
                onClick={handleMobileVideoTap}
                onPlay={() => {
                  setIsPlaying(true);

                  if (isMobile) {
                    scheduleMobileOverlayHide();
                  }
                }}
                onPause={() => {
                  setIsPlaying(false);

                  if (isMobile) {
                    clearHideOverlayTimer();

                    setShowMobileOverlay(true);
                  }
                }}
                onEnded={() => {
                  setIsPlaying(false);

                  clearHideOverlayTimer();

                  setShowMobileOverlay(true);
                }}
                onLoadedMetadata={handleVideoMetadataLoaded}
                onLoadedData={handleVideoLoadedData}
                onError={handleVideoError}
                className={`${styles.mediaImage} ${styles.mediaVideo}`}
              />

              {isMobile && (
                <button
                  type="button"
                  onClick={handleMobileVideoTap}
                  aria-label={isPlaying ? "Pause video" : "Play video"}
                  className={`${styles.centerPlayBtn} ${
                    isPlaying && !showMobileOverlay
                      ? styles.centerPlayBtnHidden
                      : ""
                  }`}
                >
                  {isPlaying ? "❚❚" : "▶"}
                </button>
              )}
            </div>
          )
        ) : resolvedMediaUrl && !imageLoadError ? (
          <>
            <img
              src={resolvedMediaUrl}
              alt=""
              aria-hidden="true"
              className={styles.blurBackdrop}
            />

            <img
              src={resolvedMediaUrl}
              alt={post.imageAlt}
              onError={() => setImageLoadError(true)}
              className={styles.mediaImage}
            />
          </>
        ) : (
          <div className={styles.mediaError}>Изображение недоступно</div>
        )}
      </div>

      <div className={styles.footer}>
        <div className={styles.actionsRow}>
          <button
            type="button"
            onClick={handleToggleLike}
            aria-label={liked ? "Unlike post" : "Like post"}
            aria-pressed={liked}
            className={`${styles.iconBtn} ${liked ? styles.likeBtnActive : ""}`}
          >
            <svg
              viewBox="0 0 24 24"
              className={styles.actionIcon}
              aria-hidden="true"
            >
              <path
                d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                fill={liked ? "#ed4956" : "none"}
                stroke={liked ? "#ed4956" : "#000000"}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onOpenPost?.(post)}
            aria-label="Open comments"
            className={styles.iconBtn}
          >
            <img src={commentIcon} alt="" className={styles.actionIcon} />
          </button>
        </div>

        <p className={styles.likesCount}>{formatLikesCount(likes)} likes</p>

        <p className={styles.captionBlock}>
          <span className={styles.captionAuthor}>{post.username}</span>

          <span className={styles.captionText}>{displayedCaption}</span>

          {isLongCaption && (
            <button
              type="button"
              onClick={() => setExpandedCaption((prev) => !prev)}
              className={styles.moreBtn}
            >
              {expandedCaption ? "less" : "more"}
            </button>
          )}
        </p>

        {post.previewComment && (
          <p className={styles.previewComment}>
            <span className={styles.captionAuthor}>
              {post.previewComment.username}
            </span>

            <span className={styles.captionText}>
              {post.previewComment.text}
            </span>
          </p>
        )}

        <button
          type="button"
          onClick={() => onOpenPost?.(post)}
          className={styles.viewCommentsBtn}
        >
          View all comments ({post.commentsCount})
        </button>
      </div>
    </article>
  );
}







