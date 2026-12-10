
import { configureStore } from '@reduxjs/toolkit';
import authReducer from './slices/authSlice.js';
import postsReducer from './slices/postsSlice.js';
import exploreReducer from './slices/exploreSlice.js';


export const store = configureStore({
  reducer: {
    auth: authReducer,
    posts: postsReducer,
    explore: exploreReducer,
  },
});


export type RootState = ReturnType<typeof store.getState>;

export type AppDispatch = typeof store.dispatch;