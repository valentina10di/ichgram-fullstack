import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Message, { IMessage } from '../models/Message.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { ApiError } from '../errors/ApiError.js';
import { resolveAuthorizedUserId } from '../utils/auth.js';
import { parseObjectIdParam } from '../utils/params.js';
import { getSocketServer } from '../utils/socket.js';
import { computeIsEdited } from '../utils/dates.js';

const MAX_MESSAGE_LENGTH = 2000;

interface PopulatedChatUser {
  _id: mongoose.Types.ObjectId;
  username?: string;
  fullName?: string;
  avatar?: string;
}

interface MessageReactionItem {
  emoji: string;
  userId: mongoose.Types.ObjectId | string;
}

interface DirectMessageLean {
  _id: mongoose.Types.ObjectId;
  sender: PopulatedChatUser | mongoose.Types.ObjectId;
  recipient?: PopulatedChatUser | mongoose.Types.ObjectId;
  room?: mongoose.Types.ObjectId;
  text: string;
  reactions?: MessageReactionItem[];
  read?: boolean;
  readAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const validateMessageText = (
  rawText: unknown
): { ok: true; text: string } | { ok: false; error: ApiError } => {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, error: ApiError.badRequest('Message text is required') };
  }

  const cleaned = rawText.trim();

  if (cleaned.length > MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      error: ApiError.badRequest(`Message cannot exceed ${MAX_MESSAGE_LENGTH} characters`),
    };
  }

  return { ok: true, text: cleaned };
};

const findDirectMessageOrFail = async (
  messageId: string
): Promise<{ ok: true; message: IMessage } | { ok: false; error: ApiError }> => {
  const message: IMessage | null = await Message.findById(messageId);
  if (!message) {
    return { ok: false, error: ApiError.notFound('Message not found') };
  }

  if (!message.recipient || message.room) {
    return { ok: false, error: ApiError.badRequest('This endpoint is only for direct messages') };
  }

  return { ok: true, message };
};

const extractEntityId = (value: PopulatedChatUser | mongoose.Types.ObjectId): string => {
  if (typeof value === 'object' && value !== null && '_id' in value) {
    return String(value._id);
  }

  return String(value);
};

export const getConversations = async (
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

    const directMessages = await Message.find({
      room: { $exists: false },
      recipient: { $exists: true, $ne: null },
      $or: [{ sender: currentUserObjectId }, { recipient: currentUserObjectId }],
    })
      .sort({ createdAt: -1 })
      .populate('sender', 'username fullName avatar')
      .populate('recipient', 'username fullName avatar')
      .lean<DirectMessageLean[]>();

    const conversationsMap = new Map<
      string,
      {
        partner: PopulatedChatUser | string;
        unreadCount: number;
        lastMessage: {
          _id: mongoose.Types.ObjectId;
          text: string;
          senderId: string;
          read: boolean;
          isEdited: boolean;
          createdAt?: Date;
        };
      }
    >();

    for (const msg of directMessages) {
      if (!msg.recipient) continue;

      const senderId = extractEntityId(msg.sender);
      const recipientId = extractEntityId(msg.recipient);
      const isSenderMe = senderId === currentUserId;
      const partnerId = isSenderMe ? recipientId : senderId;
      const partnerInfo = isSenderMe ? msg.recipient : msg.sender;

      if (!partnerId) continue;

      const existing = conversationsMap.get(partnerId);
      const isIncomingUnread = !isSenderMe && msg.read === false;

      if (!existing) {
        conversationsMap.set(partnerId, {
          partner: partnerInfo,
          unreadCount: isIncomingUnread ? 1 : 0,
          lastMessage: {
            _id: msg._id,
            text: msg.text,
            senderId,
            read: Boolean(msg.read),
            isEdited: computeIsEdited(msg.createdAt, msg.updatedAt),
            createdAt: msg.createdAt,
          },
        });
      } else if (isIncomingUnread) {
        existing.unreadCount += 1;
      }
    }

    const conversations = Array.from(conversationsMap.values());
    const totalUnreadCount = conversations.reduce((sum, item) => sum + item.unreadCount, 0);

    res.status(200).json({
      success: true,
      count: conversations.length,
      totalUnreadCount,
      conversations,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const sendMessage = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const senderId = resolveAuthorizedUserId(req);
    if (!senderId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const recipientCheck = parseObjectIdParam(
      req.params.recipientId,
      'Invalid recipient ID format'
    );
    if (!recipientCheck.ok) {
      return next(recipientCheck.error);
    }

    const recipientId = recipientCheck.id;

    if (senderId === recipientId) {
      return next(ApiError.badRequest('Cannot send a message to yourself'));
    }

    const textCheck = validateMessageText(req.body?.text);
    if (!textCheck.ok) {
      return next(textCheck.error);
    }

    const recipientExists = await User.exists({ _id: recipientCheck.objectId });
    if (!recipientExists) {
      return next(ApiError.notFound('Recipient not found'));
    }

    const createdMessage: IMessage = await Message.create({
      sender: new mongoose.Types.ObjectId(senderId),
      recipient: recipientCheck.objectId,
      text: textCheck.text,
      read: false,
      readAt: null,
    });

    const populatedMessage = await createdMessage.populate([
      { path: 'sender', select: 'username fullName avatar' },
      { path: 'recipient', select: 'username fullName avatar' },
    ]);

    const io = getSocketServer(req);
    if (io) {
      io.to(recipientId).emit('receiveMessage', populatedMessage);
      io.to(senderId).emit('receiveMessage', populatedMessage);
    }
    try {
      await Notification.create({
        recipient: recipientCheck.objectId,
        sender: new mongoose.Types.ObjectId(senderId),
        type: 'message',
        read: false,
      });
    } catch (notificationError) {
      console.error('Failed to create message notification:', notificationError);
    }

    res.status(201).json({
      success: true,
      message: populatedMessage,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const getMessages = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const otherUserCheck = parseObjectIdParam(req.params.userId, 'Invalid user ID format');
    if (!otherUserCheck.ok) {
      return next(otherUserCheck.error);
    }

    const currentUserObjectId = new mongoose.Types.ObjectId(currentUserId);
    const otherUserObjectId = otherUserCheck.objectId;

    const rawMessages = await Message.find({
      room: { $exists: false },
      $or: [
        { sender: currentUserObjectId, recipient: otherUserObjectId },
        { sender: otherUserObjectId, recipient: currentUserObjectId },
      ],
    })
      .sort({ createdAt: 1 })
      .populate('sender', 'username fullName avatar')
      .populate('recipient', 'username fullName avatar')
      .lean<DirectMessageLean[]>();

    const messages = rawMessages.map((msg) => ({
      ...msg,
      reactions: Array.isArray(msg.reactions) ? msg.reactions : [],
      read: Boolean(msg.read),
      isEdited: computeIsEdited(msg.createdAt, msg.updatedAt),
    }));

    res.status(200).json({
      success: true,
      count: messages.length,
      messages,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const markConversationAsRead = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const senderCheck = parseObjectIdParam(req.params.userId, 'Invalid user ID format');
    if (!senderCheck.ok) {
      return next(senderCheck.error);
    }

    const now = new Date();

    const updateResult = await Message.updateMany(
      {
        room: { $exists: false },
        sender: senderCheck.objectId,
        recipient: new mongoose.Types.ObjectId(currentUserId),
        read: { $ne: true },
      },
      {
        $set: {
          read: true,
          readAt: now,
        },
      }
    );

    const io = getSocketServer(req);
    if (io) {
      io.to(senderCheck.id).emit('messagesRead', {
        byUserId: currentUserId,
        withUserId: senderCheck.id,
        readAt: now,
      });
      io.to(currentUserId).emit('messagesRead', {
        byUserId: currentUserId,
        withUserId: senderCheck.id,
        readAt: now,
      });
    }

    res.status(200).json({
      success: true,
      message: 'Messages marked as read',
      updatedCount: updateResult.modifiedCount ?? 0,
      readAt: now,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const updateMessage = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const messageCheck = parseObjectIdParam(req.params.messageId, 'Invalid message ID format');
    if (!messageCheck.ok) {
      return next(messageCheck.error);
    }

    const textCheck = validateMessageText(req.body?.text);
    if (!textCheck.ok) {
      return next(textCheck.error);
    }

    const directMessageCheck = await findDirectMessageOrFail(messageCheck.id);
    if (!directMessageCheck.ok) {
      return next(directMessageCheck.error);
    }

    const message = directMessageCheck.message;
    const senderId: string = message.sender.toString();
    const recipientId: string = message.recipient!.toString();

    if (senderId !== currentUserId) {
      return next(
        ApiError.forbidden('Access denied: only the message author can edit this message')
      );
    }

    message.text = textCheck.text;
    await message.save();

    const populatedMessage = await message.populate([
      { path: 'sender', select: 'username fullName avatar' },
      { path: 'recipient', select: 'username fullName avatar' },
    ]);

    const payload = {
      ...populatedMessage.toObject(),
      isEdited: computeIsEdited(populatedMessage.createdAt, populatedMessage.updatedAt),
    };

    const io = getSocketServer(req);
    if (io) {
      io.to(senderId).emit('messageUpdated', payload);
      io.to(recipientId).emit('messageUpdated', payload);
    }

    res.status(200).json({
      success: true,
      message: payload,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const toggleMessageReaction = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const messageCheck = parseObjectIdParam(req.params.messageId, 'Invalid message ID format');
    if (!messageCheck.ok) {
      return next(messageCheck.error);
    }

    const rawEmoji = req.body?.emoji;
    if (typeof rawEmoji !== 'string' || !rawEmoji.trim()) {
      return next(ApiError.badRequest('Reaction emoji is required'));
    }
    const emoji = rawEmoji.trim();

    const directMessageCheck = await findDirectMessageOrFail(messageCheck.id);
    if (!directMessageCheck.ok) {
      return next(directMessageCheck.error);
    }

    const message = directMessageCheck.message;
    const senderId: string = message.sender.toString();
    const recipientId: string = message.recipient!.toString();

    const isParticipant = senderId === currentUserId || recipientId === currentUserId;
    if (!isParticipant) {
      return next(
        ApiError.forbidden('Access denied: only chat participants can react to messages')
      );
    }

    const rawList = Array.isArray(
      (message as unknown as { reactions?: MessageReactionItem[] }).reactions
    )
      ? [...(message as unknown as { reactions: MessageReactionItem[] }).reactions]
      : [];

    const existingIndex = rawList.findIndex(
      (item) => String(item.userId) === currentUserId && item.emoji === emoji
    );

    if (existingIndex !== -1) {
      rawList.splice(existingIndex, 1);
    } else {
      rawList.push({
        emoji,
        userId: new mongoose.Types.ObjectId(currentUserId),
      });
    }

    (message as unknown as { reactions: MessageReactionItem[] }).reactions = rawList;
    await message.save();

    const reactions = rawList.map((item) => ({
      emoji: item.emoji,
      userId: String(item.userId),
    }));

    const io = getSocketServer(req);
    if (io) {
      const socketPayload = {
        messageId: messageCheck.id,
        reactions,
      };
      io.to(senderId).emit('messageReaction', socketPayload);
      io.to(recipientId).emit('messageReaction', socketPayload);
    }

    res.status(200).json({
      success: true,
      messageId: messageCheck.id,
      reactions,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const deleteMessage = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const messageCheck = parseObjectIdParam(req.params.messageId, 'Invalid message ID format');
    if (!messageCheck.ok) {
      return next(messageCheck.error);
    }

    const directMessageCheck = await findDirectMessageOrFail(messageCheck.id);
    if (!directMessageCheck.ok) {
      return next(directMessageCheck.error);
    }

    const message = directMessageCheck.message;
    const senderId: string = message.sender.toString();
    const recipientId: string = message.recipient!.toString();

    const isDirectParticipant: boolean =
      senderId === currentUserId || recipientId === currentUserId;

    if (!isDirectParticipant) {
      return next(
        ApiError.forbidden('Access denied: only chat participants can delete messages')
      );
    }

    await message.deleteOne();

    const io = getSocketServer(req);
    if (io) {
      io.to(senderId).emit('messageDeleted', { messageId: messageCheck.id });
      io.to(recipientId).emit('messageDeleted', { messageId: messageCheck.id });
    }

    res.status(200).json({
      success: true,
      message: 'Message deleted successfully',
      deletedMessageId: messageCheck.id,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const deleteConversation = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const otherUserCheck = parseObjectIdParam(req.params.userId, 'Invalid user ID format');
    if (!otherUserCheck.ok) {
      return next(otherUserCheck.error);
    }

    const otherUserId = otherUserCheck.id;
    const currentUserObjectId = new mongoose.Types.ObjectId(currentUserId);
    const otherUserObjectId = otherUserCheck.objectId;

    const deleteResult = await Message.deleteMany({
      room: { $exists: false },
      $or: [
        { sender: currentUserObjectId, recipient: otherUserObjectId },
        { sender: otherUserObjectId, recipient: currentUserObjectId },
      ],
    });

    const io = getSocketServer(req);
    if (io) {
      io.to(currentUserId).emit('conversationDeleted', { withUserId: otherUserId });
      io.to(otherUserId).emit('conversationDeleted', { withUserId: currentUserId });
    }

    res.status(200).json({
      success: true,
      message: 'Conversation deleted successfully',
      deletedCount: deleteResult.deletedCount ?? 0,
    });
  } catch (error: unknown) {
    next(error);
  }
};


