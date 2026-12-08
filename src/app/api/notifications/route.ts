import { apiHandler, ok } from "@/lib/api/handler";
import { requireTenant } from "@/lib/tenant/context";
import { listNotifications } from "@/services/notification.service";

/** GET /api/notifications: the caller's latest notifications in the active workspace, plus the unread count. */
export const GET = apiHandler(async () => {
  const ctx = await requireTenant();
  return ok(await listNotifications(ctx));
});
