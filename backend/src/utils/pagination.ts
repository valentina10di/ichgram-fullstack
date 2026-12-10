import { ApiError } from '../errors/ApiError.js';

interface PaginationOptions {
  defaultPage?: number;
  defaultLimit?: number;
  maxLimit?: number;
}

export const parsePaginationParams = (
  rawPage: unknown,
  rawLimit: unknown,
  options: PaginationOptions = {}
): { ok: true; page: number; limit: number; skip: number } | { ok: false; error: ApiError } => {
  const defaultPage = options.defaultPage ?? 1;
  const defaultLimit = options.defaultLimit ?? 20;
  const maxLimit = options.maxLimit ?? 100;

  let page = defaultPage;
  let limit = defaultLimit;

  if (rawPage !== undefined) {
    const parsedPage = Number(rawPage);
    if (!Number.isInteger(parsedPage) || parsedPage < 1) {
      return {
        ok: false,
        error: ApiError.badRequest('Query parameter "page" must be a positive integer'),
      };
    }
    page = parsedPage;
  }

  if (rawLimit !== undefined) {
    const parsedLimit = Number(rawLimit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > maxLimit) {
      return {
        ok: false,
        error: ApiError.badRequest(
          `Query parameter "limit" must be an integer between 1 and ${maxLimit}`
        ),
      };
    }
    limit = parsedLimit;
  }

  const skip = (page - 1) * limit;
  return { ok: true, page, limit, skip };
};