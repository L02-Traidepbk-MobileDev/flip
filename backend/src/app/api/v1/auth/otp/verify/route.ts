import { publicOrigin, readJsonObject, route, validationError } from "@/lib/http";
import { parseDisplayName, parsePhone, verifyOtp } from "@/features/auth/service";

/**
 * POST /api/v1/auth/otp/verify  { phone, code, deviceId, displayName? }
 * 200: logged in to the existing account (UC-15).
 * 201: new account created (UC-01); displayName is required in that case.
 * 401 OTP_INVALID / OTP_EXPIRED: wrong, used, or expired code.
 */
export const POST = route(async (request) => {
  const body = await readJsonObject(request);
  const phone = parsePhone(body.phone);
  if (typeof body.code !== "string" || !/^[0-9]{6}$/.test(body.code)) {
    throw validationError([{ field: "code", issue: "phải gồm đúng 6 chữ số" }], "OTP phải gồm đúng 6 chữ số.");
  }
  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  if (deviceId.length === 0 || deviceId.length > 200) {
    throw validationError([{ field: "deviceId", issue: "bắt buộc, tối đa 200 ký tự" }]);
  }
  const displayName = parseDisplayName(body.displayName);

  const result = await verifyOtp({
    phone,
    code: body.code,
    deviceId,
    displayName,
    origin: publicOrigin(request),
  });
  return Response.json(result, { status: result.isNewAccount ? 201 : 200 });
});
