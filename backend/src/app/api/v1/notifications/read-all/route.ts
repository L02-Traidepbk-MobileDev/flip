import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { markAllRead } from "@/features/notifications/service";

/**
 * POST /api/v1/notifications/read-all (UC-10)
 * Marks all my unread notifications read, without opening them, so no access
 * check is needed. Safe to repeat: a second call marks nothing.
 * 200 { markedRead, unreadCount: 0 }
 */
export const POST = route(async (request) => {
  const user = await requireUser(request);
  const markedRead = await markAllRead(user.userId);
  return Response.json({ markedRead, unreadCount: 0 });
});
