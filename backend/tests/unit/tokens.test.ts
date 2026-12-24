import {
  hashOtp,
  newOtpCode,
  newRefreshToken,
  otpMatches,
  refreshTokenMatches,
  refreshTokenSessionId,
  signAccessToken,
  verifyAccessToken,
} from "@/lib/tokens";

const USER = "00000000-0000-4000-8000-000000000001";
const SESSION = "00000000-0000-4000-8000-000000000002";

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret-that-is-at-least-32-characters";
});

afterEach(() => {
  jest.useRealTimers();
});

describe("access token", () => {
  it("is valid right after signing", () => {
    const result = verifyAccessToken(signAccessToken(USER, SESSION));
    expect(result).toEqual({ ok: true, claims: expect.objectContaining({ sub: USER, sid: SESSION }) });
  });

  it("is rejected when tampered with", () => {
    const token = signAccessToken(USER, SESSION);
    expect(verifyAccessToken(token.slice(0, -2) + "xx")).toEqual({ ok: false, reason: "invalid" });
    expect(verifyAccessToken("a.b")).toEqual({ ok: false, reason: "invalid" });
  });

  it("expires after 900 s", () => {
    jest.useFakeTimers({ now: new Date("2026-12-01T00:00:00Z") });
    const token = signAccessToken(USER, SESSION);
    jest.setSystemTime(new Date("2026-12-01T00:15:00Z"));
    expect(verifyAccessToken(token)).toEqual({ ok: false, reason: "expired" });
  });
});

describe("refresh token", () => {
  it("carries its session id and matches its own hash only", () => {
    const { token, hash } = newRefreshToken(SESSION);
    expect(refreshTokenSessionId(token)).toBe(SESSION);
    expect(refreshTokenMatches(token, hash)).toBe(true);
    expect(refreshTokenMatches(newRefreshToken(SESSION).token, hash)).toBe(false);
  });

  it("rejects a badly formed token", () => {
    expect(refreshTokenSessionId("not-a-token")).toBeNull();
  });
});

describe("OTP", () => {
  it("is 6 digits", () => {
    expect(newOtpCode()).toMatch(/^\d{6}$/);
  });

  it("matches only the same phone and code", () => {
    const stored = hashOtp("+84912345678", "123456");
    expect(otpMatches("+84912345678", "123456", stored)).toBe(true);
    expect(otpMatches("+84912345678", "654321", stored)).toBe(false);
    expect(otpMatches("+84900000000", "123456", stored)).toBe(false);
  });
});
