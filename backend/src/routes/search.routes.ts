import { Router } from 'express';
import {
  searchUsers,
  getExplorePosts,
} from '../controllers/searchController.js';
import authMiddleware from '../middlewares/authMiddleware.js';

const router = Router();

router.get('/users', authMiddleware, searchUsers);

router.get('/explore', authMiddleware, getExplorePosts);

export default router;