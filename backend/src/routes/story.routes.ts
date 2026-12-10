import { Router } from 'express';
import {
  createStory,
  getStoriesFeed,
  getUserStories,
  updateStoryCaption,
  markStoryAsViewed,
  toggleStoryLike,
  reactToStory,
  commentOnStory,
  deleteStory,
} from '../controllers/storyController.js';
import authMiddleware from '../middlewares/authMiddleware.js';
import { uploadStoryImage } from '../middlewares/uploadMiddleware.js';

const router = Router();

router.get('/feed', authMiddleware, getStoriesFeed);

router.get('/user/:userId', getUserStories);

router.post('/', authMiddleware, uploadStoryImage, createStory);

router.patch('/:storyId', authMiddleware, updateStoryCaption);

router.patch('/:storyId/view', authMiddleware, markStoryAsViewed);

router.patch('/:storyId/like', authMiddleware, toggleStoryLike);

router.post('/:storyId/react', authMiddleware, reactToStory);

router.post('/:storyId/comment', authMiddleware, commentOnStory);

router.delete('/:storyId', authMiddleware, deleteStory);

export default router;