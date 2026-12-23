import { publicOrigin, readJsonObject, route, validationError } from "@/lib/http";
import { verifyFacebookAccessToken } from "@/lib/facebook";
import { verifyGoogleIdToken } from "@/lib/google";
import { parseDisplayName, socialSignIn, type SocialIdentity } from "@/features/auth/service";

function requiredString(body: Record<string, unknown>, field: string): string {
  const value = body[field];
  if (typeof value !== "string" || value.length === 0) {
    throw validationError([{ field, issue: "bắt buộc" }]);
  }
  return value;
}

/**
 * POST /api/v1/auth/social
 *   { provider: "google", idToken, deviceId, displayName? }
 *   { provider: "facebook", accessToken, deviceId, displayName? }
 * 200: logged in to the account linked to this provider account (UC-15).
 * 201: new account created (UC-01). The nickname defaults to the profile name.
 * 401 UNAUTHENTICATED: the token is invalid, expired or for another app.
 * Apple is in the contract but not supported yet (422).
 */
export const POST = route(async (request) => {
  const body = await readJsonObject(request);
  if (body.provider !== "google" && body.provider !== "facebook") {
    throw validationError([{ field: "provider", issue: "hiện hỗ trợ google hoặc facebook" }]);
  }
  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  if (deviceId.length === 0 || deviceId.length > 200) {
    throw validationError([{ field: "deviceId", issue: "bắt buộc, tối đa 200 ký tự" }]);
  }
  const displayName = parseDisplayName(body.displayName);

  let identity: SocialIdentity;
  if (body.provider === "google") {
    const google = await verifyGoogleIdToken(requiredString(body, "idToken"));
    identity = { provider: "GOOGLE", ...google };
  } else {
    const facebook = await verifyFacebookAccessToken(requiredString(body, "accessToken"));
    identity = { provider: "FACEBOOK", ...facebook, email: null };
  }

  const result = await socialSignIn({ identity, deviceId, displayName, origin: publicOrigin(request) });
  return Response.json(result, { status: result.isNewAccount ? 201 : 200 });
});
