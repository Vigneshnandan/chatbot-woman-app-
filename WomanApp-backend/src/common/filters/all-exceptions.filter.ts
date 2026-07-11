import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { REQUEST_ID_PROP } from '../constants';

/** Default machine-readable code for each HTTP status we commonly emit. */
const STATUS_CODE_MAP: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_ERROR',
};

interface NormalizedError {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

/**
 * Global exception filter — the single funnel through which every error leaves
 * the API, guaranteeing the `{ code, message, details }` envelope contract.
 *
 * Also the last line of defense for privacy: unexpected (non-HttpException)
 * errors are logged server-side with their stack but NEVER leak their message
 * or any payload to the client — the response is a generic INTERNAL_ERROR.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const normalized = this.normalize(exception);
    const requestId = String(
      (request as Request & Record<string, unknown>)[REQUEST_ID_PROP] ?? '',
    );

    if (normalized.status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      // Full detail server-side only.
      this.logger.error(
        `Unhandled error on ${request.method} ${request.url} [${requestId}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(normalized.status).json({
      error: {
        code: normalized.code,
        message: normalized.message,
        details: normalized.details,
      },
      timestamp: new Date().toISOString(),
      path: request.url,
      requestId,
    });
  }

  private normalize(exception: unknown): NormalizedError {
    if (exception instanceof ThrottlerException) {
      return {
        status: HttpStatus.TOO_MANY_REQUESTS,
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please slow down and try again shortly.',
      };
    }

    if (exception instanceof HttpException) {
      return this.fromHttpException(exception);
    }

    // Anything else is an unexpected server fault — opaque to the client.
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred. Please try again later.',
    };
  }

  private fromHttpException(exception: HttpException): NormalizedError {
    const status = exception.getStatus();
    const payload = exception.getResponse();
    const fallbackCode = STATUS_CODE_MAP[status] ?? 'ERROR';

    // Nest built-ins return a string; ValidationPipe/custom throws return an
    // object like { statusCode, message, error } or { message: string[] }.
    if (typeof payload === 'string') {
      return { status, code: fallbackCode, message: payload };
    }

    const obj = payload as Record<string, unknown>;
    const rawMessage = obj.message;

    // ValidationPipe emits `message: string[]` — surface it under `details`.
    if (Array.isArray(rawMessage)) {
      return {
        status,
        code: 'VALIDATION_ERROR',
        message: 'One or more fields are invalid.',
        details: { errors: rawMessage },
      };
    }

    return {
      status,
      code: typeof obj.code === 'string' ? obj.code : fallbackCode,
      message:
        typeof rawMessage === 'string'
          ? rawMessage
          : exception.message || 'Request failed.',
      details: obj.details,
    };
  }
}
