import { Router } from 'express';
import authMiddleware from '../middlewares/authMiddleware.js';
import {
  getNotifications,
  getUnreadNotificationsCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  clearAllNotifications,
} from '../controllers/notificationController.js';

const router = Router();

router.use(authMiddleware);

router.get('/', getNotifications);

router.get('/unread-count', getUnreadNotificationsCount);

router.patch('/read-all', markAllAsRead);

router.patch('/:notificationId/read', markAsRead);

router.delete('/', clearAllNotifications);

router.delete('/:notificationId', deleteNotification);

export default router;



