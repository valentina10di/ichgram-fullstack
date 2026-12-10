import { Request, Response, NextFunction } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import ChatRoom, { IChatRoom } from '../models/ChatRoom.js';
import Message, { IMessage } from '../models/Message.js';
import Follow from '../models/Follow.js';
import { ApiError } from '../errors/ApiError.js';
import { resolveAuthorizedUserId } from '../utils/auth.js';
import { parseObjectIdParam } from '../utils/params.js';
import { getSocketServer } from '../utils/socket.js';
import { computeIsEdited } from '../utils/dates.js';
import { escapeRegex } from '../utils/regex.js';

const MAX_ROOM_NAME_LENGTH = 60;
const MAX_ROOM_DESCRIPTION_LENGTH = 200;
const MAX_ROOM_MESSAGE_LENGTH = 2000;

interface PopulatedRoomCreator {
  _id: mongoose.Types.ObjectId;
  username?: string;
  fullName?: string;
  avatar?: string;
}

interface RoomDocLean {
  _id: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  avatar?: string;
  createdBy: PopulatedRoomCreator | mongoose.Types.ObjectId;
  members?: mongoose.Types.ObjectId[];
  isPrivate?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

interface RoomMessageLean {
  _id: mongoose.Types.ObjectId;
  sender: unknown;
  room?: mongoose.Types.ObjectId;
  text: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const validateRoomFields = (
  rawName: unknown,
  rawDescription: unknown
):
  | { ok: true; name: string; description: string }
  | { ok: false; error: ApiError } => {
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  if (!name) {
    return { ok: false, error: ApiError.badRequest('Room name is required') };
  }

  if (name.length > MAX_ROOM_NAME_LENGTH) {
    return {
      ok: false,
      error: ApiError.badRequest(`Room name cannot exceed ${MAX_ROOM_NAME_LENGTH} characters`),
    };
  }

  const description = typeof rawDescription === 'string' ? rawDescription.trim() : '';
  if (description.length > MAX_ROOM_DESCRIPTION_LENGTH) {
    return {
      ok: false,
      error: ApiError.badRequest(
        `Room description cannot exceed ${MAX_ROOM_DESCRIPTION_LENGTH} characters`
      ),
    };
  }

  return { ok: true, name, description };
};

const validateRoomMessageText = (
  rawText: unknown
): { ok: true; text: string } | { ok: false; error: ApiError } => {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, error: ApiError.badRequest('Message text is required') };
  }

  const text = rawText.trim();

  if (text.length > MAX_ROOM_MESSAGE_LENGTH) {
    return {
      ok: false,
      error: ApiError.badRequest(`Message cannot exceed ${MAX_ROOM_MESSAGE_LENGTH} characters`),
    };
  }

  return { ok: true, text };
};

const extractCreatorId = (createdBy: PopulatedRoomCreator | mongoose.Types.ObjectId): string => {
  if (typeof createdBy === 'object' && createdBy !== null && '_id' in createdBy) {
    return String(createdBy._id);
  }

  return String(createdBy);
};

const checkRoomAccess = async (
  room: IChatRoom,
  userId: string
): Promise<{ allowed: boolean; isOwner: boolean; isSubscriber: boolean }> => {
  const creatorId = extractCreatorId(room.createdBy as PopulatedRoomCreator | mongoose.Types.ObjectId);
  const isOwner = creatorId === userId;

  if (isOwner) {
    return { allowed: true, isOwner: true, isSubscriber: false };
  }

  const followExists = await Follow.exists({
    follower: new mongoose.Types.ObjectId(userId),
    following: new mongoose.Types.ObjectId(creatorId),
  });

  const isSubscriber = Boolean(followExists);
  return { allowed: isSubscriber, isOwner: false, isSubscriber };
};

export const getRooms = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const currentUserObjectId = new mongoose.Types.ObjectId(currentUserId);

    const followingDocs = await Follow.find({ follower: currentUserObjectId })
      .select('following')
      .lean<{ following: mongoose.Types.ObjectId }[]>();

    const followingIds = followingDocs.map((doc) => doc.following);

    const allowedCreatorObjectIds = [currentUserObjectId, ...followingIds];
    const allowedCreatorSet = new Set(allowedCreatorObjectIds.map((id) => String(id)));

    const rooms = await ChatRoom.find({
      createdBy: { $in: allowedCreatorObjectIds },
    })
      .sort({ createdAt: -1 })
      .populate('createdBy', 'username fullName avatar')
      .lean<RoomDocLean[]>();

    const roomIdStrings = rooms.map((room) => String(room._id));
    const messageCountsDocs =
      roomIdStrings.length > 0
        ? await Message.aggregate<{ _id: string; count: number }>([
            { $match: { room: { $in: roomIdStrings } } },
            { $group: { _id: '$room', count: { $sum: 1 } } },
          ])
        : [];

    const messagesCountByRoom = new Map<string, number>(
      messageCountsDocs.map((item) => [String(item._id), item.count])
    );

    const enrichedRooms = rooms.map((room) => {
      const roomIdStr = String(room._id);
      const creatorIdStr = extractCreatorId(room.createdBy);
      const isOwner = creatorIdStr === currentUserId;
      const isSubscriber = !isOwner && allowedCreatorSet.has(creatorIdStr);
      const membersList = Array.isArray(room.members) ? room.members : [];
      const isMember = membersList.some((m) => String(m) === currentUserId);

      return {
        ...room,
        avatar: room.avatar || '',
        isPrivate: room.isPrivate ?? true,
        isOwner,
        isSubscriber,
        isMember,
        membersCount: membersList.length,
        messagesCount: messagesCountByRoom.get(roomIdStr) ?? 0,
      };
    });

    res.status(200).json({
      success: true,
      count: enrichedRooms.length,
      rooms: enrichedRooms,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const createRoom = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const fieldsCheck = validateRoomFields(req.body?.name, req.body?.description);
    if (!fieldsCheck.ok) {
      return next(fieldsCheck.error);
    }

    const { name, description } = fieldsCheck;
    const creatorObjectId = new mongoose.Types.ObjectId(currentUserId);

    const escapedName: string = escapeRegex(name);
    const existingRoom = await ChatRoom.findOne({
      createdBy: creatorObjectId,
      name: new RegExp(`^${escapedName}$`, 'i'),
    });

    if (existingRoom) {
      return next(ApiError.conflict('You already have a room with this name'));
    }

    const avatarValue = typeof req.body?.avatar === 'string' ? req.body.avatar.trim() : '';

    const createdRoom: IChatRoom = await ChatRoom.create({
      name,
      description,
      avatar: avatarValue,
      createdBy: creatorObjectId,
      members: [creatorObjectId],
      isPrivate: true,
    });

    const populatedRoom = await createdRoom.populate({
      path: 'createdBy',
      select: 'username fullName avatar',
    });

    res.status(201).json({
      success: true,
      room: {
        ...populatedRoom.toObject(),
        avatar: populatedRoom.avatar || '',
        isPrivate: true,
        isOwner: true,
        isSubscriber: false,
        isMember: true,
        membersCount: 1,
        messagesCount: 0,
      },
    });
  } catch (error: unknown) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 11000
    ) {
      return next(ApiError.conflict('A room with this name already exists'));
    }
    next(error);
  }
};

export const updateRoom = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const roomCheck = parseObjectIdParam(req.params.roomId, 'Invalid room ID format');
    if (!roomCheck.ok) {
      return next(roomCheck.error);
    }

    const room: IChatRoom | null = await ChatRoom.findById(roomCheck.id);
    if (!room) {
      return next(ApiError.notFound('Room not found'));
    }

    if (room.createdBy.toString() !== currentUserId) {
      return next(ApiError.forbidden('Only the room creator can update this room'));
    }

    if (typeof req.body?.name === 'string') {
      const name = req.body.name.trim();
      if (!name) {
        return next(ApiError.badRequest('Room name cannot be empty'));
      }
      if (name.length > MAX_ROOM_NAME_LENGTH) {
        return next(
          ApiError.badRequest(`Room name cannot exceed ${MAX_ROOM_NAME_LENGTH} characters`)
        );
      }
      room.name = name;
    }

    if (typeof req.body?.description === 'string') {
      const description = req.body.description.trim();
      if (description.length > MAX_ROOM_DESCRIPTION_LENGTH) {
        return next(
          ApiError.badRequest(
            `Room description cannot exceed ${MAX_ROOM_DESCRIPTION_LENGTH} characters`
          )
        );
      }
      room.description = description;
    }

    const uploadedFile = req.file as
      | (Express.Multer.File & { path?: string; filename?: string })
      | undefined;

    if (uploadedFile?.buffer) {
      const extFromMime = uploadedFile.mimetype.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
      const ext = path.extname(uploadedFile.originalname || '').toLowerCase() || `.${extFromMime}`;
      const roomsUploadDir = path.resolve(process.cwd(), 'uploads', 'rooms');
      const fileName = `room-avatar-${room._id.toString()}-${Date.now()}${ext}`;
      const fullFilePath = path.join(roomsUploadDir, fileName);

      await fs.mkdir(roomsUploadDir, { recursive: true });
      await fs.writeFile(fullFilePath, uploadedFile.buffer);

      room.avatar = `/uploads/rooms/${fileName}`;
    } else if (uploadedFile?.filename) {
      room.avatar = `/uploads/${uploadedFile.filename}`;
    } else if (uploadedFile?.path) {
      room.avatar = uploadedFile.path;
    } else if (typeof req.body?.avatar === 'string') {
      room.avatar = req.body.avatar.trim();
    }

    await room.save();

    const populatedRoom = await room.populate({
      path: 'createdBy',
      select: 'username fullName avatar',
    });

    const roomObj = populatedRoom.toObject();
    const membersList = Array.isArray(room.members) ? room.members : [];

    const formattedRoom = {
      ...roomObj,
      avatar: roomObj.avatar || '',
      isPrivate: room.isPrivate ?? true,
      isOwner: true,
      isSubscriber: false,
      isMember: true,
      membersCount: membersList.length,
    };

    const io = getSocketServer(req);
    if (io) {
      io.emit('roomUpdated', { room: formattedRoom });
    }

    res.status(200).json({
      success: true,
      room: formattedRoom,
    });
  } catch (error: unknown) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 11000
    ) {
      return next(ApiError.conflict('A room with this name already exists'));
    }
    next(error);
  }
};

export const joinRoom = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const roomCheck = parseObjectIdParam(req.params.roomId, 'Invalid room ID format');
    if (!roomCheck.ok) {
      return next(roomCheck.error);
    }

    const room: IChatRoom | null = await ChatRoom.findById(roomCheck.id);
    if (!room) {
      return next(ApiError.notFound('Room not found'));
    }

    const access = await checkRoomAccess(room, currentUserId);
    if (!access.allowed) {
      return next(
        ApiError.forbidden('Access denied: only the room creator and their followers can join')
      );
    }

    const userObjectId = new mongoose.Types.ObjectId(currentUserId);
    await ChatRoom.updateOne({ _id: room._id }, { $addToSet: { members: userObjectId } });

    const updatedRoom = await ChatRoom.findById(room._id).lean<RoomDocLean | null>();
    const membersCount = Array.isArray(updatedRoom?.members) ? updatedRoom.members.length : 1;

    const io = getSocketServer(req);
    if (io) {
      io.to(roomCheck.id).emit('roomMemberJoined', {
        roomId: roomCheck.id,
        userId: currentUserId,
        membersCount,
      });
    }

    res.status(200).json({
      success: true,
      message: 'Joined room successfully',
      roomId: roomCheck.id,
      isMember: true,
      membersCount,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const leaveRoom = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const roomCheck = parseObjectIdParam(req.params.roomId, 'Invalid room ID format');
    if (!roomCheck.ok) {
      return next(roomCheck.error);
    }

    const room: IChatRoom | null = await ChatRoom.findById(roomCheck.id);
    if (!room) {
      return next(ApiError.notFound('Room not found'));
    }

    const userObjectId = new mongoose.Types.ObjectId(currentUserId);
    await ChatRoom.updateOne({ _id: room._id }, { $pull: { members: userObjectId } });

    const updatedRoom = await ChatRoom.findById(room._id).lean<RoomDocLean | null>();
    const membersCount = Array.isArray(updatedRoom?.members) ? updatedRoom.members.length : 0;

    const io = getSocketServer(req);
    if (io) {
      io.to(roomCheck.id).emit('roomMemberLeft', {
        roomId: roomCheck.id,
        userId: currentUserId,
        membersCount,
      });
    }

    res.status(200).json({
      success: true,
      message: 'Left room successfully',
      roomId: roomCheck.id,
      isMember: false,
      membersCount,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const deleteRoom = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const roomCheck = parseObjectIdParam(req.params.roomId, 'Invalid room ID format');
    if (!roomCheck.ok) {
      return next(roomCheck.error);
    }

    const room: IChatRoom | null = await ChatRoom.findById(roomCheck.id);
    if (!room) {
      return next(ApiError.notFound('Room not found'));
    }

    const creatorId: string = room.createdBy.toString();
    if (creatorId !== currentUserId) {
      return next(ApiError.forbidden('Only the room creator can delete this room'));
    }

    const roomIdStr = room._id.toString();

    await room.deleteOne();
    await Message.deleteMany({ room: roomIdStr });

    const io = getSocketServer(req);
    if (io) {
      io.to(roomIdStr).emit('roomDeleted', { roomId: roomIdStr });
    }

    res.status(200).json({
      success: true,
      message: 'Room deleted successfully',
      deletedRoomId: roomIdStr,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const getRoomMessages = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const roomCheck = parseObjectIdParam(req.params.roomId, 'Invalid room ID format');
    if (!roomCheck.ok) {
      return next(roomCheck.error);
    }

    const room: IChatRoom | null = await ChatRoom.findById(roomCheck.id);
    if (!room) {
      return next(ApiError.notFound('Room not found'));
    }

    const access = await checkRoomAccess(room, currentUserId);
    if (!access.allowed) {
      return next(
        ApiError.forbidden('Access denied: this room is private for the creator and their followers')
      );
    }

    const rawMessages = await Message.find({ room: roomCheck.id })
      .sort({ createdAt: 1 })
      .populate('sender', 'username fullName avatar')
      .lean<RoomMessageLean[]>();

    const messages = rawMessages.map((msg) => ({
      ...msg,
      isEdited: computeIsEdited(msg.createdAt, msg.updatedAt),
    }));

    res.status(200).json({
      success: true,
      roomId: roomCheck.id,
      count: messages.length,
      messages,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const sendRoomMessage = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const senderId = resolveAuthorizedUserId(req);
    if (!senderId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const roomCheck = parseObjectIdParam(req.params.roomId, 'Invalid room ID format');
    if (!roomCheck.ok) {
      return next(roomCheck.error);
    }

    const textCheck = validateRoomMessageText(req.body?.text);
    if (!textCheck.ok) {
      return next(textCheck.error);
    }

    const room: IChatRoom | null = await ChatRoom.findById(roomCheck.id);
    if (!room) {
      return next(ApiError.notFound('Room not found'));
    }

    const access = await checkRoomAccess(room, senderId);
    if (!access.allowed) {
      return next(
        ApiError.forbidden('Access denied: only the room creator and their followers can post here')
      );
    }

    const createdMessage: IMessage = await Message.create({
      sender: new mongoose.Types.ObjectId(senderId),
      room: roomCheck.id,
      text: textCheck.text,
    });

    const populatedMessage = await createdMessage.populate({
      path: 'sender',
      select: 'username fullName avatar',
    });

    const payload = {
      ...populatedMessage.toObject(),
      isEdited: false,
    };

    const io = getSocketServer(req);
    if (io) {
      io.to(roomCheck.id).emit('roomMessage', payload);
    }

    res.status(201).json({
      success: true,
      message: payload,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const updateRoomMessage = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const roomCheck = parseObjectIdParam(req.params.roomId, 'Invalid room ID format');
    if (!roomCheck.ok) {
      return next(roomCheck.error);
    }

    const messageCheck = parseObjectIdParam(req.params.messageId, 'Invalid message ID format');
    if (!messageCheck.ok) {
      return next(messageCheck.error);
    }

    const textCheck = validateRoomMessageText(req.body?.text);
    if (!textCheck.ok) {
      return next(textCheck.error);
    }

    const room: IChatRoom | null = await ChatRoom.findById(roomCheck.id);
    if (!room) {
      return next(ApiError.notFound('Room not found'));
    }

    const access = await checkRoomAccess(room, currentUserId);
    if (!access.allowed) {
      return next(ApiError.forbidden('Access denied to this private room'));
    }

    const message: IMessage | null = await Message.findById(messageCheck.id);
    if (!message) {
      return next(ApiError.notFound('Message not found'));
    }

    if (!message.room || message.room.toString() !== roomCheck.id) {
      return next(ApiError.badRequest('Message does not belong to this room'));
    }

    const isAuthor: boolean = message.sender.toString() === currentUserId;
    if (!isAuthor) {
      return next(ApiError.forbidden('Only the message author can edit this message'));
    }

    message.text = textCheck.text;
    await message.save();

    const populatedMessage = await message.populate({
      path: 'sender',
      select: 'username fullName avatar',
    });

    const payload = {
      ...populatedMessage.toObject(),
      isEdited: computeIsEdited(populatedMessage.createdAt, populatedMessage.updatedAt),
    };

    const io = getSocketServer(req);
    if (io) {
      io.to(roomCheck.id).emit('roomMessageUpdated', payload);
    }

    res.status(200).json({
      success: true,
      message: payload,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const deleteRoomMessage = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const roomCheck = parseObjectIdParam(req.params.roomId, 'Invalid room ID format');
    if (!roomCheck.ok) {
      return next(roomCheck.error);
    }

    const messageCheck = parseObjectIdParam(req.params.messageId, 'Invalid message ID format');
    if (!messageCheck.ok) {
      return next(messageCheck.error);
    }

    const room: IChatRoom | null = await ChatRoom.findById(roomCheck.id);
    if (!room) {
      return next(ApiError.notFound('Room not found'));
    }

    const access = await checkRoomAccess(room, currentUserId);
    if (!access.allowed) {
      return next(ApiError.forbidden('Access denied to this private room'));
    }

    const message: IMessage | null = await Message.findById(messageCheck.id);
    if (!message) {
      return next(ApiError.notFound('Message not found'));
    }

    if (!message.room || message.room.toString() !== roomCheck.id) {
      return next(ApiError.badRequest('Message does not belong to this room'));
    }

    const isAuthor: boolean = message.sender.toString() === currentUserId;
    const isRoomCreator: boolean = room.createdBy.toString() === currentUserId;

    if (!isAuthor && !isRoomCreator) {
      return next(
        ApiError.forbidden('Only the message author or room creator can delete this message')
      );
    }

    await message.deleteOne();

    const io = getSocketServer(req);
    if (io) {
      io.to(roomCheck.id).emit('roomMessageDeleted', {
        roomId: roomCheck.id,
        messageId: messageCheck.id,
      });
    }

    res.status(200).json({
      success: true,
      message: 'Room message deleted successfully',
      deletedMessageId: messageCheck.id,
    });
  } catch (error: unknown) {
    next(error);
  }
};



