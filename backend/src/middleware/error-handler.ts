import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { AiError } from '../ai/types.js';
import {
  BadRequestError,
  HttpError,
  NotFoundError,
  PayloadTooLargeError,
  ServiceUnavailableError,
  UpstreamError,
} from '../errors.js';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new NotFoundError('route_not_found', `No route for ${req.method} ${req.path}`));
};

export function errorHandler(options: { maxUploadBytes: number }): ErrorRequestHandler {
  return (rawErr, req, res, next) => {
    if (res.headersSent) return next(rawErr);

    const err = toHttpError(rawErr, options.maxUploadBytes);
    if (err) {
      if (err.status >= 500) req.log?.error({ err: rawErr }, err.message);
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }

    req.log?.error({ err: rawErr }, 'unhandled error');
    res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong' } });
  };
}

function toHttpError(err: unknown, maxUploadBytes: number): HttpError | null {
  if (err instanceof HttpError) return err;

  if (err instanceof AiError) {
    // Auth and rate-limit problems are on our side and temporary; the rest are bad upstream responses.
    return err.code === 'ai_auth_failed' || err.code === 'ai_rate_limited'
      ? new ServiceUnavailableError(err.code, err.message)
      : new UpstreamError(err.code, err.message);
  }

  if (err instanceof multer.MulterError) {
    switch (err.code) {
      case 'LIMIT_FILE_SIZE':
        return new PayloadTooLargeError(`file must be at most ${formatBytes(maxUploadBytes)}`);
      case 'LIMIT_UNEXPECTED_FILE':
      case 'LIMIT_FILE_COUNT':
        return new BadRequestError('unexpected_file_field', 'Send exactly one file, in the "file" field');
      default:
        return new BadRequestError('invalid_upload', err.message);
    }
  }

  // Malformed multipart bodies (busboy) and JSON parse errors from body parsers.
  if (err instanceof Error && isClientBodyError(err)) {
    return new BadRequestError('invalid_request_body', err.message);
  }

  return null;
}

function isClientBodyError(err: Error & { status?: number; type?: string }): boolean {
  if (err.type === 'entity.parse.failed') return true;
  return /^(Multipart|Malformed part header|Unexpected end of form|Unexpected end of multipart data)/.test(
    err.message,
  );
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${+(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${+(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} bytes`;
}
