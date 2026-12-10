import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { API_URL, AUTH_TOKEN_KEY } from '../utils/constants';
import { syncAuthToken } from './authTokenSync'; 

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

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

const api = axios.create({
  baseURL: API_URL,
  withCredentials: true, 
  headers: {
    'Content-Type': 'application/json',
  },
});

const refreshClient = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

let isRefreshing = false;
let failedQueue: Array<{
  resolve: (token: string) => void;
  reject: (err: unknown) => void;
}> = [];

const getStoredToken = (): string | null => {
  const raw = localStorage.getItem(AUTH_TOKEN_KEY);
  if (!raw || raw === 'undefined' || raw === 'null') {
    return null;
  }
  return raw;
};

const processQueue = (error: unknown, token: string | null = null): void => {
  for (const item of failedQueue) {
    if (error) {
      item.reject(error);
    } else if (token) {
      item.resolve(token);
    } else {
      item.reject(new Error('Token refresh failed'));
    }
  }
  failedQueue = [];
};

const clearSessionAndRedirect = (shouldRedirect = true): void => {
  localStorage.removeItem(AUTH_TOKEN_KEY);
  syncAuthToken(null);

  if (!shouldRedirect) return;

  const path = window.location.pathname;
  if (path !== '/login' && path !== '/register' && path !== '/signup') {
    window.location.replace('/login');
  }
};

api.interceptors.request.use(
  (config) => {
    const token = getStoredToken();

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    } else if (config.headers && 'Authorization' in config.headers) {
      delete config.headers.Authorization;
    }

    if (config.data instanceof FormData) {
      if (config.headers && typeof config.headers.delete === 'function') {
        config.headers.delete('Content-Type');
      } else if (config.headers) {
        delete config.headers['Content-Type'];
      }
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

api.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined;
    const status = error.response?.status;
    const requestUrl = originalRequest?.url ?? '';

    const isAuthEndpoint =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/signup') ||
      requestUrl.includes('/auth/refresh');

    if (status !== 401 || !originalRequest || isAuthEndpoint) {
      return Promise.reject(error);
    }

    if (originalRequest._retry) {
      clearSessionAndRedirect(true);
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        failedQueue.push({
          resolve: (newToken: string) => {
            originalRequest.headers.Authorization = `Bearer ${newToken}`;
            resolve(api(originalRequest));
          },
          reject,
        });
      });
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      const refreshResponse = await refreshClient.post<{
        token?: string;
        accessToken?: string;
        data?: { token?: string; accessToken?: string };
      }>('/auth/refresh');

      const newAccessToken =
        refreshResponse.data?.accessToken ||
        refreshResponse.data?.token ||
        refreshResponse.data?.data?.accessToken ||
        refreshResponse.data?.data?.token;

      if (!newAccessToken) {
        throw new Error('New access token is missing in refresh response');
      }

      localStorage.setItem(AUTH_TOKEN_KEY, newAccessToken);
      syncAuthToken(newAccessToken);
      processQueue(null, newAccessToken);

      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      return api(originalRequest);
    } catch (refreshError) {
      processQueue(refreshError, null);
      clearSessionAndRedirect(true);
      return Promise.reject(refreshError);
    } finally {
      isRefreshing = false;
    }
  }
);

export const getExploreFeed = async (params?: {
  limit?: number;
  excludeIds?: string[];
}): Promise<ExploreFeedResponse> => {
  const query: Record<string, string | number> = {
    limit: params?.limit ?? 12,
  };

  if (params?.excludeIds && params.excludeIds.length > 0) {
    query.excludeIds = params.excludeIds.join(',');
  }

  const response = await api.get<ExploreFeedResponse>('/explore', {
    params: query,
  });

  return response.data;
};

export const getExplorePostById = async (
  postId: string
): Promise<ExplorePostDetailResponse> => {
  const response = await api.get<ExplorePostDetailResponse>(
    `/explore/posts/${postId}`
  );

  return response.data;
};

export const toggleExploreFollow = async (
  targetUserId: string
): Promise<ToggleFollowResponse> => {
  const response = await api.post<ToggleFollowResponse>(
    `/explore/follow/${targetUserId}`
  );

  return response.data;
};

export const exploreApi = {
  getFeed: getExploreFeed,
  getPostById: getExplorePostById,
  toggleFollow: toggleExploreFollow,
};

export default api;





