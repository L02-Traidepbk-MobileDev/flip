import path from "node:path";

/** Business thresholds from docs/Use_Case_Scenarios.md section 5.1.D. */
export const RULES = {
  /** D1: a venue is verified when the GPS distance is at most this many meters. */
  geofenceMaxMeters: 150,
  /** D1: the device-reported GPS accuracy must be at most this many meters. */
  gpsAccuracyMaxMeters: 50,
  /** D2: a location verification can be used for one post within this window. */
  verificationMaxAgeMs: 5 * 60 * 1000,
  /** D3: largest photo accepted, in bytes (10 MiB). */
  photoMaxBytes: 10 * 1024 * 1024,
  /** D4: optional caption length. */
  captionMaxChars: 50,
  /** D4: nickname length. */
  displayNameMinChars: 2,
  displayNameMaxChars: 30,
  /** D5 / UC-01: an OTP expires 30 s after it is issued; resend allowed after 30 s. */
  otpTtlSeconds: 30,
  otpResendSeconds: 30,
  /** Wrong codes allowed per OTP before a new one must be requested. */
  otpMaxAttempts: 5,
  /** OTP requests allowed per phone number per hour. */
  otpMaxPerHour: 5,
  /** OpenAPI TokenPair: access tokens live 900 s. */
  accessTokenTtlSeconds: 900,
  /** OpenAPI /auth/refresh: a session ends after 14 days without a refresh. */
  sessionIdleDays: 14,
} as const;

const DEV_AUTH_SECRET = "flip-dev-only-secret-do-not-use-in-production";
let warnedAboutDevSecret = false;

/**
 * Secret used to sign access tokens and hash OTP codes. Required in
 * production (at least 32 characters); development falls back to a fixed
 * value so tokens survive server restarts.
 */
export function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (isProduction()) {
    throw new Error("AUTH_SECRET must be set (at least 32 characters) in production");
  }
  if (!warnedAboutDevSecret) {
    warnedAboutDevSecret = true;
    console.warn("AUTH_SECRET is not set: using the development secret.");
  }
  return DEV_AUTH_SECRET;
}

export function isProduction() {
  return process.env.NODE_ENV === "production";
}

/** Folder where uploaded photos are written. Defaults to backend/storage. */
export function storageRoot() {
  return path.resolve(process.env.STORAGE_DIR ?? path.join(process.cwd(), "storage"));
}
