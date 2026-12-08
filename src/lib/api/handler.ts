import "server-only";
import { connection } from "next/server";
import { z } from "zod";
import {
  AppError,
  BadRequestError,
  ForbiddenError,
  RateLimitError,
  ValidationError,
} from "@/lib/errors";

/** Error body shape for every API route: { error: { code, message, details? } } */
export function errorResponse(error: unknown): Response {
  if (error instanceof z.ZodError) {
    error = new ValidationError("Some fields are invalid.", z.flattenError(error));
  }

  if (error instanceof AppError) {
    const headers: HeadersInit = {};
    if (error instanceof RateLimitError) {
      headers["Retry-After"] = String(error.retryAfterSeconds);
    }
    return Response.json(
      { error: { code: error.code, message: error.message, details: error.details } },
      { status: error.status, headers },
    );
  }

  // Unexpected: log server-side, return nothing that could leak internals.
  console.error("[api] unhandled error", error);
  return Response.json(
    { error: { code: "INTERNAL_ERROR", message: "Something went wrong." } },
    { status: 500 },
  );
}

/**
 * Wraps a route handler so thrown errors become consistent JSON responses.
 * `connection()` marks every API route as request-time: with Cache Components
 * on, GET handlers would otherwise be prerendered at build time.
 */
export function apiHandler<Ctx>(
  handler: (request: Request, context: Ctx) => Promise<Response>,
) {
  return async (request: Request, context: Ctx): Promise<Response> => {
    await connection();
    try {
      return await handler(request, context);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/**
 * Parses and validates a JSON body. Requiring `application/json` also means a
 * cross-site HTML form cannot submit to these routes (CSRF defence, alongside
 * the SameSite=Lax session cookie).
 */
export async function parseJson<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.infer<T>> {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    throw new BadRequestError("Expected an application/json body.");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new BadRequestError("Request body is not valid JSON.");
  }
  return schema.parse(body);
}

/**
 * File uploads can't require a JSON content type, so they check the Origin
 * header instead: browsers always send it on cross-site POSTs. Requests with
 * no Origin (curl, server-to-server) carry no ambient cookies to abuse.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ForbiddenError("Cross-site request blocked.");
  }
  if (originHost !== host) throw new ForbiddenError("Cross-site request blocked.");
}

export function ok<T>(data: T, init?: ResponseInit): Response {
  return Response.json({ data }, init);
}
