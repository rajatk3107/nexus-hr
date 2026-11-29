import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

export interface ApiSuccess<T> {
  data: T;
  error: null;
}

export interface ApiError {
  data: null;
  error: {
    message: string;
    code?: string;
    details?: unknown;
  };
}

export function ok<T>(data: T, status: number = 200): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ data, error: null }, { status });
}

export function err(
  message: string,
  status: number = 400,
  code?: string,
  details?: unknown
): NextResponse<ApiError> {
  return NextResponse.json(
    {
      data: null,
      error: {
        message,
        ...(code ? { code } : {}),
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status }
  );
}

export class HttpError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function handleApiError(error: unknown): NextResponse<ApiError> {
  if (error instanceof HttpError) {
    const res = err(error.message, error.status, error.code, error.details);
    const retryAfter = (error.details as { retryAfterSec?: number } | undefined)
      ?.retryAfterSec;
    if (error.status === 429 && retryAfter) {
      res.headers.set('Retry-After', String(retryAfter));
    }
    return res;
  }

  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    return err(
      firstIssue?.message || 'Validation error',
      400,
      'VALIDATION_ERROR',
      error.issues
    );
  }

  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: number }).code === 11000
  ) {
    return err('A record with this unique identifier already exists', 409, 'DUPLICATE_KEY');
  }

  console.error('[API Error]', error);
  const message =
    process.env.NODE_ENV === 'production'
      ? 'Internal server error'
      : error instanceof Error
      ? error.message
      : 'Internal server error';
  return err(message, 500, 'INTERNAL_ERROR');
}
