import { Router, Request, Response, NextFunction } from 'express';
import {
  getAllPosts,
  getUserPosts,
  getPostById,
  createPost,
  updatePost,
  deletePost,
} from '../controllers/postController.js';
import {
  uploadPostImage,
  uploadPostVideo,
} from '../middlewares/uploadMiddleware.js';
import authMiddleware from '../middlewares/authMiddleware.js';


const router = Router();

const selectPostUploadMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  
  const mediaTypeHeader = req.headers['x-media-type'];


  if (mediaTypeHeader === 'video') {
    uploadPostVideo(req, res, next);
    return;
  }

  uploadPostImage(req, res, next);
};

// Публичные маршруты 
router.get('/', getAllPosts);
router.get('/user/:userId', getUserPosts);
router.get('/:id', getPostById);

// Защищённые маршруты 
router.post('/', authMiddleware, selectPostUploadMiddleware, createPost);
router.put('/:id', authMiddleware, selectPostUploadMiddleware, updatePost);
router.delete('/:id', authMiddleware, deletePost);

export default router;