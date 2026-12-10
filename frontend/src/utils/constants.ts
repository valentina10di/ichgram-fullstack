export const BASE_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';
export const API_URL = import.meta.env.VITE_API_URL || `${BASE_URL}/api`;
export const AUTH_TOKEN_KEY = 'ichgram_token';


export const API_ROUTES = {
  AUTH: '/auth',
  USERS: '/users',
  POSTS: '/posts',
  LIKES: '/likes',
  COMMENTS: '/comments',
  SEARCH: '/search',
  MESSAGES: '/messages',
  ROOMS: '/rooms',
  FOLLOW: '/follow',
  NOTIFICATION: '/notification',
  STORIES: '/stories',
} as const;

export const CREATE_POST_CONFIG = {
  maxCaptionLength: 2200,
  modal: {
    baseWidthDesktop: 913,
    baseHeightDesktop: 521,
    headerHeight: 43,
  },
  typography: {
    titleSize: '16px',
    titleLineHeight: '24px',
    actionSize: '14px',
    actionLineHeight: '18px',
    counterSize: '12px',
    counterLineHeight: '16px',
  },
} as const;