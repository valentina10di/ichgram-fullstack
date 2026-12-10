import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type SyntheticEvent,
  type TouchEvent,
} from "react";
import api from "../services/axios";
import { socket } from "../services/socket";
import type { CommentItemData } from "../components/comment/CommentItem";

interface UsePostCommentsOptions {
  postId?: string;
  initialComments: CommentItemData[];
  currentUserId?: string;
  currentUsername: string;
  currentAvatarUrl?: string;
  isMobile: boolean;
  mapCreatedComment?: (
    raw: unknown,
    fallbackUsername: string,
    fallbackAvatar: string,
  ) => CommentItemData;
  onCommentsSync?: (postId: string, nextComments: CommentItemData[]) => void;
  onPostLikeSync?: (
    postId: string,
    nextLikesCount: number,
    nextIsLiked?: boolean,
  ) => void;
  onError?: (message: string) => void;
  onCommentAdded?: () => void;
  onCommentCreated?: (postId: string, createdComment: CommentItemData) => void;
}

export function usePostComments({
  postId,
  initialComments,
  currentUserId,
  currentUsername,
  currentAvatarUrl = "",
  isMobile,
  mapCreatedComment,
  onCommentsSync,
  onPostLikeSync,
  onError,
  onCommentAdded,
  onCommentCreated,
}: UsePostCommentsOptions) {
  const [comments, setComments] = useState<CommentItemData[]>(initialComments);
  const [commentInput, setCommentInput] = useState("");
  const [swipingId, setSwipingId] = useState<string | null>(null);
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  const onCommentsSyncRef = useRef(onCommentsSync);
  const onPostLikeSyncRef = useRef(onPostLikeSync);
  const mapCreatedCommentRef = useRef(mapCreatedComment);
  const onErrorRef = useRef(onError);
  const onCommentAddedRef = useRef(onCommentAdded);
  const onCommentCreatedRef = useRef(onCommentCreated);

  useEffect(() => {
    onCommentsSyncRef.current = onCommentsSync;
    onPostLikeSyncRef.current = onPostLikeSync;
    mapCreatedCommentRef.current = mapCreatedComment;
    onErrorRef.current = onError;
    onCommentAddedRef.current = onCommentAdded;
    onCommentCreatedRef.current = onCommentCreated;
  }, [
    onCommentsSync,
    onPostLikeSync,
    mapCreatedComment,
    onError,
    onCommentAdded,
    onCommentCreated,
  ]);

  useEffect(() => {
    setComments(initialComments);
  }, [postId, initialComments]);

  const updateComments = useCallback(
    (updater: (prev: CommentItemData[]) => CommentItemData[]) => {
      setComments((prev) => updater(prev));
    },
    [],
  );

  useEffect(() => {
    if (!postId) return;

    socket.emit("join_post", postId);

    const handleCommentCreated = (payload: {
      postId?: string;
      comment?: unknown;
    }) => {
      if (String(payload?.postId || "") !== postId || !payload?.comment) {
        return;
      }

      const rawObj = payload.comment as Record<string, unknown>;
      const incomingId = String(rawObj._id || rawObj.id || "");
      if (!incomingId) return;

      const mapper = mapCreatedCommentRef.current;
      const mapped: CommentItemData = mapper
        ? mapper(rawObj, "user", "")
        : {
            id: incomingId,
            username:
              typeof rawObj.author === "object" &&
              rawObj.author !== null &&
              "username" in rawObj.author
                ? String(
                    (rawObj.author as { username?: unknown }).username || "user",
                  )
                : "user",
            avatarUrl:
              typeof rawObj.author === "object" &&
              rawObj.author !== null &&
              "avatar" in rawObj.author
                ? String((rawObj.author as { avatar?: unknown }).avatar || "")
                : "",
            text: String(rawObj.text || ""),
            timeAgo: "Just now",
            likesCount: Number(rawObj.likesCount ?? 0),
            isLiked: false,
          };

      updateComments((prev) => {
        if (prev.some((item) => item.id === mapped.id)) {
          return prev;
        }
        return [...prev, mapped];
      });
    };

    const handleCommentDeleted = (payload: {
      postId?: string;
      commentId?: string;
    }) => {
      if (String(payload?.postId || "") !== postId || !payload?.commentId) {
        return;
      }

      const targetCommentId = String(payload.commentId);
      updateComments((prev) =>
        prev.filter((item) => item.id !== targetCommentId),
      );
    };

    const handleCommentLiked = (payload: {
      postId?: string;
      commentId?: string;
      likesCount?: number;
      actorId?: string;
      liked?: boolean;
    }) => {
      if (String(payload?.postId || "") !== postId || !payload?.commentId) {
        return;
      }

      const targetCommentId = String(payload.commentId);
      const isSelf =
        Boolean(currentUserId) &&
        Boolean(payload?.actorId) &&
        String(payload.actorId) === String(currentUserId);

      updateComments((prev) =>
        prev.map((item) => {
          if (item.id !== targetCommentId) return item;
          return {
            ...item,
            likesCount:
              typeof payload.likesCount === "number"
                ? payload.likesCount
                : item.likesCount,
            isLiked:
              isSelf && typeof payload.liked === "boolean"
                ? payload.liked
                : item.isLiked,
          };
        }),
      );
    };

    const handlePostLiked = (payload: {
      postId?: string;
      likesCount?: number;
      actorId?: string;
      liked?: boolean;
    }) => {
      if (String(payload?.postId || "") !== postId) {
        return;
      }

      const isSelf =
        Boolean(currentUserId) &&
        Boolean(payload?.actorId) &&
        String(payload.actorId) === String(currentUserId);

      if (typeof payload.likesCount === "number") {
        onPostLikeSyncRef.current?.(
          postId,
          payload.likesCount,
          isSelf && typeof payload.liked === "boolean" ? payload.liked : undefined,
        );
      }
    };

    socket.on("comment_created", handleCommentCreated);
    socket.on("comment_deleted", handleCommentDeleted);
    socket.on("comment_liked", handleCommentLiked);
    socket.on("post_liked", handlePostLiked);

    return () => {
      socket.emit("leave_post", postId);
      socket.off("comment_created", handleCommentCreated);
      socket.off("comment_deleted", handleCommentDeleted);
      socket.off("comment_liked", handleCommentLiked);
      socket.off("post_liked", handlePostLiked);
    };
  }, [postId, currentUserId, updateComments]);

  const handleAddComment = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = commentInput.trim();
    if (!trimmed || !postId) return;

    const targetPostId = postId;
    const tempId = `comment-${Date.now()}`;
    const authorName = currentUsername || "user";

    const optimisticComment: CommentItemData = {
      id: tempId,
      username: authorName,
      avatarUrl: currentAvatarUrl,
      text: trimmed,
      timeAgo: "Just now",
      likesCount: 0,
      isLiked: false,
    };

    updateComments((prev) => [...prev, optimisticComment]);
    setCommentInput("");
    onCommentAddedRef.current?.();

    try {
      const response = await api.post(`/comments/post/${targetPostId}`, {
        text: trimmed,
      });
      const rawCreated =
        response.data?.comment ?? response.data?.data ?? response.data;

      const mapper = mapCreatedCommentRef.current;
      if (rawCreated && mapper) {
        const saved = mapper(rawCreated, authorName, currentAvatarUrl);
        updateComments((prev) =>
          prev.map((item) => (item.id === tempId ? saved : item)),
        );
        onCommentCreatedRef.current?.(targetPostId, saved);
      }
    } catch (error) {
      console.error("Failed to create comment:", error);
      updateComments((prev) => prev.filter((item) => item.id !== tempId));
      setCommentInput(trimmed);
      onErrorRef.current?.("Could not add comment");
    }
  };

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      if (!commentId) return;

      const previousComments = comments;
      const targetComment = previousComments.find((item) => item.id === commentId);

      updateComments((prev) => prev.filter((item) => item.id !== commentId));

      try {
        const endpoint = postId
          ? `/comments/post/${postId}/${commentId}`
          : `/comments/${commentId}`;
        await api.delete(endpoint);
      } catch (error) {
        console.error("Failed to delete comment:", error);
        if (targetComment) {
          updateComments((prev) =>
            prev.some((item) => item.id === commentId)
              ? prev
              : [...prev, targetComment],
          );
        }
        onErrorRef.current?.("Could not delete comment");
      }
    },
    [comments, postId, updateComments],
  );

  const handleCommentLikeChange = useCallback(
    (commentId: string, nextLiked: boolean, nextCount: number) => {
      updateComments((prev) =>
        prev.map((item) =>
          item.id === commentId
            ? { ...item, isLiked: nextLiked, likesCount: nextCount }
            : item,
        ),
      );
    },
    [updateComments],
  );

  const handleTouchStart = (
    e: TouchEvent<HTMLDivElement>,
    commentId: string,
    canSwipe: boolean,
  ) => {
    if (!canSwipe || !isMobile) return;
    setSwipingId(commentId);
    setTouchStartX(e.touches[0]?.clientX ?? null);
    setSwipeOffsetX(0);
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (!swipingId || touchStartX === null) return;
    const currentX = e.touches[0]?.clientX ?? touchStartX;
    const diff = Math.max(0, currentX - touchStartX);
    setSwipeOffsetX(Math.min(diff, 80));
  };

  const handleTouchEnd = (commentId: string) => {
    if (swipingId === commentId && swipeOffsetX >= 60) {
      handleDeleteComment(commentId);
    }
    setSwipingId(null);
    setTouchStartX(null);
    setSwipeOffsetX(0);
  };

  return {
    comments,
    setComments,
    commentInput,
    setCommentInput,
    swipingId,
    swipeOffsetX,
    handleAddComment,
    handleDeleteComment,
    handleCommentLikeChange,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
  };
}





