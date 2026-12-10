import { createAsyncThunk } from "@reduxjs/toolkit";
import { AxiosError } from "axios";
import api from "../../services/axios";
import type { FeedPost, PostMediaType } from "../../components/post/PostCard";

interface PopulatedAuthor {
  _id?: string;
  id?: string;
  username?: string;
  fullName?: string;
  avatar?: string;
  isFollowing?: boolean;
}

interface BackendPost {
  _id?: string;
  id?: string;
  authorId?: string;
  userId?: string;
  author?: PopulatedAuthor | string | null;
  username?: string;
  avatar?: string;
  avatarUrl?: string;
  image?: string;
  imageUrl?: string;
  mediaUrl?: string;
  mediaType?: PostMediaType;
  caption?: string;
  title?: string;
  likesCount?: number;
  isLiked?: boolean;
  isFollowing?: boolean;
  commentsCount?: number;
  createdAt?: string;
  timeAgo?: string;
}

type PostsApiResponse =
  | BackendPost[]
  | { posts?: BackendPost[]; data?: BackendPost[] };

interface ApiErrorResponse {
  message?: string;
}

function extractAuthorId(rawPost: BackendPost): string | undefined {
  if (rawPost.authorId) return String(rawPost.authorId);
  if (rawPost.userId) return String(rawPost.userId);
  if (typeof rawPost.author === "string") return rawPost.author;
  if (rawPost.author && typeof rawPost.author === "object") {
    const rawId = rawPost.author._id ?? rawPost.author.id;
    return rawId ? String(rawId) : undefined;
  }
  return undefined;
}

function extractFollowingStatus(
  rawPost: BackendPost,
  populatedAuthor: PopulatedAuthor | undefined,
  authorId: string | undefined,
  followedUserIds?: Set<string>,
): boolean {
  if (typeof rawPost.isFollowing === "boolean") {
    return rawPost.isFollowing;
  }
  if (typeof populatedAuthor?.isFollowing === "boolean") {
    return populatedAuthor.isFollowing;
  }
  if (authorId && followedUserIds?.has(authorId)) {
    return true;
  }
  return false;
}

export function mapBackendPostToFeedPost(
  rawPost: BackendPost,
  index = 0,
  followedUserIds?: Set<string>,
): FeedPost {
  const populatedAuthor: PopulatedAuthor | undefined =
    typeof rawPost.author === "object" && rawPost.author !== null
      ? rawPost.author
      : undefined;

  const authorId = extractAuthorId(rawPost);

  const resolvedUsername =
    populatedAuthor?.username?.trim() ||
    populatedAuthor?.fullName?.trim() ||
    rawPost.username?.trim() ||
    "Deleted user";

  const resolvedAvatarUrl =
    populatedAuthor?.avatar?.trim() ||
    rawPost.avatar?.trim() ||
    rawPost.avatarUrl?.trim() ||
    "";

  const resolvedMediaValue =
    rawPost.image?.trim() ||
    rawPost.imageUrl?.trim() ||
    rawPost.mediaUrl?.trim() ||
    "";

  const resolvedMediaType: PostMediaType =
    rawPost.mediaType === "video" ||
    /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(resolvedMediaValue)
      ? "video"
      : "image";

  return {
    id: rawPost.id ?? rawPost._id ?? String(index),
    authorId,
    username: resolvedUsername,
    avatarUrl: resolvedAvatarUrl,
    mediaType: resolvedMediaType,
    mediaUrl: resolvedMediaType === "video" ? resolvedMediaValue : undefined,
    imageUrl: resolvedMediaType === "image" ? resolvedMediaValue : undefined,
    imageAlt: rawPost.caption || rawPost.title || `Post by ${resolvedUsername}`,
    caption: rawPost.caption ?? "",
    timeAgo: rawPost.timeAgo ?? "",
    isFollowing: extractFollowingStatus(
      rawPost,
      populatedAuthor,
      authorId,
      followedUserIds,
    ),
    likesCount: typeof rawPost.likesCount === "number" ? rawPost.likesCount : 0,
    isLiked: Boolean(rawPost.isLiked),
    commentsCount:
      typeof rawPost.commentsCount === "number" ? rawPost.commentsCount : 0,
  };
}

export const fetchFeedPosts = createAsyncThunk<
  FeedPost[],
  void,
  { rejectValue: string }
>("posts/fetchFeedPosts", async (_, { rejectWithValue }) => {
  try {
    const response = await api.get<PostsApiResponse>("/posts", {
      params: { feed: "following", limit: 50 },
    });
    const data = response.data;

    const rawPosts: BackendPost[] = Array.isArray(data)
      ? data
      : Array.isArray(data?.posts)
        ? data.posts
        : Array.isArray(data?.data)
          ? data.data
          : [];

    return rawPosts.map((post, index) => mapBackendPostToFeedPost(post, index));
  } catch (err) {
    const error = err as AxiosError<ApiErrorResponse>;
    return rejectWithValue(
      error.response?.data?.message || "Ошибка при загрузке постов",
    );
  }
});
