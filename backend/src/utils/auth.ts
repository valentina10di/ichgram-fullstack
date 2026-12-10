import { Request } from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';

interface JwtUserPayload {
  id?: string;
  userId?: string;
  _id?: string;
  sub?: string;
}

export const resolveAuthorizedUserId = (req: Request): string | null => {
  const rawId = req.user?.id;
  if (!rawId || typeof rawId !== 'string') {
    return null;
  }

  const trimmed = rawId.trim();
  return mongoose.Types.ObjectId.isValid(trimmed) ? trimmed : null;
};

export const resolveOptionalViewerId = (req: Request): string | null => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  const secret = process.env.JWT_SECRET;
  if (!token || !secret) {
    return null;
  }

  try {
    const decoded = jwt.verify(token, secret) as JwtUserPayload;
    const rawCandidate = decoded.id ?? decoded.userId ?? decoded._id ?? decoded.sub;

    if (!rawCandidate || typeof rawCandidate !== 'string') {
      return null;
    }

    const candidateId = rawCandidate.trim();
    return mongoose.Types.ObjectId.isValid(candidateId) ? candidateId : null;
  } catch {
    return null;
  }
};