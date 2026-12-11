import { readJsonObject, route, validationError } from "@/lib/http";
import { refreshSession } from "@/features/auth/service";

/**
 * POST /api/v1/auth/refresh  { refreshToken }
 * Returns a new token pair. The old refresh token stops working (rotation);
 * using it again ends the session. 401 REFRESH_TOKEN_EXPIRED after 14 days
 * without a refresh, 401 REFRESH_TOKEN_INVALID otherwise.
 */
export const POST = route(async (request) => {
  const body = await readJsonObject(request);
  if (typeof body.refreshToken !== "string" || body.refreshToken.length === 0) {
    throw validationError([{ field: "refreshToken", issue: "bắt buộc" }]);
  }
  return Response.json(await refreshSession(body.refreshToken));
});
