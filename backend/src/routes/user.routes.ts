import { Router } from 'express';
import { getProfile, getUserById, updateProfile } from '../controllers/userController.js';
import { uploadAvatar } from '../middlewares/uploadMiddleware.js';
import  authMiddleware  from '../middlewares/authMiddleware.js';

const router = Router();

router.get('/', authMiddleware, getProfile);
router.get('/:id', authMiddleware, getUserById);
router.put('/', authMiddleware, uploadAvatar, updateProfile);


export default router;