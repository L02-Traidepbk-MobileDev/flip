/**
 * Dịch vụ bên ngoài: gửi OTP qua eSMS, xác minh token Google và Facebook.
 * Không gọi mạng thật: fetch và thư viện Google được thay bằng bản giả.
 */
const verifyIdToken = jest.fn();
jest.mock("google-auth-library", () => ({
  OAuth2Client: jest.fn().mockImplementation(() => ({ verifyIdToken })),
}));

import { verifyFacebookAccessToken } from "@/lib/facebook";
import { verifyGoogleIdToken } from "@/lib/google";
import { sendOtpSms } from "@/lib/sms";

const ENV = { ...process.env };
const fetchMock = jest.fn();

beforeEach(() => {
  process.env = { ...ENV };
  fetchMock.mockReset();
  verifyIdToken.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  jest.spyOn(console, "info").mockImplementation(() => {});
});

const reply = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

describe("sendOtpSms (eSMS)", () => {
  it("development không có khóa eSMS thì chỉ in mã ra terminal", async () => {
    delete process.env.ESMS_API_KEY;
    await sendOtpSms("+84901234567", "123456");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining("123456"));
  });

  it("production không có khóa eSMS thì từ chối gửi", async () => {
    delete process.env.ESMS_API_KEY;
    (process.env as Record<string, string>).NODE_ENV = "production";
    await expect(sendOtpSms("+84901234567", "123456")).rejects.toThrow("ESMS_API_KEY");
  });

  it("gửi brandname CSKH với số nội địa và mã trong nội dung", async () => {
    process.env.ESMS_API_KEY = "k";
    process.env.ESMS_SECRET_KEY = "s";
    fetchMock.mockReturnValue(reply(200, { CodeResult: "100", SMSID: "1" }));
    await sendOtpSms("+84901234567", "654321");
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ Phone: "0901234567", SmsType: "2", Sandbox: "0" });
    expect(body.Content).toContain("654321");
  });

  it("dùng đầu số cố định (type 8) và sandbox theo cấu hình", async () => {
    Object.assign(process.env, { ESMS_API_KEY: "k", ESMS_SECRET_KEY: "s", ESMS_SMS_TYPE: "8", ESMS_SANDBOX: "1" });
    fetchMock.mockReturnValue(reply(200, { CodeResult: "100" }));
    await sendOtpSms("+84901234567", "111222");
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ SmsType: "8", Sandbox: "1" });
    expect(body.Brandname).toBeUndefined();
    expect(body.Content).toBe("Flip: ma xac thuc cua ban la 111222. Khong chia se ma nay.");
  });

  it("eSMS từ chối thì báo lỗi để OTP không được lưu", async () => {
    Object.assign(process.env, { ESMS_API_KEY: "k", ESMS_SECRET_KEY: "s" });
    fetchMock.mockReturnValue(reply(200, { CodeResult: "99", ErrorMessage: "bad" }));
    await expect(sendOtpSms("+84901234567", "123456")).rejects.toThrow("CodeResult 99");
  });
});

describe("verifyGoogleIdToken", () => {
  it("chưa cấu hình GOOGLE_CLIENT_IDS thì không nhận đăng nhập Google", async () => {
    delete process.env.GOOGLE_CLIENT_IDS;
    await expect(verifyGoogleIdToken("t")).rejects.toThrow("GOOGLE_CLIENT_IDS");
  });

  it("trả identity; chỉ lấy email đã được Google xác minh", async () => {
    process.env.GOOGLE_CLIENT_IDS = "web-id, other-id";
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({ sub: "g-1", email: "QA@Example.com", email_verified: true, name: " QA " }),
    });
    await expect(verifyGoogleIdToken("t")).resolves.toEqual({ subject: "g-1", email: "qa@example.com", name: "QA" });
    expect(verifyIdToken).toHaveBeenCalledWith({ idToken: "t", audience: ["web-id", "other-id"] });

    verifyIdToken.mockResolvedValue({
      getPayload: () => ({ sub: "g-2", email: "x@example.com", email_verified: false, given_name: "Tên" }),
    });
    await expect(verifyGoogleIdToken("t")).resolves.toEqual({ subject: "g-2", email: null, name: "Tên" });
  });

  it("token sai chữ ký, hết hạn hoặc thiếu sub trả 401", async () => {
    process.env.GOOGLE_CLIENT_IDS = "web-id";
    verifyIdToken.mockRejectedValue(new Error("expired"));
    await expect(verifyGoogleIdToken("t")).rejects.toMatchObject({ status: 401, code: "UNAUTHENTICATED" });
    verifyIdToken.mockResolvedValue({ getPayload: () => ({}) });
    await expect(verifyGoogleIdToken("t")).rejects.toMatchObject({ status: 401 });
  });
});

describe("verifyFacebookAccessToken", () => {
  beforeEach(() => {
    Object.assign(process.env, { FACEBOOK_APP_ID: "app-1", FACEBOOK_APP_SECRET: "secret" });
  });

  it("chưa cấu hình app Facebook thì không nhận đăng nhập Facebook", async () => {
    delete process.env.FACEBOOK_APP_ID;
    await expect(verifyFacebookAccessToken("t")).rejects.toThrow("FACEBOOK_APP_ID");
  });

  it("token hợp lệ của đúng app trả identity", async () => {
    fetchMock
      .mockReturnValueOnce(reply(200, { data: { is_valid: true, app_id: "app-1", user_id: "fb-1" } }))
      .mockReturnValueOnce(reply(200, { id: "fb-1", name: "QA FB" }));
    await expect(verifyFacebookAccessToken("t")).resolves.toEqual({ subject: "fb-1", name: "QA FB" });
    expect(fetchMock.mock.calls[0][0]).toContain("debug_token");
    // Only id and name are asked for: the email is never read.
    expect(fetchMock.mock.calls[1][0]).toContain("fields=id%2Cname");
  });

  it("token của app khác hoặc không còn hiệu lực trả 401", async () => {
    fetchMock.mockReturnValueOnce(reply(200, { data: { is_valid: true, app_id: "other", user_id: "fb-1" } }));
    await expect(verifyFacebookAccessToken("t")).rejects.toMatchObject({ status: 401 });
    fetchMock.mockReturnValueOnce(reply(400, { error: {} }));
    await expect(verifyFacebookAccessToken("t")).rejects.toMatchObject({ status: 401 });
  });

  it("hồ sơ không khớp người dùng của token trả 401", async () => {
    fetchMock
      .mockReturnValueOnce(reply(200, { data: { is_valid: true, app_id: "app-1", user_id: "fb-1" } }))
      .mockReturnValueOnce(reply(200, { id: "fb-2" }));
    await expect(verifyFacebookAccessToken("t")).rejects.toMatchObject({ status: 401 });
  });

  it("Graph API lỗi 5xx hoặc mất mạng là lỗi hệ thống, không phải token sai", async () => {
    fetchMock.mockReturnValueOnce(reply(503, {}));
    await expect(verifyFacebookAccessToken("t")).rejects.toThrow("HTTP 503");
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await expect(verifyFacebookAccessToken("t")).rejects.toThrow("unreachable");
  });
});
