/**
 * Domain errors. Services throw these; route handlers and server actions
 * translate them into HTTP responses or form messages. Anything that is not an
 * AppError is treated as an unexpected 500 and its details are never sent to
 * the client.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Sign in to continue.") {
    super(401, "UNAUTHORIZED", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You don't have permission to do that.") {
    super(403, "FORBIDDEN", message);
  }
}

export class NoOrganizationError extends AppError {
  constructor() {
    super(403, "NO_ORGANIZATION", "Create or join a workspace first.");
  }
}

/**
 * Also used when a record exists but belongs to another tenant: answering 403
 * there would confirm that the ID is real.
 */
export class NotFoundError extends AppError {
  constructor(entity = "Resource") {
    super(404, "NOT_FOUND", `${entity} not found.`);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, "CONFLICT", message);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(422, "VALIDATION_ERROR", message, details);
  }
}

export class BadRequestError extends AppError {
  constructor(message: string) {
    super(400, "BAD_REQUEST", message);
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message: string) {
    super(503, "SERVICE_UNAVAILABLE", message);
  }
}

export class RateLimitError extends AppError {
  constructor(public readonly retryAfterSeconds: number) {
    super(429, "RATE_LIMITED", "Too many attempts. Try again in a few minutes.");
  }
}
