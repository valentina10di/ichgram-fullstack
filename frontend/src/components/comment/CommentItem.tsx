import type { TouchEvent } from "react";
import { LikeButton } from "../like/LikeButton";

export interface CommentItemData {
  id: string;
  username: string;
  avatarUrl: string;
  text: string;
  timeAgo: string;
  likesCount: number;
  isLiked?: boolean;
}

export interface CommentItemClasses {
  row?: string;
  ownRow?: string;
  avatar?: string;
  miniAvatar?: string;
  body?: string;
  text?: string;
  author?: string;
  metaRow?: string;
  rightActions?: string;
  deleteBtn?: string;
  likeBtn?: string;
  likeBtnActive?: string;
  heartIcon?: string;
}

export interface CommentItemProps {
  comment: CommentItemData;
  isOwnComment: boolean;
  isMobile: boolean;
  swipeOffsetX?: number;
  classes?: CommentItemClasses;
  getInitials: (username?: string, fullName?: string) => string;
  onDelete: (commentId: string) => void;
  onLikeChange: (commentId: string, nextLiked: boolean, nextCount: number) => void;
  onTouchStart?: (
    e: TouchEvent<HTMLDivElement>,
    commentId: string,
    canSwipe: boolean,
  ) => void;
  onTouchMove?: (e: TouchEvent<HTMLDivElement>) => void;
  onTouchEnd?: (commentId: string) => void;
}

export function CommentItem({
  comment,
  isOwnComment,
  isMobile,
  swipeOffsetX = 0,
  classes = {},
  getInitials,
  onDelete,
  onLikeChange,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
}: CommentItemProps) {
  const isLikedByMe = Boolean(comment.isLiked);
  const likesCount = Number(comment.likesCount ?? 0);
  const hasAnyLike = isLikedByMe || likesCount > 0;

  const rowClassName = [
    classes.row,
    isOwnComment && classes.ownRow ? classes.ownRow : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={rowClassName || undefined}
      style={
        swipeOffsetX > 0
          ? { transform: `translateX(${swipeOffsetX}px)` }
          : undefined
      }
      onTouchStart={(e) => onTouchStart?.(e, comment.id, isOwnComment)}
      onTouchMove={onTouchMove}
      onTouchEnd={() => onTouchEnd?.(comment.id)}
      onTouchCancel={() => onTouchEnd?.(comment.id)}
    >
      {comment.avatarUrl ? (
        <img
          src={comment.avatarUrl}
          alt={`${comment.username} avatar`}
          className={classes.avatar}
        />
      ) : (
        <div className={classes.miniAvatar}>
          {getInitials(comment.username)}
        </div>
      )}

      <div className={classes.body}>
        <p className={classes.text}>
          <strong className={classes.author}>{comment.username}</strong>{" "}
          {comment.text}
        </p>
        <div className={classes.metaRow}>
          <span>{comment.timeAgo}</span>
          <span>Likes: {likesCount}</span>
        </div>
      </div>

      <div className={classes.rightActions}>
        {isOwnComment && !isMobile && (
          <button
            type="button"
            onClick={() => onDelete(comment.id)}
            className={classes.deleteBtn}
            aria-label="Delete comment"
            title="Delete comment"
          >
            ✕
          </button>
        )}

        <LikeButton
          targetId={comment.id}
          targetType="comment"
          initialLiked={isLikedByMe}
          initialCount={likesCount}
          showCount={false}
          className={classes.likeBtn}
          activeClassName={hasAnyLike ? classes.likeBtnActive : undefined}
          onLikeChange={(nextLiked, nextCount) =>
            onLikeChange(comment.id, nextLiked, nextCount)
          }
        >
          {() => (
            <svg
              viewBox="0 0 24 24"
              className={classes.heartIcon}
              aria-hidden="true"
            >
              <path
                d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                fill={hasAnyLike ? "#ed4956" : "none"}
                stroke={hasAnyLike ? "#ed4956" : "#737373"}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </LikeButton>
      </div>
    </div>
  );
}