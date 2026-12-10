import { createAsyncThunk } from '@reduxjs/toolkit';
import { AxiosError } from 'axios';
import api from '../../services/axios';

export interface ExploreAuthor {
  _id: string;
  username: string;
  fullName?: string;
  avatar?: string;
}

export interface ExplorePost {
  _id: string;
  postId?: string;
  image: string;
  mediaType?: 'image' | 'video';
  title?: string;
  caption?: string;
  isFollowing?: boolean;
  author: ExploreAuthor;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExploreFeedResponse {
  success: boolean;
  posts: ExplorePost[];
  totalRemaining: number;
  hasMore: boolean;
}

export interface ExplorePostDetailResponse {
  success: boolean;
  post: ExplorePost;
  isFollowing: boolean;
}

export interface ToggleFollowResponse {
  success: boolean;
  isFollowing: boolean;
  targetUserId: string;
}

interface ApiErrorResponse {
  message?: string;
}

export interface FetchExploreFeedParams {
  limit?: number;
  excludeIds?: string[];
  mode?: 'reset' | 'append';
}

export interface FetchExploreFeedResult extends ExploreFeedResponse {
  mode: 'reset' | 'append';
}

export const fetchExploreFeed = createAsyncThunk<
  FetchExploreFeedResult,
  FetchExploreFeedParams | undefined,
  { rejectValue: string }
>('explore/fetchFeed', async (params, { rejectWithValue }) => {
  try {
    const mode = params?.mode ?? 'reset';
    const query: Record<string, string | number> = {
      limit: params?.limit ?? 12,
    };

    if (mode === 'append' && params?.excludeIds && params.excludeIds.length > 0) {
      query.excludeIds = params.excludeIds.join(',');
    }

    const response = await api.get<ExploreFeedResponse>('/explore', {
      params: query,
    });

    return {
      ...response.data,
      mode,
    };
  } catch (err) {
    const error = err as AxiosError<ApiErrorResponse>;
    return rejectWithValue(
      error.response?.data?.message || 'Ошибка при загрузке ленты Explore'
    );
  }
});

export const fetchExplorePostById = createAsyncThunk<
  ExplorePostDetailResponse,
  string,
  { rejectValue: string }
>('explore/fetchPostById', async (postId, { rejectWithValue }) => {
  try {
    const response = await api.get<ExplorePostDetailResponse>(
      `/explore/posts/${postId}`
    );
    return response.data;
  } catch (err) {
    const error = err as AxiosError<ApiErrorResponse>;
    return rejectWithValue(
      error.response?.data?.message || 'Ошибка при загрузке поста'
    );
  }
});

export const toggleExploreFollow = createAsyncThunk<
  ToggleFollowResponse,
  string,
  { rejectValue: string }
>('explore/toggleFollow', async (targetUserId, { rejectWithValue }) => {
  try {
    const response = await api.post<ToggleFollowResponse>(
      `/explore/follow/${targetUserId}`
    );
    return response.data;
  } catch (err) {
    const error = err as AxiosError<ApiErrorResponse>;
    return rejectWithValue(
      error.response?.data?.message || 'Ошибка при обновлении подписки'
    );
  }
});