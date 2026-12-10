export interface User {
  _id: string;
  username: string;
  email: string;
  fullName: string;
  bio?: string;
  website?: string;
  avatar?: string;
  followersCount?: number;
  followingCount?: number;
  postsCount?: number;
  isFollowing?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface LoginPayload {
  usernameOrEmail: string;
  password: string;
}

export interface RegisterPayload {
  username: string;
  email: string;
  fullName: string;
  password: string;
}

export interface AuthResponse {
  success?: boolean;
  token: string;
  user: User;
  message?: string;
}