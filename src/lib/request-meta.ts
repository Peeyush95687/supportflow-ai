import "server-only";
import { headers } from "next/headers";

export type RequestMeta = { ipAddress: string | null; userAgent: string | null };

/**
 * Client IP and user agent for audit logs and rate-limit keys.
 * On Vercel, x-forwarded-for is set by the platform; the first entry is the client.
 */
export async function getRequestMeta(): Promise<RequestMeta> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ipAddress: forwarded || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
  };
}
