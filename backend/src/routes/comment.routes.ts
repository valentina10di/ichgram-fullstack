import { Router } from 'express';
import {
  createComment,
  getPostComments,
  toggleCommentLike,
  deleteComment,
} from '../controllers/commentController.js';
import authMiddleware from '../middlewares/authMiddleware.js';

const router = Router();

router.get('/post/:postId', getPostComments);
router.post('/post/:postId', authMiddleware, createComment);
router.post('/post/:postId/:commentId/like', authMiddleware, toggleCommentLike);
router.delete('/post/:postId/:commentId', authMiddleware, deleteComment);
router.delete('/:commentId', authMiddleware, deleteComment);

export default router;








