import { apiHandler, ok } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { getUpdateCursor } from "@/services/notification.service";

/**
 * GET /api/updates → { cursor, unread }. The cursor changes whenever a ticket,
 * message or notification the caller can see changes; clients poll it and
 * refresh only when it moves. Swappable for server-sent events or a pub/sub
 * service later without changing the pages.
 */
export const GET = apiHandler(async () => {
  const ctx = await requireTenant();
  return ok(await getUpdateCursor(ctx), { headers: { "Cache-Control": "no-store" } });
});
