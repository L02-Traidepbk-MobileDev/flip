import { requireUser } from "@/lib/auth";
import { publicOrigin, route } from "@/lib/http";
import { serializeMyMoment } from "@/features/check-in/serializers";
import { listCurrentMoments } from "@/features/check-in/service";

/**
 * GET /api/v1/checkins/current/moments: the Moments of my current check-in,
 * newest first, each with its own status and expiry (UC-22).
 */
export const GET = route(async (request) => {
  const user = await requireUser(request);
  const rows = await listCurrentMoments(user.userId);
  const origin = publicOrigin(request);
  const now = new Date();
  return Response.json({ data: rows.map((row) => serializeMyMoment(row, origin, now)) });
});
