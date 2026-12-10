import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { fetchFeedPosts, mapBackendPostToFeedPost } from '../thunks/postsThunks';
import type { FeedPost, PostMediaType } from '../../components/post/PostCard';


interface CreatedPostPayload {
  _id?: string;
  id?: string;
  author?: {
    _id?: string;
    username?: string;
    fullName?: string;
    avatar?: string;
  } | string | null;
  username?: string;
  avatar?: string;
  avatarUrl?: string;
  image?: string;
  imageUrl?: string;
  mediaUrl?: string;
  mediaType?: PostMediaType;
  caption?: string;
  title?: string;
  likesCount?: number;
  isLiked?: boolean;
  commentsCount?: number;
  createdAt?: string;
  timeAgo?: string;
}

interface PostsState {
  items: FeedPost[];
  isLoading: boolean;
  error: string | null;
}

const initialState: PostsState = {
  items: [],
  isLoading: false,
  error: null,
};

const postsSlice = createSlice({
  name: 'posts',
  initialState,
  reducers: {
    clearPostsError(state) {
      state.error = null;
    },
  
    prependCreatedPost(state, action: PayloadAction<CreatedPostPayload | undefined>) {
      if (!action.payload) return;
      const mapped = mapBackendPostToFeedPost(action.payload, 0);
      const exists = state.items.some((item) => item.id === mapped.id);
      if (!exists) {
        state.items.unshift(mapped);
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchFeedPosts.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchFeedPosts.fulfilled, (state, action) => {
        state.isLoading = false;
        state.items = action.payload;
      })
      .addCase(fetchFeedPosts.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload || 'Ошибка при загрузке постов';
      });
  },
});

export const { clearPostsError, prependCreatedPost } = postsSlice.actions;
export default postsSlice.reducer;



