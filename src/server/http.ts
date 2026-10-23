import type { NextFunction, Request, Response } from 'express';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly detail?: unknown,
  ) {
    super(message);
  }
}

export function badRequest(message: string, detail?: unknown): HttpError {
  return new HttpError(400, message, detail);
}

export function notFound(message = 'not found'): HttpError {
  return new HttpError(404, message);
}

export function conflict(message: string, detail?: unknown): HttpError {
  return new HttpError(409, message, detail);
}

type Handler = (req: Request, res: Response) => Promise<void> | void;

/** Keeps route bodies free of try/catch while still returning useful errors. */
export function wrap(handler: Handler) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await handler(req, res);
    } catch (error) {
      next(error);
    }
  };
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message, detail: error.detail ?? null });
    return;
  }
  const message = error instanceof Error ? error.message : 'unexpected server error';
  // Deliberately no stack traces or environment values in the response body.
  console.error('[pmw] unhandled error:', message);
  res.status(500).json({ error: message });
}

export function requireString(body: unknown, field: string, options: { max?: number; allowEmpty?: boolean } = {}): string {
  const value = (body as Record<string, unknown> | null)?.[field];
  if (typeof value !== 'string') throw badRequest(`"${field}" must be a string`);
  const trimmed = value.trim();
  if (!options.allowEmpty && trimmed === '') throw badRequest(`"${field}" is required`);
  if (options.max && value.length > options.max) {
    throw badRequest(`"${field}" exceeds the maximum of ${options.max} characters`);
  }
  return value;
}

export function optionalString(body: unknown, field: string, fallback = ''): string {
  const value = (body as Record<string, unknown> | null)?.[field];
  return typeof value === 'string' ? value : fallback;
}

export function optionalStringArray(body: unknown, field: string): string[] | undefined {
  const value = (body as Record<string, unknown> | null)?.[field];
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    throw badRequest(`"${field}" must be an array of strings`);
  }
  return value as string[];
}

export function optionalBool(body: unknown, field: string): boolean | undefined {
  const value = (body as Record<string, unknown> | null)?.[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') throw badRequest(`"${field}" must be a boolean`);
  return value;
}

export function enumValue<T extends readonly string[]>(
  body: unknown,
  field: string,
  allowed: T,
  fallback?: T[number],
): T[number] {
  const value = (body as Record<string, unknown> | null)?.[field];
  if (value === undefined || value === null) {
    if (fallback !== undefined) return fallback;
    throw badRequest(`"${field}" is required`);
  }
  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw badRequest(`"${field}" must be one of: ${allowed.join(', ')}`);
  }
  return value as T[number];
}

/** Express 5 types route params loosely; this narrows to the single string we expect. */
export function param(req: Request, name: string): string {
  const value = (req.params as Record<string, unknown>)[name];
  if (typeof value === 'string' && value !== '') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  throw badRequest(`route parameter "${name}" is missing`);
}
