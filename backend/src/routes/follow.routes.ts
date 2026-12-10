import { Router } from 'express';
import authMiddleware from '../middlewares/authMiddleware.js';
import {
  getFollowers,
  getFollowing,
  getFollowStatus,
  followUser,
  unfollowUser,
} from '../controllers/followController.js';

const router = Router();

router.get('/:userId/status', getFollowStatus);
router.get('/:userId/followers', getFollowers);
router.get('/:userId/following', getFollowing);
router.post('/:userId', authMiddleware, followUser);
router.delete('/:userId', authMiddleware, unfollowUser);

export default router;



