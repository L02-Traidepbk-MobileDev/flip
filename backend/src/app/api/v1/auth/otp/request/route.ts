import { readJsonObject, route } from "@/lib/http";
import { parseDisplayName, parsePhone, requestOtp } from "@/features/auth/service";

/**
 * POST /api/v1/auth/otp/request  { phone, displayName? }
 * Sends a 6-digit code (UC-01 steps 2-3, UC-15 steps 1-2). The same 202
 * answer is returned whether or not the phone has an account. When
 * registering, send displayName too so it is checked before the code is sent.
 * In development the code is printed in the backend terminal.
 */
export const POST = route(async (request) => {
  const body = await readJsonObject(request);
  const phone = parsePhone(body.phone);
  parseDisplayName(body.displayName);
  return Response.json(await requestOtp(phone), { status: 202 });
});
