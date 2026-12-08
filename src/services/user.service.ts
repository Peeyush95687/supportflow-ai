import "server-only";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { ConflictError } from "@/lib/errors";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { recordAudit } from "./audit.service";
import type { SignupInput } from "@/lib/validation/auth";

const BCRYPT_COST = 12;

// Compared against when the email doesn't exist, so a login for an unknown
// email takes as long as one for a real account (no user enumeration by timing).
// Computed lazily so it doesn't slow down every serverless cold start.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= bcrypt.hash("supportflow-timing-equaliser", BCRYPT_COST));

export async function registerUser(input: SignupInput, ipAddress: string | null) {
  await enforceRateLimit(`signup:${ipAddress ?? "unknown"}`, RATE_LIMITS.signup);

  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) throw new ConflictError("An account with this email already exists. Sign in instead.");

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { name: input.name, email: input.email, passwordHash },
      select: { id: true, email: true, name: true },
    });
    await recordAudit(tx, {
      organizationId: null,
      actorId: user.id,
      action: "user.registered",
      entityType: "User",
      entityId: user.id,
    });
    return user;
  });
}

/** Returns the user when the password matches, otherwise null. Rate-limited per email. */
export async function verifyCredentials(email: string, password: string) {
  await enforceRateLimit(`login:${email}`, RATE_LIMITS.login);

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, name: true, passwordHash: true },
  });
  const valid = await bcrypt.compare(password, user?.passwordHash ?? (await getDummyHash()));
  if (!user || !valid) return null;

  return { id: user.id, email: user.email, name: user.name };
}
