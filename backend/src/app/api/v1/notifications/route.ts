import { requireUser } from "@/lib/auth";
import { decodeCursor, encodeCursor, parseLimit, route } from "@/lib/http";
import {
  countUnread,
  createExpiredMomentNotifications,
  listNotifications,
  type NotificationCursor,
} from "@/features/notifications/service";

const isCursor = (v: unknown): v is NotificationCursor =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as NotificationCursor).t === "string" &&
  !Number.isNaN(Date.parse((v as NotificationCursor).t)) &&
  typeof (v as NotificationCursor).id === "string" &&
  /^[0-9a-f-]{36}$/i.test((v as NotificationCursor).id);

/**
 * GET /api/v1/notifications: in-app notifications, newest first (UC-10).
 * 200 with `data: []` when there are none. `unreadCount` is for a badge.
 */
export const GET = route(async (request) => {
  const user = await requireUser(request);
  const params = request.nextUrl.searchParams;
  const limit = parseLimit(params);
  const cursor = decodeCursor(params.get("cursor"), isCursor);

  // Moments that expired since the last load get their notification first (first page only).
  if (!cursor) await createExpiredMomentNotifications(user.userId);

  const [result, unreadCount] = await Promise.all([
    listNotifications({ userId: user.userId, limit, cursor }),
    countUnread(user.userId),
  ]);
  return Response.json({
    data: result.data,
    page: { limit, hasMore: result.hasMore, nextCursor: result.next ? encodeCursor(result.next) : null },
    unreadCount,
  });
});
