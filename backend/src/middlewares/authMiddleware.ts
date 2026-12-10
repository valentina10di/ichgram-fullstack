
import { Request, Response, NextFunction } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { ApiError } from '../errors/ApiError.js';


interface DecodedTokenPayload extends JwtPayload {
  id?: string;
  userId?: string;
  _id?: string;
}

const authMiddleware = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  try {
    const authHeader: string | undefined = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(ApiError.unauthorized('Authorization token is missing'));
    }

    const tokenParts: string[] = authHeader.split(' ');
    const token: string | undefined = tokenParts[1];

  
    if (!token) {
      return next(ApiError.unauthorized('Authorization token is missing'));
    }

    const secret: string = process.env.JWT_SECRET || '';

    if (!secret) {
      return next(ApiError.internal('JWT_SECRET is not configured'));
    }

    const decoded = jwt.verify(token, secret);

    if (typeof decoded !== 'object' || decoded === null) {
      return next(ApiError.unauthorized('Invalid token payload'));
    }

    const payload: DecodedTokenPayload = decoded as DecodedTokenPayload;

    let extractedUserId: string = '';

    if (typeof payload.id === 'string') {
      extractedUserId = payload.id;
    } else if (typeof payload.userId === 'string') {
      extractedUserId = payload.userId;
    } else if (typeof payload._id === 'string') {
      extractedUserId = payload._id;
    }

    if (!extractedUserId) {
      return next(ApiError.unauthorized('User ID is missing in token'));
    }

    req.user = {
      id: extractedUserId,
    };

    next();
  } catch (error) {
    // Если jwt.verify выбросил ошибку (токен просрочен или подделан) — возвращаем 401
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      return next(ApiError.unauthorized('Invalid or expired token'));
    }

    next(error);
  }
};

export default authMiddleware;