import type { User } from './user.types.js';

export interface Comment {
  _id: string;
  postId: string;
  author: User | string;
  text: string;
  likesCount?: number;
  isLiked?: boolean;
  createdAt: string;
}

export interface Post {
  _id: string;
  author: User | string;
  image: string;
  title?: string;
  caption?: string;
  likesCount?: number;
  commentsCount?: number;
  isLiked?: boolean;
  comments?: Comment[];
  createdAt: string;
  updatedAt?: string;
}