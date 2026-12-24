import { isProduction } from "./env";

/**
 * Sends the login code by SMS through eSMS (https://developers.esms.vn).
 *
 * With ESMS_API_KEY and ESMS_SECRET_KEY set, the code is sent as a CSKH
 * brandname SMS. Without them, development prints the code in the backend
 * terminal and production refuses to start a login. If sending fails this
 * throws, so the request returns 500 and the OTP is rolled back.
 *
 * Environment (backend/.env.local):
 *   ESMS_API_KEY, ESMS_SECRET_KEY  credentials from the eSMS dashboard
 *   ESMS_SMS_TYPE=8                send from an eSMS fixed number, no brandname needed
 *                                  (default 2: brandname CSKH SMS)
 *   ESMS_BRANDNAME                 registered brandname for type 2 (default: eSMS test brandname)
 *   ESMS_OTP_TEMPLATE              message text; {code} is replaced by the OTP. It must
 *                                  match a template registered for the brandname exactly.
 *   ESMS_SANDBOX=1                 eSMS test mode: checks the request, sends nothing, costs nothing
 */

const ESMS_SEND_URL = "https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/";

/** eSMS's shared test brandname and the only content it accepts (CODE is up to 8 characters). */
const TEST_BRANDNAME = "Baotrixemay";
const TEST_TEMPLATE = "{code} la ma xac minh dang ky Baotrixemay cua ban";
/** Default text for fixed-number SMS (ESMS_SMS_TYPE=8). "ma" next to the digits helps keyboard autofill. */
const FIXED_NUMBER_TEMPLATE = "Flip: ma xac thuc cua ban la {code}. Khong chia se ma nay.";

const SEND_TIMEOUT_MS = 10_000;

type EsmsResponse = { CodeResult?: string; SMSID?: string; ErrorMessage?: string };

export async function sendOtpSms(phone: string, code: string): Promise<void> {
  const apiKey = process.env.ESMS_API_KEY?.trim();
  const secretKey = process.env.ESMS_SECRET_KEY?.trim();

  if (!apiKey || !secretKey) {
    if (isProduction()) {
      throw new Error("ESMS_API_KEY and ESMS_SECRET_KEY must be set to send the OTP in production");
    }
    console.info(`[dev OTP] ${phone} -> ${code}`);
    return;
  }

  // "8" sends from an eSMS fixed number and needs no brandname; "2" is a brandname CSKH SMS.
  const fixedNumber = process.env.ESMS_SMS_TYPE?.trim() === "8";
  const brandname = process.env.ESMS_BRANDNAME?.trim() || TEST_BRANDNAME;
  const template =
    process.env.ESMS_OTP_TEMPLATE?.trim() || (fixedNumber ? FIXED_NUMBER_TEMPLATE : TEST_TEMPLATE);
  const sandbox = process.env.ESMS_SANDBOX === "1";

  const response = await fetch(ESMS_SEND_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ApiKey: apiKey,
      SecretKey: secretKey,
      Phone: toLocalPhone(phone),
      Content: template.replaceAll("{code}", code),
      ...(fixedNumber ? { SmsType: "8" } : { Brandname: brandname, SmsType: "2" }),
      IsUnicode: "0",
      Sandbox: sandbox ? "1" : "0",
    }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });

  const result = (await response.json().catch(() => ({}))) as EsmsResponse;
  // 100 only means eSMS accepted the request, not that the phone received it.
  if (!response.ok || result.CodeResult !== "100") {
    throw new Error(
      `eSMS refused the OTP SMS: HTTP ${response.status}, CodeResult ${result.CodeResult ?? "?"}` +
        (result.ErrorMessage ? ` (${result.ErrorMessage})` : ""),
    );
  }

  if (!isProduction()) {
    console.info(`[eSMS${sandbox ? " sandbox" : ""}] OTP sent to ${phone}, SMSID ${result.SMSID ?? "?"}`);
    if (sandbox) console.info(`[dev OTP] ${phone} -> ${code}`);
  }
}

/** eSMS expects the domestic form: +84901234567 becomes 0901234567. */
function toLocalPhone(phone: string): string {
  return phone.startsWith("+84") ? `0${phone.slice(3)}` : phone;
}
