import { readJsonObject, route, validationError } from "@/lib/http";
import { logout } from "@/features/auth/service";

/**
 * POST /api/v1/auth/logout  { refreshToken }
 * Ends only this device's session (UC-20). Works even if the access token
 * has expired, and returns 204 when the session was already ended.
 * Does not touch the check-in, Moments, Matches or Chat.
 */
export const POST = route(async (request) => {
  const body = await readJsonObject(request);
  if (typeof body.refreshToken !== "string" || body.refreshToken.length === 0) {
    throw validationError([{ field: "refreshToken", issue: "bắt buộc" }]);
  }
  await logout(body.refreshToken);
  return new Response(null, { status: 204 });
});
