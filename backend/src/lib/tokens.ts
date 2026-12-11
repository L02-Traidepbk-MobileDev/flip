import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { authSecret, RULES } from "./env";
import { isUuid } from "./http";

/** A separate key per purpose, derived from AUTH_SECRET. */
function key(purpose: "access-token" | "otp") {
  return createHmac("sha256", authSecret()).update(`flip:${purpose}`).digest();
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// ---------------------------------------------------------------------------
// Access tokens: JWT signed with HS256, valid for 900 seconds.
// ---------------------------------------------------------------------------

export type AccessClaims = { sub: string; sid: string; iat: number; exp: number; typ: "access" };

const JWT_HEADER = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");

function sign(data: string) {
  return createHmac("sha256", key("access-token")).update(data).digest("base64url");
}

export function signAccessToken(userId: string, sessionId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const claims: AccessClaims = {
    sub: userId,
    sid: sessionId,
    iat: now,
    exp: now + RULES.accessTokenTtlSeconds,
    typ: "access",
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${JWT_HEADER}.${payload}.${sign(`${JWT_HEADER}.${payload}`)}`;
}

export type VerifyResult = { ok: true; claims: AccessClaims } | { ok: false; reason: "invalid" | "expired" };

/** Checks the signature, the algorithm and the expiry of an access token. */
export function verifyAccessToken(token: string): VerifyResult {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "invalid" };
  const [header, payload, signature] = parts;
  // Only our exact header is accepted, so "alg: none" or RS/HS confusion cannot work.
  if (header !== JWT_HEADER || !safeEqual(signature, sign(`${header}.${payload}`))) {
    return { ok: false, reason: "invalid" };
  }
  let claims: AccessClaims;
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (claims.typ !== "access" || !isUuid(claims.sub) || !isUuid(claims.sid) || !Number.isInteger(claims.exp)) {
    return { ok: false, reason: "invalid" };
  }
  if (claims.exp <= Math.floor(Date.now() / 1000)) return { ok: false, reason: "expired" };
  return { ok: true, claims };
}

// ---------------------------------------------------------------------------
// Refresh tokens: "<sessionId>.<random>". Only a SHA-256 hash is stored.
// ---------------------------------------------------------------------------

export function newRefreshToken(sessionId: string) {
  const token = `${sessionId}.${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** The session id inside a refresh token, or null if the format is wrong. */
export function refreshTokenSessionId(token: string): string | null {
  const [sessionId, secret, extra] = token.split(".");
  return extra === undefined && secret && isUuid(sessionId) ? sessionId : null;
}

export function refreshTokenMatches(token: string, storedHash: string) {
  return safeEqual(hashRefreshToken(token), storedHash);
}

// ---------------------------------------------------------------------------
// OTP codes: 6 random digits, stored as a keyed hash tied to the phone number.
// ---------------------------------------------------------------------------

export function newOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashOtp(phone: string, code: string) {
  return createHmac("sha256", key("otp")).update(`${phone}:${code}`).digest("hex");
}

export function otpMatches(phone: string, code: string, storedHash: string) {
  return safeEqual(hashOtp(phone, code), storedHash);
}
