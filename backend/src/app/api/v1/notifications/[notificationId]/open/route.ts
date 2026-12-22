import { requireUser } from "@/lib/auth";
import { isUuid, notFound, publicOrigin, route } from "@/lib/http";
import { openNotification } from "@/features/notifications/service";

type Context = { params: Promise<{ notificationId: string }> };

/**
 * POST /api/v1/notifications/{notificationId}/open (UC-10)
 * Marks the notification read and returns where to go:
 *   { kind: "moment", moment }               like: a Moment of the person who liked me
 *   { kind: "chat", matchId }                match, message
 *   { kind: "discovery" }                    new_moment
 *   { kind: "expired_moment", expiredMoment, canDiscover }
 * 410 MOMENT_UNAVAILABLE / CONNECTION_CLOSED when the target is gone,
 * 403 when Discovery is not allowed, 404 for someone else's notification.
 */
export const POST = route(async (request, context: Context) => {
  const user = await requireUser(request);
  const { notificationId } = await context.params;
  if (!isUuid(notificationId)) throw notFound();

  const target = await openNotification({
    userId: user.userId,
    restricted: user.restricted,
    notificationId,
    origin: publicOrigin(request),
  });
  return Response.json(target);
});
