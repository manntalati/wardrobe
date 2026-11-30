/** An error that maps directly to an HTTP response. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestError extends HttpError {
  constructor(code: string, message: string) {
    super(400, code, message);
  }
}

export class NotFoundError extends HttpError {
  constructor(code: string, message: string) {
    super(404, code, message);
  }
}

export class CategoryNotFoundError extends NotFoundError {
  constructor(categoryId: string) {
    super('category_not_found', `Category "${categoryId}" not found`);
  }
}

export class PayloadTooLargeError extends HttpError {
  constructor(message: string) {
    super(413, 'file_too_large', message);
  }
}

export class UnprocessableError extends HttpError {
  constructor(code: string, message: string) {
    super(422, code, message);
  }
}

/** A dependency (weather service, Claude) failed or isn't set up. */
export class ServiceUnavailableError extends HttpError {
  constructor(code: string, message: string) {
    super(503, code, message);
  }
}

export class UpstreamError extends HttpError {
  constructor(code: string, message: string) {
    super(502, code, message);
  }
}

export class TooManyRequestsError extends HttpError {
  constructor(message: string) {
    super(429, 'rate_limited', message);
  }
}
