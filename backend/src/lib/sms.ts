import { isProduction } from "./env";

/**
 * Sends the login code by SMS.
 *
 * No SMS provider is set up yet. Outside production the code is printed in
 * the backend terminal so you can log in while testing. To go live, call a
 * provider here (e.g. Twilio, eSMS, Stringee) and throw if it fails, so the
 * request returns 500 and no OTP is kept.
 */
export async function sendOtpSms(phone: string, code: string): Promise<void> {
  if (isProduction()) {
    throw new Error("No SMS provider is configured: cannot send the OTP in production");
  }
  console.info(`[dev OTP] ${phone} -> ${code}`);
}
