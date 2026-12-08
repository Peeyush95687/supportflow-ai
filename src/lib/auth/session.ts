import "server-only";
import { cache } from "react";
import { auth } from "./index";
import { prisma } from "@/lib/db/prisma";

export type SessionUser = { id: string; email: string; name: string };

/**
 * The signed-in user, loaded fresh from the database once per request.
 * The JWT only proves identity; a deleted user's still-valid token resolves
 * to null here, so access ends immediately.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  return prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, name: true },
  });
});
