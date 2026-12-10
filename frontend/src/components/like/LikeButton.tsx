import { type ReactNode, useEffect, useState } from "react";
import api from "../../services/axios";

export type LikeTargetType = "post" | "comment";

export interface LikeButtonProps {
  targetId: string;
  targetType: LikeTargetType;
  initialLiked?: boolean;
  initialCount?: number;
  showCount?: boolean;
  className?: string;
  activeClassName?: string;
  disabled?: boolean;
  onLikeChange?: (nextLiked: boolean, nextCount: number) => void;
  children?: (state: { isLiked: boolean; likesCount: number }) => ReactNode;
}

export function LikeButton({
  targetId,
  targetType,
  initialLiked = false,
  initialCount = 0,
  showCount = true,
  className = "",
  activeClassName = "",
  disabled = false,
  onLikeChange,
  children,
}: LikeButtonProps) {
  const [isLiked, setIsLiked] = useState<boolean>(initialLiked);
  const [likesCount, setLikesCount] = useState<number>(initialCount);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    setIsLiked(initialLiked);
  }, [initialLiked, targetId]);

  useEffect(() => {
    setLikesCount(Math.max(0, initialCount));
  }, [initialCount, targetId]);

  const handleToggleLike = async () => {
    if (!targetId || disabled || isSubmitting) return;

    setIsSubmitting(true);

    const previousLiked = isLiked;
    const previousCount = likesCount;

    const optimisticLiked = !previousLiked;
    const optimisticCount = Math.max(
      0,
      previousCount + (optimisticLiked ? 1 : -1),
    );

    setIsLiked(optimisticLiked);
    setLikesCount(optimisticCount);
    onLikeChange?.(optimisticLiked, optimisticCount);

    const endpoint =
      targetType === "post"
        ? `/likes/post/${targetId}`
        : `/likes/comment/${targetId}`;

    try {
      const response = await api.post(endpoint);
      const data = response.data as {
        liked?: boolean;
        isLiked?: boolean;
        isLikedByMe?: boolean;
        likesCount?: number;
      };

      const serverLiked =
        typeof data.liked === "boolean"
          ? data.liked
          : typeof data.isLiked === "boolean"
            ? data.isLiked
            : typeof data.isLikedByMe === "boolean"
              ? data.isLikedByMe
              : optimisticLiked;

      const serverCount =
        typeof data.likesCount === "number"
          ? Math.max(0, data.likesCount)
          : optimisticCount;

      setIsLiked(serverLiked);
      setLikesCount(serverCount);
      onLikeChange?.(serverLiked, serverCount);
    } catch (error) {
      console.error(`Failed to toggle ${targetType} like:`, error);
      setIsLiked(previousLiked);
      setLikesCount(previousCount);
      onLikeChange?.(previousLiked, previousCount);
    } finally {
      setIsSubmitting(false);
    }
  };

  const combinedClassName = [
    className,
    isLiked && activeClassName ? activeClassName : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      onClick={handleToggleLike}
      disabled={disabled || isSubmitting}
      aria-pressed={isLiked}
      className={combinedClassName || undefined}
    >
      {children ? (
        children({ isLiked, likesCount })
      ) : (
        <>
          <span>{isLiked ? "♥" : "♡"}</span>
          {showCount && <span>{likesCount}</span>}
        </>
      )}
    </button>
  );
}