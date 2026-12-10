import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import User, { IUser } from '../models/User.js';
import { ApiError } from '../errors/ApiError.js';

const REFRESH_COOKIE_NAME = 'refreshToken';

const getAccessSecret = (): string => {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error('JWT_SECRET is not defined in environment variables');
  }

  return secret;
};

const getRefreshSecret = (): string => {
  return process.env.JWT_REFRESH_SECRET || getAccessSecret();
};

const generateAccessToken = (userId: string): string => {
  const secret = getAccessSecret();
  const expiresIn =
    process.env.JWT_ACCESS_EXPIRES_IN || process.env.JWT_EXPIRES_IN || '15m';

  return jwt.sign({ id: userId, type: 'access' }, secret, {
    expiresIn,
  } as jwt.SignOptions);
};

const generateRefreshToken = (userId: string): string => {
  const secret = getRefreshSecret();
  const expiresIn = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

  return jwt.sign({ id: userId, type: 'refresh' }, secret, {
    expiresIn,
  } as jwt.SignOptions);
};

const setRefreshCookie = (res: Response, refreshToken: string): void => {
  const isProduction = process.env.NODE_ENV === 'production';

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: isProduction ? 'none' : 'lax',
    secure: isProduction,
    path: '/api/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
};


const extractRefreshToken = (req: Request): string | undefined => {
  const cookieHeader = req.headers.cookie;

  if (cookieHeader) {
    const cookies = cookieHeader.split(';').map((item) => item.trim());
    for (const item of cookies) {
      if (item.startsWith(`${REFRESH_COOKIE_NAME}=`)) {
        const rawValue = item.slice(REFRESH_COOKIE_NAME.length + 1);
        return decodeURIComponent(rawValue);
      }
    }
  }

  if (
    req.body &&
    typeof req.body.refreshToken === 'string' &&
    req.body.refreshToken.trim()
  ) {
    return req.body.refreshToken.trim();
  }

  return undefined;
};

const USERNAME_REGEX = /^[a-zA-Z0-9._-]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const validateUsername = (
  value: unknown
): { ok: true; value: string } | { ok: false; message: string } => {
  if (typeof value !== 'string') {
    return { ok: false, message: 'Username must be a string' };
  }

  const normalized = value.trim();

  if (!normalized) {
    return { ok: false, message: 'Username is required' };
  }

  if (normalized.length < 3 || normalized.length > 30) {
    return { ok: false, message: 'Username must be between 3 and 30 characters' };
  }

  if (!USERNAME_REGEX.test(normalized)) {
    return {
      ok: false,
      message:
        'Username can only contain letters, numbers, dots, underscores, and hyphens',
    };
  }

  return { ok: true, value: normalized };
};

const validateFullName = (
  value: unknown
): { ok: true; value: string } | { ok: false; message: string } => {
  if (typeof value !== 'string') {
    return { ok: false, message: 'Full name must be a string' };
  }

  const normalized = value.trim().replace(/\s+/g, ' ');

  if (!normalized) {
    return { ok: false, message: 'Full name is required' };
  }

  if (normalized.length < 2 || normalized.length > 80) {
    return { ok: false, message: 'Full name must be between 2 and 80 characters' };
  }

  return { ok: true, value: normalized };
};

const validateEmail = (
  value: unknown
): { ok: true; value: string } | { ok: false; message: string } => {
  if (typeof value !== 'string') {
    return { ok: false, message: 'Email must be a string' };
  }

  const normalized = value.trim().toLowerCase();

  if (!normalized) {
    return { ok: false, message: 'Email is required' };
  }

  if (normalized.length > 254) {
    return { ok: false, message: 'Email is too long' };
  }

  if (!EMAIL_REGEX.test(normalized)) {
    return { ok: false, message: 'Invalid email format' };
  }

  return { ok: true, value: normalized };
};

const validateLoginIdentifier = (
  value: unknown
):
  | { ok: true; value: string; isEmail: boolean }
  | { ok: false; message: string } => {
  if (typeof value !== 'string') {
    return { ok: false, message: 'Username or email must be a string' };
  }

  const normalized = value.trim();

  if (!normalized) {
    return { ok: false, message: 'Username or email is required' };
  }

  if (normalized.length < 3 || normalized.length > 254) {
    return { ok: false, message: 'Username or email length is invalid' };
  }

  const isEmail = normalized.includes('@');

  if (isEmail) {
    const lowerEmail = normalized.toLowerCase();
    if (!EMAIL_REGEX.test(lowerEmail)) {
      return { ok: false, message: 'Invalid email format' };
    }
    return { ok: true, value: lowerEmail, isEmail: true };
  }

  if (!USERNAME_REGEX.test(normalized)) {
    return {
      ok: false,
      message:
        'Username can only contain letters, numbers, dots, underscores, and hyphens',
    };
  }

  return { ok: true, value: normalized, isEmail: false };
};

const validatePassword = (
  value: unknown
): { ok: true; value: string } | { ok: false; message: string } => {
  if (typeof value !== 'string') {
    return { ok: false, message: 'Password must be a string' };
  }

  if (!value || !value.trim()) {
    return { ok: false, message: 'Password is required' };
  }

  if (value.length < 6 || value.length > 128) {
    return { ok: false, message: 'Password must be between 6 and 128 characters' };
  }

  return { ok: true, value };
};

export const register = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const body = req.body ?? {};

    const usernameCheck = validateUsername(body.username);
    if (!usernameCheck.ok) {
      return next(ApiError.badRequest(usernameCheck.message));
    }

    const emailCheck = validateEmail(body.email);
    if (!emailCheck.ok) {
      return next(ApiError.badRequest(emailCheck.message));
    }

    const fullNameCheck = validateFullName(body.fullName);
    if (!fullNameCheck.ok) {
      return next(ApiError.badRequest(fullNameCheck.message));
    }

    const passwordCheck = validatePassword(body.password);
    if (!passwordCheck.ok) {
      return next(ApiError.badRequest(passwordCheck.message));
    }

    const existingEmail: IUser | null = await User.findOne({
      email: emailCheck.value,
    });
    if (existingEmail) {
      return next(ApiError.badRequest('User with this email already exists'));
    }

    const existingUsername: IUser | null = await User.findOne({
      username: usernameCheck.value,
    });
    if (existingUsername) {
      return next(ApiError.badRequest('User with this username already exists'));
    }

    const newUser: IUser = await User.create({
      username: usernameCheck.value,
      email: emailCheck.value,
      fullName: fullNameCheck.value,
      password: passwordCheck.value,
    });

    const userId = newUser._id.toString();
    const accessToken = generateAccessToken(userId);
    const refreshToken = generateRefreshToken(userId);

    setRefreshCookie(res, refreshToken);

    res.status(201).json({
      success: true,
      token: accessToken,
      accessToken,
      refreshToken,
      user: newUser,
    });
  } catch (error) {
    next(error);
  }
};

export const login = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const body = req.body ?? {};

    const rawIdentifier = body.usernameOrEmail ?? body.email ?? body.username;

    const identifierCheck = validateLoginIdentifier(rawIdentifier);
    if (!identifierCheck.ok) {
      return next(ApiError.badRequest(identifierCheck.message));
    }

    const passwordCheck = validatePassword(body.password);
    if (!passwordCheck.ok) {
      return next(ApiError.badRequest(passwordCheck.message));
    }

    const searchConditions: Record<string, unknown>[] = identifierCheck.isEmail
      ? [{ email: identifierCheck.value }]
      : [
          { username: identifierCheck.value },
          { username: identifierCheck.value.toLowerCase() },
        ];

    const user: IUser | null = await User.findOne({
      $or: searchConditions,
    }).select('+password');
    if (!user) {
      return next(ApiError.badRequest('Invalid credentials'));
    }

    const isPasswordValid = await user.comparePassword(passwordCheck.value);
    if (!isPasswordValid) {
      return next(ApiError.badRequest('Invalid credentials'));
    }

    const userId = user._id.toString();
    const accessToken = generateAccessToken(userId);
    const refreshToken = generateRefreshToken(userId);

    setRefreshCookie(res, refreshToken);

    res.status(200).json({
      success: true,
      token: accessToken,
      accessToken,
      refreshToken,
      user: user.toJSON(),
    });
  } catch (error) {
    next(error);
  }
};

export const refresh = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const token = extractRefreshToken(req);

    if (!token) {
      res.status(401).json({ message: 'Refresh token is missing' });
      return;
    }

    const decoded = jwt.verify(token, getRefreshSecret()) as {
      id?: string;
      type?: string;
    };

    if (!decoded?.id || decoded.type !== 'refresh') {
      res.status(401).json({ message: 'Invalid refresh token' });
      return;
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      res.status(401).json({ message: 'User not found' });
      return;
    }

    const userId = user._id.toString();
    const newAccessToken = generateAccessToken(userId);
    const newRefreshToken = generateRefreshToken(userId);

    setRefreshCookie(res, newRefreshToken);

    res.status(200).json({
      success: true,
      token: newAccessToken,
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    });
  } catch {
    res.status(401).json({ message: 'Invalid or expired refresh token' });
  }
};



