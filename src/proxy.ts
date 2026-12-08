import NextAuth from "next-auth";
import { NextResponse, type NextFetchEvent, type NextMiddleware, type NextRequest } from "next/server";
import { authConfig } from "@/lib/auth/config";

/**
 * Optimistic page guard: redirects signed-out visitors to /login and
 * signed-in visitors away from /login and /signup (see authConfig.authorized).
 * It is a UX layer only — every page, route handler and server action
 * re-checks the session and tenant membership on the server.
 */
const { auth } = NextAuth(authConfig);
// Typed explicitly: TypeScript otherwise resolves the route-handler overload of auth().
const guard: NextMiddleware = auth(() => NextResponse.next()) as unknown as NextMiddleware;

// Next.js 16 requires a statically visible function export named `proxy`.
export function proxy(request: NextRequest, event: NextFetchEvent) {
  return guard(request, event);
}

export const config = {
  // Skip API routes (they answer 401 JSON themselves), Next internals and static files.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)"],
};
