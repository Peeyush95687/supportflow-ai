import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ACTIVE_ORG_COOKIE } from "@/lib/tenant/cookie";

/**
 * GET /api/session/expired: clears a session whose user no longer exists
 * (deleted account, reset database) and sends the visitor to sign in.
 *
 * Without this, the proxy would keep treating the still-valid JWT as signed in
 * and bounce /login back to the app, which bounces back to /login.
 * It only removes cookies, so a cross-site request can do no more than sign
 * someone out.
 */
export async function GET(request: Request) {
  const jar = await cookies();
  const response = NextResponse.redirect(new URL("/login", request.url));
  for (const { name } of jar.getAll()) {
    // Auth.js may split large tokens into chunks: authjs.session-token.0, .1, ...
    if (/^(__Secure-)?authjs\.session-token/.test(name) || name === ACTIVE_ORG_COOKIE) {
      response.cookies.delete(name);
    }
  }
  return response;
}
