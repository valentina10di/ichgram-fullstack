import { Router } from 'express';
import {
  togglePostLike,
  toggleCommentLike,
  getPostLikes,
  removeLikeById,
} from '../controllers/likeController.js';
import authMiddleware from '../middlewares/authMiddleware.js';

const router = Router();

router.get('/post/:postId', getPostLikes);
router.post('/post/:postId', authMiddleware, togglePostLike);
router.post('/comment/:commentId', authMiddleware, toggleCommentLike);
router.delete('/:likeId', authMiddleware, removeLikeById);

export default router;



