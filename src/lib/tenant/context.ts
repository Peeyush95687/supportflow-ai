import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";
import { can, isStaff, type Permission } from "@/lib/auth/permissions";
import { ForbiddenError, NoOrganizationError, UnauthorizedError } from "@/lib/errors";
import { ACTIVE_ORG_COOKIE } from "./cookie";

/**
 * Tenant resolution — the only place an organizationId comes from.
 *
 * The active workspace is a *preference* stored in a cookie. It is never
 * trusted: it is only honoured if the signed-in user has a Membership row for
 * that organization. Roles are read from the database on every request, so a
 * demotion or removal takes effect immediately, not when a token expires.
 */
export { ACTIVE_ORG_COOKIE };

export type WorkspaceSummary = {
  organizationId: string;
  name: string;
  slug: string;
  brandColor: string | null;
  role: Role;
};

export type TenantContext = {
  user: SessionUser;
  userId: string;
  organizationId: string;
  role: Role;
  organization: { id: string; name: string; slug: string; brandColor: string | null };
  workspaces: WorkspaceSummary[];
};

type Resolution =
  | { status: "signed-out" }
  | { status: "no-workspace"; user: SessionUser }
  | { status: "ok"; context: TenantContext };

export const resolveTenant = cache(async (): Promise<Resolution> => {
  const user = await getSessionUser();
  if (!user) return { status: "signed-out" };

  const memberships = await prisma.membership.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: {
      role: true,
      organization: { select: { id: true, name: true, slug: true, brandColor: true } },
    },
  });
  if (memberships.length === 0) return { status: "no-workspace", user };

  const preferred = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  const active = memberships.find((m) => m.organization.id === preferred) ?? memberships[0];

  return {
    status: "ok",
    context: {
      user,
      userId: user.id,
      organizationId: active.organization.id,
      role: active.role,
      organization: active.organization,
      workspaces: memberships.map((m) => ({
        organizationId: m.organization.id,
        name: m.organization.name,
        slug: m.organization.slug,
        brandColor: m.organization.brandColor,
        role: m.role,
      })),
    },
  };
});

/** For route handlers and server actions: throws 401/403 AppErrors. */
export async function requireTenant(permission?: Permission): Promise<TenantContext> {
  const result = await resolveTenant();
  if (result.status === "signed-out") throw new UnauthorizedError();
  if (result.status === "no-workspace") throw new NoOrganizationError();
  if (permission && !can(result.context.role, permission)) throw new ForbiddenError();
  return result.context;
}

/** For server-rendered pages: redirects instead of throwing. */
export async function requireTenantPage(
  options: { permission?: Permission; staffOnly?: boolean } = {},
): Promise<TenantContext> {
  const result = await resolveTenant();
  if (result.status === "signed-out") redirect(SESSION_EXPIRED_PATH);
  if (result.status === "no-workspace") redirect("/onboarding");

  const { context } = result;
  if (options.staffOnly && !isStaff(context.role)) redirect("/support");
  if (options.permission && !can(context.role, options.permission)) {
    redirect(homePathFor(context.role));
  }
  return context;
}

/** For pages that need a signed-in user but not necessarily a workspace. */
export async function requireUserPage(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(SESSION_EXPIRED_PATH);
  return user;
}

export function homePathFor(role: Role): string {
  return isStaff(role) ? "/dashboard" : "/support";
}

export async function setActiveOrganizationCookie(organizationId: string) {
  (await cookies()).set(ACTIVE_ORG_COOKIE, organizationId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

/**
 * Where pages send a request with no usable session. The proxy has already
 * sent visitors without any token to /login, so reaching this means the token
 * names a user who no longer exists: clear it, then sign in.
 */
export const SESSION_EXPIRED_PATH = "/api/session/expired";
