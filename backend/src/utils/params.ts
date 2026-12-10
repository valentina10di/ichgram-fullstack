import mongoose from 'mongoose';
import { ApiError } from '../errors/ApiError.js';



export const getStringParam = (value: unknown): string => {
  if (Array.isArray(value)) {
    const firstItem: unknown = value[0];

    if (typeof firstItem === 'string') {
      return firstItem;
    }

    return '';
  }

  if (typeof value === 'string') {
    return value;
  }

  return '';
};

export const parseObjectIdParam = (
  rawParam: unknown,
  invalidMessage = 'Invalid ID format'
): { ok: true; id: string; objectId: mongoose.Types.ObjectId } | { ok: false; error: ApiError } => {
  const id = getStringParam(rawParam).trim();

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return { ok: false, error: ApiError.badRequest(invalidMessage) };
  }

  return {
    ok: true,
    id,
    objectId: new mongoose.Types.ObjectId(id),
  };
};