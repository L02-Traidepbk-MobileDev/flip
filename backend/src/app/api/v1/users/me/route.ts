import { requireUser } from "@/lib/auth";
import { route } from "@/lib/http";
import { getMe } from "@/features/auth/service";

/** GET /api/v1/users/me: the signed-in user's profile. */
export const GET = route(async (request) => {
  const user = await requireUser(request);
  return Response.json(await getMe(user.userId));
});
