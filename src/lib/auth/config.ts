import type { NextAuthConfig } from "next-auth";

/**
 * The part of the Auth.js config that is safe to load in `proxy.ts`: no
 * database, no bcrypt. Providers are added in `lib/auth/index.ts`.
 *
 * The proxy only does an optimistic "is there a session cookie?" redirect for
 * page navigation. Real authorization happens on the server for every page,
 * route handler and server action (lib/tenant), so bypassing the proxy grants
 * nothing.
 */
const PUBLIC_PATHS = ["/login", "/signup"];
const PUBLIC_PREFIXES = ["/invite/"];

export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 7 * 24 * 60 * 60 },
  trustHost: true,
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      const isSignedIn = Boolean(auth?.user);
      const isPublic =
        PUBLIC_PATHS.includes(pathname) ||
        PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));

      if (isSignedIn && PUBLIC_PATHS.includes(pathname)) {
        return Response.redirect(new URL("/", request.nextUrl));
      }
      if (!isSignedIn && !isPublic) {
        // Our own redirect (rather than returning false) so callbackUrl is a
        // relative path that safeRedirectPath() accepts after sign-in.
        const login = new URL("/login", request.nextUrl);
        if (pathname !== "/") {
          login.searchParams.set("callbackUrl", pathname + request.nextUrl.search);
        }
        return Response.redirect(login);
      }
      return true;
    },
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
} satisfies NextAuthConfig;
