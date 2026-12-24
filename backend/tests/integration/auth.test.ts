/**
 * Đăng ký, đăng nhập, giữ phiên và đăng xuất (UC-01, UC-15, UC-17, UC-20).
 * Test case QA: TC-001, TC-002, TC-003, TC-004, TC-005, TC-008.
 */
jest.mock("@/lib/database", () => require("./helpers/db").fakeDatabaseModule());

const sentCodes: Record<string, string> = {};
jest.mock("@/lib/sms", () => ({
  sendOtpSms: jest.fn(async (phone: string, code: string) => {
    sentCodes[phone] = code;
  }),
}));
jest.mock("@/lib/google", () => ({ verifyGoogleIdToken: jest.fn() }));
jest.mock("@/lib/facebook", () => ({ verifyFacebookAccessToken: jest.fn() }));

import { ApiError } from "@/lib/http";
import { verifyGoogleIdToken } from "@/lib/google";
import { verifyFacebookAccessToken } from "@/lib/facebook";
import { sendOtpSms } from "@/lib/sms";
import { POST as requestOtp } from "@/app/api/v1/auth/otp/request/route";
import { POST as verifyOtp } from "@/app/api/v1/auth/otp/verify/route";
import { POST as social } from "@/app/api/v1/auth/social/route";
import { POST as refresh } from "@/app/api/v1/auth/refresh/route";
import { POST as logout } from "@/app/api/v1/auth/logout/route";
import { GET as getMe } from "@/app/api/v1/users/me/route";
import { call } from "./helpers/api";
import { resetDb, sql, startDb, stopDb } from "./helpers/db";

const PHONE = "+84901234567";
const DEVICE = "device-1";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
  await resetDb();
  jest.clearAllMocks();
});

async function sendCode(phone = PHONE, displayName?: string) {
  const res = await call(requestOtp, "POST", "/api/v1/auth/otp/request", { json: { phone, displayName } });
  expect(res.status).toBe(202);
  return sentCodes[phone];
}

async function register(phone = PHONE, displayName = "AnTest", deviceId = DEVICE) {
  const code = await sendCode(phone, displayName);
  return call(verifyOtp, "POST", "/api/v1/auth/otp/verify", { json: { phone, code, deviceId, displayName } });
}

/** Lets the latest OTP of `phone` be resent, as if 30 s had passed. */
async function age(phone: string, seconds: number) {
  await sql(
    `UPDATE otp_codes SET created_at = created_at - make_interval(secs => $2),
                          expires_at = expires_at - make_interval(secs => $2) WHERE phone = $1`,
    [phone, seconds],
  );
}

describe("UC-01 đăng ký bằng OTP (TC-001, TC-002)", () => {
  it("tạo đúng một tài khoản và một phiên khi OTP đúng", async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body.isNewAccount).toBe(true);
    expect(res.body.user.displayName).toBe("AnTest");
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.expiresIn).toBe(900);

    const users = await sql("SELECT 1 FROM users WHERE phone = $1", [PHONE]);
    const sessions = await sql("SELECT 1 FROM sessions WHERE revoked_at IS NULL");
    expect(users).toHaveLength(1);
    expect(sessions).toHaveLength(1);
  });

  it("không gửi OTP khi số điện thoại hoặc biệt danh sai", async () => {
    const badPhone = await call(requestOtp, "POST", "/api/v1/auth/otp/request", { json: { phone: "0901234567" } });
    expect(badPhone.status).toBe(422);
    expect(badPhone.body.details[0].field).toBe("phone");

    const badName = await call(requestOtp, "POST", "/api/v1/auth/otp/request", {
      json: { phone: PHONE, displayName: "A" },
    });
    expect(badName.status).toBe(422);
    expect(badName.body.details[0].field).toBe("displayName");
    expect(sendOtpSms).not.toHaveBeenCalled();
  });

  it("OTP sai không tạo tài khoản", async () => {
    const code = await sendCode();
    const wrong = code === "000000" ? "111111" : "000000";
    const res = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", {
      json: { phone: PHONE, code: wrong, deviceId: DEVICE, displayName: "AnTest" },
    });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("OTP_INVALID");
    expect(await sql("SELECT 1 FROM users")).toHaveLength(0);
  });

  it("OTP hết hạn từ đúng mốc 30 giây", async () => {
    const code = await sendCode();
    await age(PHONE, 30);
    const res = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", {
      json: { phone: PHONE, code, deviceId: DEVICE, displayName: "AnTest" },
    });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("OTP_EXPIRED");
    expect(await sql("SELECT 1 FROM users")).toHaveLength(0);
  });

  it("OTP còn hạn ở giây thứ 29", async () => {
    const code = await sendCode();
    await age(PHONE, 29);
    const res = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", {
      json: { phone: PHONE, code, deviceId: DEVICE, displayName: "AnTest" },
    });
    expect(res.status).toBe(201);
  });

  it("OTP chỉ dùng được một lần", async () => {
    const code = await sendCode();
    const first = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", {
      json: { phone: PHONE, code, deviceId: DEVICE, displayName: "AnTest" },
    });
    expect(first.status).toBe(201);
    const again = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", {
      json: { phone: PHONE, code, deviceId: DEVICE },
    });
    expect(again.status).toBe(401);
    expect(again.body.code).toBe("OTP_EXPIRED");
  });

  it("khóa OTP sau 5 lần nhập sai, kể cả khi lần thứ 6 nhập đúng", async () => {
    const code = await sendCode();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      const res = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", {
        json: { phone: PHONE, code: wrong, deviceId: DEVICE, displayName: "AnTest" },
      });
      expect(res.body.code).toBe("OTP_INVALID");
    }
    const res = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", {
      json: { phone: PHONE, code, deviceId: DEVICE, displayName: "AnTest" },
    });
    expect(res.body.code).toBe("OTP_EXPIRED");
  });

  it("bắt buộc biệt danh khi đăng ký mới và không làm mất OTP", async () => {
    const code = await sendCode();
    const noName = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", {
      json: { phone: PHONE, code, deviceId: DEVICE },
    });
    expect(noName.status).toBe(422);
    expect(noName.body.details[0].field).toBe("displayName");

    const withName = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", {
      json: { phone: PHONE, code, deviceId: DEVICE, displayName: "AnTest" },
    });
    expect(withName.status).toBe(201);
  });

  it("mã OTP phải gồm đúng 6 chữ số", async () => {
    const res = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", {
      json: { phone: PHONE, code: "12345", deviceId: DEVICE },
    });
    expect(res.status).toBe(422);
    expect(res.body.details[0].field).toBe("code");
  });

  it("chỉ cho gửi lại mã sau 30 giây và tối đa 5 lần mỗi giờ", async () => {
    await sendCode();
    const tooSoon = await call(requestOtp, "POST", "/api/v1/auth/otp/request", { json: { phone: PHONE } });
    expect(tooSoon.status).toBe(429);
    expect(tooSoon.body.code).toBe("RATE_LIMITED");
    expect(Number(tooSoon.headers.get("retry-after"))).toBeGreaterThan(0);

    for (let i = 0; i < 4; i++) {
      await age(PHONE, 31);
      await sendCode();
    }
    await age(PHONE, 31);
    const sixth = await call(requestOtp, "POST", "/api/v1/auth/otp/request", { json: { phone: PHONE } });
    expect(sixth.status).toBe(429);
    expect(sixth.headers.get("retry-after")).toBe("3600");
  });

  it("không lưu OTP khi gửi SMS thất bại", async () => {
    (sendOtpSms as jest.Mock).mockRejectedValueOnce(new Error("eSMS down"));
    jest.spyOn(console, "error").mockImplementation(() => {});
    const res = await call(requestOtp, "POST", "/api/v1/auth/otp/request", { json: { phone: PHONE } });
    expect(res.status).toBe(500);
    expect(res.body.code).toBe("INTERNAL_ERROR");
    expect(await sql("SELECT 1 FROM otp_codes")).toHaveLength(0);
  });
});

describe("UC-15 đăng nhập và UC-17 giữ phiên (TC-004, TC-005)", () => {
  it("số đã có tài khoản đăng nhập vào đúng tài khoản cũ", async () => {
    const first = await register();
    await age(PHONE, 31);
    const code = await sendCode();
    const res = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", {
      json: { phone: PHONE, code, deviceId: "device-2" },
    });
    expect(res.status).toBe(200);
    expect(res.body.isNewAccount).toBe(false);
    expect(res.body.user.id).toBe(first.body.user.id);
  });

  it("access token mở được hồ sơ của chính mình", async () => {
    const { body } = await register();
    const me = await call(getMe, "GET", "/api/v1/users/me", { token: body.accessToken });
    expect(me.status).toBe(200);
    expect(me.body.id).toBe(body.user.id);
    expect(me.body.phone).toBe(PHONE);
  });

  it("từ chối khi không có hoặc sai token", async () => {
    expect((await call(getMe, "GET", "/api/v1/users/me")).status).toBe(401);
    const bad = await call(getMe, "GET", "/api/v1/users/me", { token: "abc.def.ghi" });
    expect(bad.status).toBe(401);
    expect(bad.body.code).toBe("UNAUTHENTICATED");
  });

  it("đăng nhập lại trên cùng thiết bị thay phiên cũ, thiết bị khác giữ nguyên", async () => {
    const a = await register();
    await age(PHONE, 31);
    let code = await sendCode();
    const b = await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", { json: { phone: PHONE, code, deviceId: "device-2" } });
    await age(PHONE, 31);
    code = await sendCode();
    await call(verifyOtp, "POST", "/api/v1/auth/otp/verify", { json: { phone: PHONE, code, deviceId: DEVICE } });

    expect((await call(getMe, "GET", "/api/v1/users/me", { token: a.body.accessToken })).status).toBe(401);
    expect((await call(getMe, "GET", "/api/v1/users/me", { token: b.body.accessToken })).status).toBe(200);
  });

  it("refresh token xoay vòng; dùng lại token cũ thì kết thúc phiên", async () => {
    const { body } = await register();
    const rotated = await call(refresh, "POST", "/api/v1/auth/refresh", { json: { refreshToken: body.refreshToken } });
    expect(rotated.status).toBe(200);
    expect(rotated.body.refreshToken).not.toBe(body.refreshToken);

    const reused = await call(refresh, "POST", "/api/v1/auth/refresh", { json: { refreshToken: body.refreshToken } });
    expect(reused.status).toBe(401);
    expect(reused.body.code).toBe("REFRESH_TOKEN_INVALID");

    const afterTheft = await call(refresh, "POST", "/api/v1/auth/refresh", {
      json: { refreshToken: rotated.body.refreshToken },
    });
    expect(afterTheft.status).toBe(401);
  });

  it("phiên hết hạn sau 14 ngày không refresh", async () => {
    const { body } = await register();
    await sql("UPDATE sessions SET created_at = created_at - interval '15 days', expires_at = NOW() - interval '1 second'");
    const res = await call(refresh, "POST", "/api/v1/auth/refresh", { json: { refreshToken: body.refreshToken } });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("REFRESH_TOKEN_EXPIRED");
  });

  it("refresh token sai định dạng bị từ chối", async () => {
    const res = await call(refresh, "POST", "/api/v1/auth/refresh", { json: { refreshToken: "garbage" } });
    expect(res.status).toBe(401);
    const missing = await call(refresh, "POST", "/api/v1/auth/refresh", { json: {} });
    expect(missing.status).toBe(422);
  });
});

describe("UC-20 đăng xuất (TC-008)", () => {
  it("đăng xuất chỉ kết thúc phiên này, lặp lại không lỗi", async () => {
    const { body } = await register();
    const res = await call(logout, "POST", "/api/v1/auth/logout", { json: { refreshToken: body.refreshToken } });
    expect(res.status).toBe(204);
    expect((await call(getMe, "GET", "/api/v1/users/me", { token: body.accessToken })).status).toBe(401);
    const again = await call(refresh, "POST", "/api/v1/auth/refresh", { json: { refreshToken: body.refreshToken } });
    expect(again.status).toBe(401);
    expect((await call(logout, "POST", "/api/v1/auth/logout", { json: { refreshToken: body.refreshToken } })).status).toBe(204);
    expect((await call(logout, "POST", "/api/v1/auth/logout", { json: { refreshToken: "x" } })).status).toBe(204);
  });

  it("đăng xuất không xóa tài khoản", async () => {
    const { body } = await register();
    await call(logout, "POST", "/api/v1/auth/logout", { json: { refreshToken: body.refreshToken } });
    expect(await sql("SELECT 1 FROM users")).toHaveLength(1);
  });
});

describe("Đăng nhập Google/Facebook (TC-003)", () => {
  const google = verifyGoogleIdToken as jest.Mock;
  const facebook = verifyFacebookAccessToken as jest.Mock;

  it("identity mới tạo tài khoản, lần sau mở đúng tài khoản cũ", async () => {
    google.mockResolvedValue({ subject: "g-1", email: "qa@example.com", name: "QA Google" });
    const first = await call(social, "POST", "/api/v1/auth/social", {
      json: { provider: "google", idToken: "t", deviceId: DEVICE },
    });
    expect(first.status).toBe(201);
    expect(first.body.user.displayName).toBe("QA Google");

    const second = await call(social, "POST", "/api/v1/auth/social", {
      json: { provider: "google", idToken: "t", deviceId: DEVICE },
    });
    expect(second.status).toBe(200);
    expect(second.body.user.id).toBe(first.body.user.id);
    expect(await sql("SELECT 1 FROM users")).toHaveLength(1);
  });

  it("Facebook không bao giờ gắn vào tài khoản có sẵn theo email", async () => {
    google.mockResolvedValue({ subject: "g-1", email: "qa@example.com", name: "QA" });
    // Even if an email came back, the route drops it: Facebook does not say it is verified.
    facebook.mockResolvedValue({ subject: "fb-1", email: "qa@example.com", name: "QA" });
    const g = await call(social, "POST", "/api/v1/auth/social", { json: { provider: "google", idToken: "t", deviceId: DEVICE } });
    const f = await call(social, "POST", "/api/v1/auth/social", {
      json: { provider: "facebook", accessToken: "t", deviceId: DEVICE },
    });
    expect(f.status).toBe(201);
    expect(f.body.user.id).not.toBe(g.body.user.id);
    expect(await sql("SELECT 1 FROM users")).toHaveLength(2);
  });

  it("tên hồ sơ quá ngắn thì dùng biệt danh mặc định; biệt danh gửi kèm được ưu tiên", async () => {
    facebook.mockResolvedValueOnce({ subject: "fb-1", name: "A" });
    const fallback = await call(social, "POST", "/api/v1/auth/social", {
      json: { provider: "facebook", accessToken: "t", deviceId: DEVICE },
    });
    expect(fallback.body.user.displayName).toBe("Người dùng Flip");

    facebook.mockResolvedValueOnce({ subject: "fb-2", name: "Tên Facebook" });
    const chosen = await call(social, "POST", "/api/v1/auth/social", {
      json: { provider: "facebook", accessToken: "t", deviceId: DEVICE, displayName: "Biệt danh" },
    });
    expect(chosen.body.user.displayName).toBe("Biệt danh");
  });

  it("token không hợp lệ trả 401 và không tạo tài khoản", async () => {
    google.mockRejectedValue(new ApiError(401, "UNAUTHENTICATED", "x"));
    const res = await call(social, "POST", "/api/v1/auth/social", { json: { provider: "google", idToken: "bad", deviceId: DEVICE } });
    expect(res.status).toBe(401);
    expect(await sql("SELECT 1 FROM users")).toHaveLength(0);
  });

  it("Apple chưa được hỗ trợ; thiếu token hoặc deviceId bị từ chối", async () => {
    const apple = await call(social, "POST", "/api/v1/auth/social", { json: { provider: "apple", deviceId: DEVICE } });
    expect(apple.status).toBe(422);
    const noToken = await call(social, "POST", "/api/v1/auth/social", { json: { provider: "google", deviceId: DEVICE } });
    expect(noToken.body.details[0].field).toBe("idToken");
    const noDevice = await call(social, "POST", "/api/v1/auth/social", { json: { provider: "google", idToken: "t" } });
    expect(noDevice.body.details[0].field).toBe("deviceId");
  });
});
