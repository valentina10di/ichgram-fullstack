import { Router } from 'express';
import authMiddleware from '../middlewares/authMiddleware.js';
import { uploadAvatar } from '../middlewares/uploadMiddleware.js';
import {
  getRooms,
  createRoom,
  updateRoom,
  joinRoom,
  leaveRoom,
  deleteRoom,
  getRoomMessages,
  sendRoomMessage,
  updateRoomMessage,
  deleteRoomMessage,
} from '../controllers/roomController.js';

const router = Router();

router.use(authMiddleware);

router.get('/', getRooms);
router.post('/', createRoom);
router.patch('/:roomId', uploadAvatar, updateRoom);
router.post('/:roomId/join', joinRoom);
router.post('/:roomId/leave', leaveRoom);
router.delete('/:roomId', deleteRoom);

router.get('/:roomId/messages', getRoomMessages);
router.post('/:roomId/messages', sendRoomMessage);
router.patch('/:roomId/messages/:messageId', updateRoomMessage);
router.delete('/:roomId/messages/:messageId', deleteRoomMessage);

export default router;



