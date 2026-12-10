import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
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

export function OtherProfilePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [profileData, setProfileData] = useState<UserProfileData | null>(null);
  const [viewerUsername, setViewerUsername] = useState<string>("");
  const [viewerAvatar, setViewerAvatar] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const activeTargetIdRef = useRef<string>("");

  const handleMessageClick = () => {
    const targetId = profileData?.id || id;
    if (!targetId) return;

    navigate(`/messages?userId=${encodeURIComponent(targetId)}`, {
      state: {
        recipientId: targetId,
        recipientHandle: profileData?.username || "",
        recipientAvatar: profileData?.avatarUrl || "",
      },
    });
  };

  useEffect(() => {
    activeTargetIdRef.current = profileData?.id || id || "";
  }, [profileData?.id, id]);

  useEffect(() => {
    let isCancelled = false;

    const loadOtherProfile = async () => {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        let resolvedMeUsername = "";
        let resolvedMeAvatar = "";
        let meId = "";

        try {
          const meResponse = await api.get("/users/");
          const meUser: BackendUser | undefined =
            meResponse.data?.user || meResponse.data;
          meId = String(meUser?._id || meUser?.id || "");
          resolvedMeUsername = meUser?.username || "";
          resolvedMeAvatar = resolveMediaSrc(meUser?.avatar);
        } catch {
          resolvedMeUsername = "";
          resolvedMeAvatar = "";
        }

        if (!isCancelled) {
          setViewerUsername(resolvedMeUsername);
          setViewerAvatar(resolvedMeAvatar);
        }

        if (!id) {
          throw new Error("User ID was not found");
        }

        const isOwn = Boolean(meId && id === meId);
        const userResponse = isOwn
          ? await api.get("/users/")
          : await api.get(`/users/${id}`);
        const targetUser: BackendUser | undefined =
          userResponse.data?.user || userResponse.data;

        const targetUserId = String(targetUser?._id || targetUser?.id || id);
        if (!targetUserId) {
          throw new Error("User ID was not found");
        }

        let followStatusData: {
          isFollowing?: boolean;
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

        const username = targetUser?.username || "user";
        const avatarUrl = resolveMediaSrc(targetUser?.avatar);
        const mappedPosts = rawPosts.map((item) =>
          mapBackendPost(item, username, avatarUrl),
        );

        const followersNum =
          typeof followStatusData.followersCount === "number"
            ? followStatusData.followersCount
            : typeof targetUser?.followersCount === "number"
              ? targetUser.followersCount
              : Array.isArray(targetUser?.followers)
                ? targetUser.followers.length
                : 0;

        const followingNum =
          typeof followStatusData.followingCount === "number"
            ? followStatusData.followingCount
            : typeof targetUser?.followingCount === "number"
              ? targetUser.followingCount
              : Array.isArray(targetUser?.following)
                ? targetUser.following.length
                : 0;

        const postsNum =
          typeof targetUser?.postsCount === "number"
            ? targetUser.postsCount
            : mappedPosts.length;

        const { websiteUrl, websiteLabel } = formatWebsiteData(
          targetUser?.website,
        );

        const builtProfile: UserProfileData = {
          id: targetUserId,
          username,
          fullName: targetUser?.fullName,
          avatarText: buildAvatarInitials(username, targetUser?.fullName),
          avatarUrl: avatarUrl || undefined,
          hasActiveStory: false,
          hasStory: false,
          isStorySeen: false,
          isOwnProfile: isOwn,
          isFollowing: isOwn
            ? false
            : typeof followStatusData.isFollowing === "boolean"
              ? followStatusData.isFollowing
              : Boolean(targetUser?.isFollowing),
          postsCount: postsNum,
          followersCount: followersNum,
          followingCount: followingNum,
          bio: targetUser?.bio || "",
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

    loadOtherProfile();

    return () => {
      isCancelled = true;
    };
  }, [id]);

  useEffect(() => {
    const handlePostCreated = async (event: Event) => {
      const customEvent = event as CustomEvent<{ post?: BackendPost }>;
      const createdPost = customEvent.detail?.post;
      const targetUserId = activeTargetIdRef.current;

      const postAuthorId =
        typeof createdPost?.author === "object" && createdPost.author !== null
          ? String(createdPost.author._id || createdPost.author.id || "")
          : typeof createdPost?.author === "string"
            ? createdPost.author
            : "";

      if (createdPost && targetUserId && postAuthorId === targetUserId) {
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
      const customEvent = event as CustomEvent<{
        targetUserId?: string;
        isFollowing?: boolean;
        followersCount?: number;
      }>;
      const detail = customEvent.detail;
      if (!detail?.targetUserId || typeof detail.isFollowing !== "boolean") {
        return;
      }

      const targetUserId: string = detail.targetUserId;
      const nextIsFollowing: boolean = detail.isFollowing;

      setProfileData((prev): UserProfileData | null => {
        if (!prev || prev.id !== targetUserId) return prev;

        const nextFollowersCount =
          typeof detail.followersCount === "number"
            ? Math.max(0, detail.followersCount)
            : prev.isFollowing === nextIsFollowing
              ? prev.followersCount
              : Math.max(
                  0,
                  prev.followersCount + (nextIsFollowing ? 1 : -1),
                );

        return {
          ...prev,
          isFollowing: nextIsFollowing,
          followersCount: nextFollowersCount,
        };
      });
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
      mode="other"
      showEditButton={false}
      currentUsername={viewerUsername}
      currentUserAvatar={viewerAvatar}
      onMessageClick={handleMessageClick}
    />
  );
}





