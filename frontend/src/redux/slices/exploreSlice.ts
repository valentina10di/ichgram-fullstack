import { createSlice } from '@reduxjs/toolkit';
import type { ExplorePost } from '../thunks/exploreThunks';
import {
  fetchExploreFeed,
  fetchExplorePostById,
  toggleExploreFollow,
} from '../thunks/exploreThunks';


interface ExploreState {
  posts: ExplorePost[];
  shownIds: string[];
  hasMore: boolean;
  totalRemaining: number;
  selectedPost: ExplorePost | null;
  selectedIsFollowing: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  isFollowLoading: boolean;
  error: string | null;
}

const initialState: ExploreState = {
  posts: [],
  shownIds: [],
  hasMore: false,
  totalRemaining: 0,
  selectedPost: null,
  selectedIsFollowing: false,
  isLoading: false,
  isLoadingMore: false,
  isFollowLoading: false,
  error: null,
};

const exploreSlice = createSlice({
  name: 'explore',
  initialState,
  reducers: {
    clearSelectedPost: (state) => {
      state.selectedPost = null;
      state.selectedIsFollowing = false;
    },
    clearExploreError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchExploreFeed.pending, (state, action) => {
        const mode = action.meta.arg?.mode ?? 'reset';
        state.error = null;
        if (mode === 'append') {
          state.isLoadingMore = true;
        } else {
          state.isLoading = true;
        }
      })
      .addCase(fetchExploreFeed.fulfilled, (state, action) => {
        state.isLoading = false;
        state.isLoadingMore = false;

        const incomingPosts = action.payload.posts ?? [];
        const incomingIds = incomingPosts.map((item) => item._id);

        if (action.payload.mode === 'append') {
          const existingIds = new Set(state.posts.map((item) => item._id));
          const uniqueNewPosts = incomingPosts.filter(
            (item) => !existingIds.has(item._id)
          );
          state.posts = [...state.posts, ...uniqueNewPosts];
          state.shownIds = Array.from(new Set([...state.shownIds, ...incomingIds]));
        } else {
          state.posts = incomingPosts;
          state.shownIds = incomingIds;
        }

        state.totalRemaining = action.payload.totalRemaining ?? 0;
        state.hasMore = Boolean(action.payload.hasMore);
      })
      .addCase(fetchExploreFeed.rejected, (state, action) => {
        state.isLoading = false;
        state.isLoadingMore = false;
        state.error = action.payload ?? 'Ошибка при загрузке ленты Explore';
      })

      .addCase(fetchExplorePostById.pending, (state) => {
        state.error = null;
      })
      .addCase(fetchExplorePostById.fulfilled, (state, action) => {
        state.selectedPost = action.payload.post;
        state.selectedIsFollowing = Boolean(action.payload.isFollowing);
      })
      .addCase(fetchExplorePostById.rejected, (state, action) => {
        state.error = action.payload ?? 'Ошибка при загрузке поста';
      })

      .addCase(toggleExploreFollow.pending, (state) => {
        state.isFollowLoading = true;
        state.error = null;
      })
      .addCase(toggleExploreFollow.fulfilled, (state, action) => {
        state.isFollowLoading = false;
        const { isFollowing, targetUserId } = action.payload;

        if (state.selectedPost?.author?._id === targetUserId) {
          state.selectedIsFollowing = isFollowing;
        }

        state.posts = state.posts.map((post) =>
          post.author?._id === targetUserId
            ? { ...post, isFollowing }
            : post
        );
      })
      .addCase(toggleExploreFollow.rejected, (state, action) => {
        state.isFollowLoading = false;
        state.error = action.payload ?? 'Ошибка при обновлении подписки';
      });
  },
});

export const { clearSelectedPost, clearExploreError } = exploreSlice.actions;
export default exploreSlice.reducer;