import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Notification, { INotification } from '../models/Notification.js';
import { ApiError } from '../errors/ApiError.js';
import { resolveAuthorizedUserId } from '../utils/auth.js';
import { parseObjectIdParam } from '../utils/params.js';


const ALLOWED_NOTIFICATION_TYPES = ['like', 'comment', 'follow'] as const;
type NotificationType = (typeof ALLOWED_NOTIFICATION_TYPES)[number];

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 15;
const MAX_LIMIT = 50;

const findOwnedNotificationOrFail = async (
  notificationId: string,
  currentUserId: string,
  forbiddenMessage: string
): Promise<{ ok: true; notification: INotification } | { ok: false; error: ApiError }> => {
  const notification: INotification | null = await Notification.findById(notificationId);
  if (!notification) {
    return { ok: false, error: ApiError.notFound('Notification not found') };
  }

  if (notification.recipient.toString() !== currentUserId) {
    return { ok: false, error: ApiError.forbidden(forbiddenMessage) };
  }

  return { ok: true, notification };
};

const parsePaginationParams = (
  rawPage: unknown,
  rawLimit: unknown
): { page: number; limit: number; skip: number } => {
  const parsedPage = Number.parseInt(String(rawPage ?? ''), 10);
  const parsedLimit = Number.parseInt(String(rawLimit ?? ''), 10);

  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : DEFAULT_PAGE;
  const limit =
    Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(parsedLimit, MAX_LIMIT)
      : DEFAULT_LIMIT;
  const skip = (page - 1) * limit;

  return { page, limit, skip };
};

export const getNotifications = async (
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
    const rawType: unknown = req.query?.type;
    const typeFilter: string = typeof rawType === 'string' ? rawType.trim() : '';
    const queryFilter: Record<string, unknown> = {
      recipient: currentUserObjectId,
    };

    if (typeFilter) {
      if (!ALLOWED_NOTIFICATION_TYPES.includes(typeFilter as NotificationType)) {
        return next(
          ApiError.badRequest('Invalid notification type filter. Allowed: like, comment, follow')
        );
      }
      queryFilter.type = typeFilter;
    }

    const { page, limit, skip } = parsePaginationParams(req.query?.page, req.query?.limit);

    const [notifications, totalCount, unreadCount] = await Promise.all([
      Notification.find(queryFilter)
        .sort({ updatedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('sender', 'username fullName avatar')
        .populate('post', 'image caption text')
        .populate('story', 'image caption expiresAt'),
      Notification.countDocuments(queryFilter),
      Notification.countDocuments({
        recipient: currentUserObjectId,
        read: false,
      }),
    ]);

    const hasMore = skip + notifications.length < totalCount;

    res.status(200).json({
      success: true,
      count: notifications.length,
      totalCount,
      unreadCount,
      page,
      limit,
      hasMore,
      notifications,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const getUnreadNotificationsCount = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // Проверяем авторизацию пользователя
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const unreadCount: number = await Notification.countDocuments({
      recipient: new mongoose.Types.ObjectId(currentUserId),
      read: false,
    });

    res.status(200).json({
      success: true,
      unreadCount,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const markAsRead = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const idCheck = parseObjectIdParam(
      req.params.notificationId,
      'Invalid notification ID format'
    );
    if (!idCheck.ok) {
      return next(idCheck.error);
    }

    const ownedCheck = await findOwnedNotificationOrFail(
      idCheck.id,
      currentUserId,
      'Access denied: you cannot modify another user’s notification'
    );
    if (!ownedCheck.ok) {
      return next(ownedCheck.error);
    }

    const notification = ownedCheck.notification;

    if (!notification.read) {
      notification.read = true;
      await notification.save();
    }

    const populatedNotification = await notification.populate([
      { path: 'sender', select: 'username fullName avatar' },
      { path: 'post', select: 'image caption text' },
      { path: 'story', select: 'image caption expiresAt' },
    ]);

    res.status(200).json({
      success: true,
      message: 'Notification marked as read',
      notification: populatedNotification,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const markAllAsRead = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const updateResult = await Notification.updateMany(
      { recipient: new mongoose.Types.ObjectId(currentUserId), read: false },
      { $set: { read: true } }
    );

    res.status(200).json({
      success: true,
      message: 'All notifications marked as read',
      modifiedCount: updateResult.modifiedCount ?? 0,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const deleteNotification = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
  
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const idCheck = parseObjectIdParam(
      req.params.notificationId,
      'Invalid notification ID format'
    );
    if (!idCheck.ok) {
      return next(idCheck.error);
    }

    const ownedCheck = await findOwnedNotificationOrFail(
      idCheck.id,
      currentUserId,
      'Access denied: you cannot delete another user’s notification'
    );
    if (!ownedCheck.ok) {
      return next(ownedCheck.error);
    }

    await ownedCheck.notification.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Notification deleted successfully',
      deletedNotificationId: idCheck.id,
    });
  } catch (error: unknown) {
    next(error);
  }
};

export const clearAllNotifications = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const currentUserId = resolveAuthorizedUserId(req);
    if (!currentUserId) {
      return next(ApiError.unauthorized('Unauthorized'));
    }

    const deleteResult = await Notification.deleteMany({
      recipient: new mongoose.Types.ObjectId(currentUserId),
    });

    res.status(200).json({
      success: true,
      message: 'All notifications cleared',
      deletedCount: deleteResult.deletedCount ?? 0,
    });
  } catch (error: unknown) {
    next(error);
  }
};