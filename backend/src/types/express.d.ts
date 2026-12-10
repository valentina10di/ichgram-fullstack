import { Request } from 'express';

declare module 'express' {
  interface Request {
    user?: {
      id: string;
      email?: string;
      username?: string;
      role?: 'user' | 'admin';
      [key: string]: unknown; 
    };
  }
}