import { requireUser } from "@/lib/auth";
import { isUuid, notFound, route } from "@/lib/http";
import { deleteMoment } from "@/features/check-in/service";

type Context = { params: Promise<{ momentId: string }> };

/**
 * DELETE /api/v1/moments/{momentId}: delete one of my Moments (UC-06).
 * Returns the current check-in, or `checkin: null` when that was the last
 * valid Moment and the check-in ended.
 */
export const DELETE = route(async (request, context: Context) => {
  const user = await requireUser(request);
  const { momentId } = await context.params;
  if (!isUuid(momentId)) throw notFound();
  return Response.json(await deleteMoment(user.userId, momentId));
});
