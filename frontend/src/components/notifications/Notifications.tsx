import { useCallback, useEffect, useState } from "react";
import api from "../../services/axios";
import { API_URL } from "../../utils/constants";
import styles from "./Notifications.module.css";
export type NotificationType = "like" | "comment" | "follow" | "message";

interface NotificationSender {
  _id: string;
  username?: string;
  fullName?: string;
  avatar?: string;
}

interface NotificationPost {
  _id: string;
  image?: string;
  video?: string;
  poster?: string;
  thumbnail?: string;
  previewImage?: string;
  caption?: string;
  text?: string;
}

interface NotificationStory {
  _id: string;
  image?: string;
  poster?: string;
  thumbnail?: string;
  caption?: string;
  expiresAt?: string;
}

interface BackendNotification {
  _id: string;
  type: NotificationType;
  sender?: NotificationSender | null;
  post?: NotificationPost | null;
  story?: NotificationStory | null;
  text?: string;
  read?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

interface GetNotificationsResponse {
  success: boolean;
  count: number;
  totalCount?: number;
  unreadCount: number;
  page?: number;
  limit?: number;
  hasMore?: boolean;
  notifications: BackendNotification[];
}

export interface NotificationItem {
  id: string;
  senderId?: string;
  postId?: string;
  storyId?: string;
  type: NotificationType;
  username: string;
  avatarUrl: string;
  actionFirstLine: string;
  actionSecondLine: string;
  timeAgo: string;
  postPreviewUrl?: string;
  read: boolean;
}

interface NotificationsProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectUser?: (userId: string) => void;
  onSelectPost?: (postId: string) => void;
  onUnreadCountChange?: (unreadCount: number) => void;
}

const DEFAULT_AVATAR_URL = "https://picsum.photos/seed/default-avatar/80/80";
const VIDEO_EXT_REGEX = /\.(mp4|webm|ogg|mov|m4v)(\?|#|$)/i;

function isVideoMediaUrl(url?: string): boolean {
  if (!url) return false;
  return VIDEO_EXT_REGEX.test(url) || url.startsWith("data:video/");
}

function resolveMediaUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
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

function formatTimeAgo(dateString?: string): string {
  if (!dateString) return "";
  const timestamp = new Date(dateString).getTime();
  if (Number.isNaN(timestamp)) return "";

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return `${diffSeconds} s`;

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} m`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} d`;

  const diffWeeks = Math.floor(diffDays / 7);
  return `${diffWeeks} w`;
}

function mapNotification(raw: BackendNotification): NotificationItem {
  const username = raw.sender?.username || "someone";
  const resolvedAvatar =
    resolveMediaUrl(raw.sender?.avatar) || DEFAULT_AVATAR_URL;

  const isStoryNotification =
    raw.type !== "message" &&
    (Boolean(raw.story?._id) ||
      (raw.type !== "follow" && !raw.post?._id && Boolean(raw.text?.trim())));

  const rawPoster =
    raw.post?.poster ||
    raw.post?.thumbnail ||
    raw.post?.previewImage ||
    raw.story?.poster ||
    raw.story?.thumbnail;

  const rawMedia =
    rawPoster || raw.post?.image || raw.story?.image || raw.post?.video;

  const resolvedPreview =
    raw.type === "follow" || raw.type === "message"
      ? undefined
      : resolveMediaUrl(rawMedia);

  let actionFirstLine = "";
  let actionSecondLine = "";

  if (raw.type === "message") {
    actionFirstLine = "sent you";
    actionSecondLine = "a message.";
  } else if (isStoryNotification) {
    const trimmedText = (raw.text || "").trim();
    const hasStoryWord = trimmedText.toLowerCase().includes("story");

    if (raw.type === "comment") {
      actionFirstLine = "commented on";
      actionSecondLine = trimmedText
        ? `your story: "${trimmedText}"`
        : "your story.";
    } else if (trimmedText) {
      actionFirstLine = hasStoryWord ? trimmedText : `${trimmedText} on`;
      actionSecondLine = hasStoryWord ? "." : "your story.";
    } else {
      actionFirstLine = "liked";
      actionSecondLine = "your story.";
    }
  } else if (raw.type === "like") {
    actionFirstLine = "liked your";
    actionSecondLine = "photo.";
  } else if (raw.type === "comment") {
    actionFirstLine = "commented";
    actionSecondLine = "your photo.";
  } else {
    actionFirstLine = "started";
    actionSecondLine = "following.";
  }

  return {
    id: String(raw._id),
    senderId: raw.sender?._id ? String(raw.sender._id) : undefined,
    postId: raw.post?._id ? String(raw.post._id) : undefined,
    storyId: raw.story?._id ? String(raw.story._id) : undefined,
    type: raw.type,
    username,
    avatarUrl: resolvedAvatar,
    actionFirstLine,
    actionSecondLine,
    timeAgo: formatTimeAgo(raw.updatedAt || raw.createdAt),
    postPreviewUrl: resolvedPreview,
    read: Boolean(raw.read),
  };
}

export function Notifications({
  isOpen,
  onClose,
  onSelectUser,
  onSelectPost,
  onUnreadCountChange,
}: NotificationsProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [brokenPreviewIds, setBrokenPreviewIds] = useState<
    Record<string, boolean>
  >({});

  const syncUnreadCount = useCallback(
    (nextCount: number) => {
      const safeCount = Math.max(0, nextCount);
      setUnreadCount(safeCount);
      onUnreadCountChange?.(safeCount);
    },
    [onUnreadCountChange],
  );

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    let isCancelled = false;

    const fetchNotifications = async () => {
      setIsLoading(true);
      setErrorMessage("");

      try {
        const response =
          await api.get<GetNotificationsResponse>("/notifications");
        if (isCancelled) return;

        const rawList = Array.isArray(response.data?.notifications)
          ? response.data.notifications
          : [];
        const mapped = rawList.map(mapNotification);

        setItems(mapped);

        if (typeof response.data?.unreadCount === "number") {
          syncUnreadCount(response.data.unreadCount);
        }
      } catch (err) {
        if (isCancelled) return;
        console.error("Failed to fetch notifications:", err);
        setItems([]);
        setErrorMessage("Failed to load notifications");
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };

    void fetchNotifications();

    return () => {
      isCancelled = true;
    };
  }, [isOpen, syncUnreadCount]);

  const handleNotificationClick = async (item: NotificationItem) => {
    if (!item.read) {
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)),
      );
      syncUnreadCount(unreadCount - 1);

      try {
        await api.patch(`/notifications/${item.id}/read`);
      } catch (err) {
        console.error("Failed to mark notification as read:", err);
      }
    }

    if (item.type === "follow" && item.senderId) {
      onSelectUser?.(item.senderId);
      onClose();
      return;
    }

    if (item.postId && onSelectPost) {
      onSelectPost(item.postId);
      onClose();
      return;
    }

    if (item.senderId) {
      onSelectUser?.(item.senderId);
      onClose();
    }
  };

  if (!isOpen) {
    return null;
  }

  return (
    <aside
      className={styles.drawer}
      role="dialog"
      aria-modal="false"
      aria-labelledby="notifications-title"
      onClick={(e) => e.stopPropagation()}
    >
      <h2 id="notifications-title" className={styles.title}>
        Notifications
      </h2>

      <p className={styles.sectionLabel}>New</p>

      {isLoading ? (
        <p className={styles.emptyText}>Loading notifications...</p>
      ) : errorMessage ? (
        <p className={styles.emptyText}>{errorMessage}</p>
      ) : items.length === 0 ? (
        <p className={styles.emptyText}>No notifications yet</p>
      ) : (
        <ul className={styles.list}>
          {items.map((item) => {
            const showPreview =
              Boolean(item.postPreviewUrl) && !brokenPreviewIds[item.id];

            return (
              <li
                key={item.id}
                className={styles.item}
                onClick={() => void handleNotificationClick(item)}
              >
                <img
                  src={item.avatarUrl}
                  alt={`${item.username} avatar`}
                  className={styles.avatar}
                />

                <div className={styles.textBlock}>
                  <p className={styles.textLine}>
                    <span className={styles.username}>{item.username}</span>
                    <span>{item.actionFirstLine}</span>
                  </p>
                  <p className={styles.textLine}>
                    <span>{item.actionSecondLine}</span>
                    <span className={styles.timeAgo}>{item.timeAgo}</span>
                  </p>
                  {item.read && <span className={styles.readTag}>read</span>}
                </div>
                {showPreview &&
                  (isVideoMediaUrl(item.postPreviewUrl) ? (
                    <video
                      src={item.postPreviewUrl}
                      muted
                      playsInline
                      preload="metadata"
                      aria-hidden="true"
                      className={styles.postPreview}
                      onError={() =>
                        setBrokenPreviewIds((prev) => ({
                          ...prev,
                          [item.id]: true,
                        }))
                      }
                    />
                  ) : (
                    <img
                      src={item.postPreviewUrl}
                      alt="Notification preview"
                      className={styles.postPreview}
                      onError={() =>
                        setBrokenPreviewIds((prev) => ({
                          ...prev,
                          [item.id]: true,
                        }))
                      }
                    />
                  ))}
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
