import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { cancelCheckin, getCheckinStatus } from "@/features/check-in/service";

/**
 * GET /api/v1/checkins/current: current check-in, restriction and Discovery access.
 * `checkin` is null when there is no check-in, or when none of its Moments is
 * still valid (UC-22: that is the same as having no check-in).
 */
export const GET = route(async (request) => {
  const user = await requireUser(request);
  return Response.json(await getCheckinStatus(user.userId));
});

/** DELETE /api/v1/checkins/current: cancel the current check-in (UC-04). */
export const DELETE = route(async (request) => {
  const user = await requireUser(request);
  await cancelCheckin(user.userId);
  return new Response(null, { status: 204 });
});
