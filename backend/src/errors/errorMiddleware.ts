import { Request, Response, NextFunction } from 'express';
import ApiError from './ApiError.js';

export const errorMiddleware = (
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
 
  if (error instanceof ApiError) {
    res.status(error.statusCode).json({
      message: error.message,
    });
    return;
  }

  if (error instanceof Error && error.name === 'CastError') {
    res.status(400).json({
      message: 'Invalid ID format',
    });
    return;
  }

  if (error instanceof Error) {
    console.error(`Unhandled Error: ${error.message}`);
    res.status(500).json({
      message: error.message || 'Internal Server Error',
    });
    return;
  }

  console.error('Unknown server error:', error);
  res.status(500).json({
    message: 'Unknown server error',
  });
};

export default errorMiddleware;