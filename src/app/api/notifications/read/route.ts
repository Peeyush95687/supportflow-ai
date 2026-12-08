import { z } from "zod";
import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { markNotificationsRead } from "@/services/notification.service";

const body = z.union([
  z.object({ all: z.literal(true) }),
  z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(100) }),
]);

/** POST /api/notifications/read: { ids } or { all: true } → { unread }. Only ever touches the caller's own notifications. */
export const POST = apiHandler(async (request) => {
  const ctx = await requireTenant();
  const input = await parseJson(request, body);
  return ok(await markNotificationsRead(ctx, "all" in input ? "all" : input.ids));
});
