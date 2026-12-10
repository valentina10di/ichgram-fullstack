import { Router } from 'express';
import {
  getExploreFeed,
  getExplorePostById,
  toggleExploreFollow,
} from '../controllers/exploreController.js';
import authMiddleware  from '../middlewares/authMiddleware.js';

const router = Router();

router.use(authMiddleware);

router.get('/', getExploreFeed);
router.get('/posts/:postId', getExplorePostById);
router.post('/follow/:targetUserId', toggleExploreFollow);

export default router;