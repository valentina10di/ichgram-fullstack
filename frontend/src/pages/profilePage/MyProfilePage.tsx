import { useEffect, useRef, useState } from "react";
import api from "../../services/axios";
import { API_URL } from "../../utils/constants";
import {
  ProfileView,
  type ProfilePostItem,
  type UserProfileData,
} from "../../components/profile/ProfileView";

interface BackendUser {
  _id?: string;
  id?: string;
  username?: string;
  fullName?: string;
  avatar?: string;
  bio?: string;
  website?: string;
  followersCount?: number;
  followingCount?: number;
  followers?: unknown[];
  following?: unknown[];
  postsCount?: number;
  isFollowing?: boolean;
}

interface BackendPostAuthor {
  _id?: string;
  id?: string;
  username?: string;
  avatar?: string;
}

interface BackendComment {
  _id?: string;
  id?: string;
  text?: string;
  createdAt?: string;
  likesCount?: number;
  likes?: unknown[];
  isLiked?: boolean;
  author?: BackendPostAuthor;
  user?: BackendPostAuthor;
}

interface BackendPost {
  _id?: string;
  id?: string;
  image?: string;
  mediaUrl?: string;
  mediaType?: "image" | "video";
  caption?: string;
  createdAt?: string;
  likesCount?: number;
  likes?: unknown[];
  isLiked?: boolean;
  isLikedByMe?: boolean;
  comments?: BackendComment[];
  author?: BackendPostAuthor | string;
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

function formatWebsiteData(rawWebsite?: string): {
  websiteUrl: string;
  websiteLabel: string;
} {
  const trimmed = (rawWebsite || "").trim();
  if (!trimmed) {
    return { websiteUrl: "", websiteLabel: "" };
  }

  const normalizedUrl = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  const cleanLabel = normalizedUrl
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");

  return {
    websiteUrl: normalizedUrl,
    websiteLabel: cleanLabel,
  };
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

function mapBackendComment(
  comment: BackendComment,
  fallbackUsername: string,
  fallbackAvatar: string,
) {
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

function mapBackendPost(
  post: BackendPost,
  defaultUsername: string,
  defaultAvatar: string,
): ProfilePostItem {
  const rawMedia = post.image || post.mediaUrl || "";
  const isVideo =
    post.mediaType === "video" || /\.(mp4|webm|ogg|mov)$/i.test(rawMedia);
  const mediaSrc = resolveMediaSrc(rawMedia);
  const likesCount =
    typeof post.likesCount === "number"
      ? post.likesCount
      : Array.isArray(post.likes)
        ? post.likes.length
        : 0;

  const rawComments = Array.isArray(post.comments) ? post.comments : [];

  return {
    id: String(post._id || post.id || Math.random()),
    imageUrl: mediaSrc,
    imageAlt: post.caption ? post.caption.slice(0, 80) : "User post media",
    mediaType: isVideo ? "video" : "image",
    caption: post.caption || "",
    timeAgo: formatRelativeTime(post.createdAt),
    likesCount,
    isLiked: Boolean(post.isLiked ?? post.isLikedByMe),
    comments: rawComments.map((item) =>
      mapBackendComment(item, defaultUsername, defaultAvatar),
    ),
  };
}

export function MyProfilePage() {
  const [profileData, setProfileData] = useState<UserProfileData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const activeUserIdRef = useRef<string>("");

  useEffect(() => {
    activeUserIdRef.current = profileData?.id || "";
  }, [profileData?.id]);

  useEffect(() => {
    let isCancelled = false;

    const loadMyProfile = async () => {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const meResponse = await api.get("/users/");
        const meUser: BackendUser | undefined =
          meResponse.data?.user || meResponse.data;

        const targetUserId = String(meUser?._id || meUser?.id || "");
        if (!targetUserId) {
          throw new Error("User ID was not found");
        }

        let followStatusData: {
          followersCount?: number;
          followingCount?: number;
        } = {};

        try {
          const followStatusRes = await api.get(
            `/follows/${targetUserId}/status`,
          );
          followStatusData = followStatusRes.data || {};
        } catch {
          followStatusData = {};
        }

        const postsResponse = await api.get(`/posts/user/${targetUserId}`);
        const rawPosts: BackendPost[] = Array.isArray(postsResponse.data)
          ? postsResponse.data
          : Array.isArray(postsResponse.data?.posts)
            ? postsResponse.data.posts
            : [];

        const username = meUser?.username || "user";
        const avatarUrl = resolveMediaSrc(meUser?.avatar);
        const mappedPosts = rawPosts.map((item) =>
          mapBackendPost(item, username, avatarUrl),
        );

        const followersNum =
          typeof followStatusData.followersCount === "number"
            ? followStatusData.followersCount
            : typeof meUser?.followersCount === "number"
              ? meUser.followersCount
              : Array.isArray(meUser?.followers)
                ? meUser.followers.length
                : 0;

        const followingNum =
          typeof followStatusData.followingCount === "number"
            ? followStatusData.followingCount
            : typeof meUser?.followingCount === "number"
              ? meUser.followingCount
              : Array.isArray(meUser?.following)
                ? meUser.following.length
                : 0;

        const postsNum =
          typeof meUser?.postsCount === "number"
            ? meUser.postsCount
            : mappedPosts.length;

        const { websiteUrl, websiteLabel } = formatWebsiteData(meUser?.website);

        const builtProfile: UserProfileData = {
          id: targetUserId,
          username,
          fullName: meUser?.fullName,
          avatarText: buildAvatarInitials(username, meUser?.fullName),
          avatarUrl: avatarUrl || undefined,
          hasActiveStory: false,
          hasStory: false,
          isStorySeen: false,
          isOwnProfile: true,
          isFollowing: false,
          postsCount: postsNum,
          followersCount: followersNum,
          followingCount: followingNum,
          bio: meUser?.bio || "",
          websiteLabel,
          websiteUrl,
          posts: mappedPosts,
        };

        if (!isCancelled) {
          setProfileData(builtProfile);
        }
      } catch (err) {
        if (!isCancelled) {
          console.error("Failed to load profile data:", err);
          setErrorMessage("Could not load profile data from server.");
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };

    loadMyProfile();

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    const handlePostCreated = async (event: Event) => {
      const customEvent = event as CustomEvent<{ post?: BackendPost }>;
      const createdPost = customEvent.detail?.post;
      const targetUserId = activeUserIdRef.current;

      const postAuthorId =
        typeof createdPost?.author === "object" && createdPost.author !== null
          ? String(createdPost.author._id || createdPost.author.id || "")
          : typeof createdPost?.author === "string"
            ? createdPost.author
            : "";

      const isForCurrentProfile =
        !postAuthorId || !targetUserId || postAuthorId === targetUserId;

      if (createdPost && isForCurrentProfile) {
        setProfileData((prev) => {
          if (!prev) return null;

          const mapped = mapBackendPost(
            createdPost,
            prev.username,
            prev.avatarUrl || "",
          );
          const alreadyExists = prev.posts.some((item) => item.id === mapped.id);

          return {
            ...prev,
            postsCount: alreadyExists ? prev.postsCount : prev.postsCount + 1,
            posts: alreadyExists ? prev.posts : [mapped, ...prev.posts],
          };
        });
      }

      if (!targetUserId) return;

      try {
        const postsResponse = await api.get(`/posts/user/${targetUserId}`);
        const rawPosts: BackendPost[] = Array.isArray(postsResponse.data)
          ? postsResponse.data
          : Array.isArray(postsResponse.data?.posts)
            ? postsResponse.data.posts
            : [];

        setProfileData((prev) => {
          if (!prev || prev.id !== targetUserId) return prev;
          const mappedPosts = rawPosts.map((item) =>
            mapBackendPost(item, prev.username, prev.avatarUrl || ""),
          );
          return {
            ...prev,
            posts: mappedPosts,
            postsCount: Math.max(mappedPosts.length, prev.postsCount),
          };
        });
      } catch (err) {
        console.error("Failed to sync profile posts after post:created:", err);
      }
    };

    const handleFollowChanged = (event: Event) => {
      const customEvent = event as CustomEvent<{ isFollowing?: boolean }>;
      if (typeof customEvent.detail?.isFollowing !== "boolean") return;

      const delta = customEvent.detail.isFollowing ? 1 : -1;
      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              followingCount: Math.max(0, prev.followingCount + delta),
            }
          : null,
      );
    };

    window.addEventListener("post:created", handlePostCreated);
    window.addEventListener("follow:changed", handleFollowChanged);

    return () => {
      window.removeEventListener("post:created", handlePostCreated);
      window.removeEventListener("follow:changed", handleFollowChanged);
    };
  }, []);

  if (isLoading) {
    return (
      <section aria-label="User profile">
        <div>
          <p>Loading profile...</p>
        </div>
      </section>
    );
  }

  if (errorMessage || !profileData) {
    return (
      <section aria-label="User profile">
        <div>
          <p>{errorMessage || "Profile not found."}</p>
        </div>
      </section>
    );
  }

  return (
    <ProfileView
      profile={profileData}
      mode="own"
      showEditButton={true}
      currentUsername={profileData.username}
      currentUserAvatar={profileData.avatarUrl || ""}
    />
  );
}






