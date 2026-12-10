import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import api from "../../services/axios";

export interface FollowChangedDetail {
  targetUserId: string;
  isFollowing: boolean;
  followersCount?: number;
}

export interface FollowButtonRenderProps {
  isFollowing: boolean;
  isLoading: boolean;
  label: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}

export interface FollowButtonProps {
  targetUserId: string;
  initialIsFollowing?: boolean;
  className?: string;
  activeClassName?: string;
  followText?: string;
  followingText?: string;
  stopPropagation?: boolean;
  onFollowChange?: (isFollowing: boolean, followersCount?: number) => void;
  children?: (props: FollowButtonRenderProps) => ReactNode;
}

export function FollowButton({
  targetUserId,
  initialIsFollowing = false,
  className = "",
  activeClassName = "",
  followText = "Follow",
  followingText = "Following",
  stopPropagation = false,
  onFollowChange,
  children,
}: FollowButtonProps) {
  const [isFollowing, setIsFollowing] = useState<boolean>(
    Boolean(initialIsFollowing),
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    setIsFollowing(Boolean(initialIsFollowing));
  }, [initialIsFollowing, targetUserId]);

  useEffect(() => {
    if (!targetUserId) return;

    const handleExternalFollowChange = (event: Event) => {
      const customEvent = event as CustomEvent<FollowChangedDetail>;
      const detail = customEvent.detail;
      if (!detail || detail.targetUserId !== targetUserId) return;

      if (typeof detail.isFollowing === "boolean") {
        setIsFollowing(detail.isFollowing);
      }
    };

    window.addEventListener("follow:changed", handleExternalFollowChange);
    return () => {
      window.removeEventListener("follow:changed", handleExternalFollowChange);
    };
  }, [targetUserId]);

  const handleClick = async (event: MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) {
      event.stopPropagation();
    }

    if (!targetUserId || isLoading) return;

    const previousFollowing = isFollowing;
    const nextFollowing = !previousFollowing;

    setIsFollowing(nextFollowing);
    setIsLoading(true);

    try {
      const response = nextFollowing
        ? await api.post(`/follows/${targetUserId}`)
        : await api.delete(`/follows/${targetUserId}`);

      const confirmedFollowing =
        typeof response.data?.isFollowing === "boolean"
          ? response.data.isFollowing
          : nextFollowing;

      const updatedFollowersCount =
        typeof response.data?.followersCount === "number"
          ? response.data.followersCount
          : undefined;

      setIsFollowing(confirmedFollowing);
      onFollowChange?.(confirmedFollowing, updatedFollowersCount);

      window.dispatchEvent(
        new CustomEvent<FollowChangedDetail>("follow:changed", {
          detail: {
            targetUserId,
            isFollowing: confirmedFollowing,
            followersCount: updatedFollowersCount,
          },
        }),
      );
    } catch (error) {
      setIsFollowing(previousFollowing);
      console.error("Failed to toggle follow:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const label = isFollowing ? followingText : followText;

  if (children) {
    return (
      <>
        {children({
          isFollowing,
          isLoading,
          label,
          onClick: handleClick,
        })}
      </>
    );
  }

  const combinedClassName = [
    className,
    isFollowing ? activeClassName : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isLoading}
      aria-pressed={isFollowing}
      className={combinedClassName || undefined}
    >
      {label}
    </button>
  );
}

export default FollowButton;