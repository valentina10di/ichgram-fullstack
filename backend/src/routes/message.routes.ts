import { Router } from 'express';
import authMiddleware from '../middlewares/authMiddleware.js';
import {
  getConversations,
  sendMessage,
  getMessages,
  markConversationAsRead,
  updateMessage,
  toggleMessageReaction,
  deleteMessage,
  deleteConversation,
} from '../controllers/messageController.js';

const router = Router();

router.use(authMiddleware);

router.get('/conversations', getConversations);
router.patch('/read/:userId', markConversationAsRead);
router.patch('/item/:messageId', updateMessage);
router.post('/item/:messageId/reaction', toggleMessageReaction);
router.delete('/item/:messageId', deleteMessage);
router.delete('/conversation/:userId', deleteConversation);
router.get('/:userId', getMessages);
router.post('/:recipientId', sendMessage);

export default router;





