import { Request, Response, NextFunction } from 'express';
import User, { IUser } from '../models/User.js';
import { ApiError } from '../errors/ApiError.js';
import { resolveAuthorizedUserId } from '../utils/auth.js';
import { parseObjectIdParam } from '../utils/params.js';

const USERNAME_REGEX = /^[a-zA-Z0-9._-]+$/;


const MAX_BIO_LENGTH = 150;

const normalizeLineBreaks = (value: string): string => {
  return value.replace(/\r\n/g, '\n');
};

const convertFileToBase64 = (file: Express.Multer.File): string => {
  const base64String = Buffer.from(file.buffer).toString('base64');
  return `data:${file.mimetype};base64,${base64String}`;
};

export const getProfile = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const user = await User.findById(userId).select('-password');
    if (!user) {
      return next(ApiError.notFound('User not found'));
    }

    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    next(error);
  }
};

export const getUserById = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userCheck = parseObjectIdParam(req.params.id, 'Invalid user ID format');
    if (!userCheck.ok) {
      return next(userCheck.error);
    }

    const user = await User.findById(userCheck.objectId).select('-password');
    if (!user) {
      return next(ApiError.notFound('User not found'));
    }

    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    next(error);
  }
};

export const updateProfile = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = resolveAuthorizedUserId(req);
    if (!userId) {
      return next(ApiError.unauthorized('Not authorized'));
    }

    const body = req.body ?? {};
    const updateData: Partial<IUser> = {};

    if (body.username !== undefined) {
      if (typeof body.username !== 'string') {
        return next(ApiError.badRequest('Username must be a string'));
      }

      const cleanUsername = body.username.trim();
      if (!cleanUsername) {
        return next(ApiError.badRequest('Username cannot be empty'));
      }
      if (cleanUsername.length < 3 || cleanUsername.length > 30) {
        return next(ApiError.badRequest('Username must be between 3 and 30 characters'));
      }
      if (!USERNAME_REGEX.test(cleanUsername)) {
        return next(
          ApiError.badRequest(
            'Username can only contain letters, numbers, dots, underscores, and hyphens'
          )
        );
      }

      const existingUser = await User.findOne({
        username: cleanUsername,
        _id: { $ne: userId },
      });
      if (existingUser) {
        return next(ApiError.badRequest('Username is already taken'));
      }

      updateData.username = cleanUsername;
    }

    if (body.fullName !== undefined) {
      if (typeof body.fullName !== 'string') {
        return next(ApiError.badRequest('Full name must be a string'));
      }

      const cleanFullName = body.fullName.trim().replace(/\s+/g, ' ');
      if (!cleanFullName) {
        return next(ApiError.badRequest('Full name cannot be empty'));
      }
      if (cleanFullName.length < 2 || cleanFullName.length > 80) {
        return next(ApiError.badRequest('Full name must be between 2 and 80 characters'));
      }

      updateData.fullName = cleanFullName;
    }

    if (body.bio !== undefined) {
      if (typeof body.bio !== 'string') {
        return next(ApiError.badRequest('Bio must be a string'));
      }

      const cleanBio = normalizeLineBreaks(body.bio).trim();
      if (cleanBio.length > MAX_BIO_LENGTH) {
        return next(
          ApiError.badRequest(`Bio must be ${MAX_BIO_LENGTH} characters or fewer`)
        );
      }

      updateData.bio = cleanBio;
    }

    if (body.website !== undefined) {
      if (typeof body.website !== 'string') {
        return next(ApiError.badRequest('Website must be a string'));
      }

      const cleanWebsite = normalizeLineBreaks(body.website).trim();
      if (cleanWebsite.length > 200) {
        return next(ApiError.badRequest('Website URL is too long'));
      }

      if (cleanWebsite) {
        try {
          const parsedUrl = new URL(cleanWebsite);
          if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
            return next(ApiError.badRequest('Website URL must start with http:// or https://'));
          }
          updateData.website = cleanWebsite;
        } catch {
          return next(ApiError.badRequest('Invalid website URL format'));
        }
      } else {
        updateData.website = '';
      }
    }

    if (req.file) {
      if (!req.file.mimetype.startsWith('image/')) {
        return next(ApiError.badRequest('Avatar file must be an image'));
      }

      updateData.avatar = convertFileToBase64(req.file);
    }

    const updatedUser = await User.findByIdAndUpdate(userId, updateData, {
      new: true,
      runValidators: true,
    }).select('-password');

    if (!updatedUser) {
      return next(ApiError.notFound('User not found'));
    }

    res.status(200).json({
      success: true,
      user: updatedUser,
    });
  } catch (error: unknown) {
    // Ошибки валидации и приведения типов Mongoose возвращаем как 400 Bad Request
    if (
      error &&
      typeof error === 'object' &&
      'name' in error &&
      (error.name === 'ValidationError' || error.name === 'CastError')
    ) {
      const message =
        'message' in error && typeof error.message === 'string'
          ? error.message
          : 'Invalid profile data';
      return next(ApiError.badRequest(message));
    }

    next(error);
  }
};




