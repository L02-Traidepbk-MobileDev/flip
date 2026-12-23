import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { getDatabasePool, withTransaction } from "@/lib/database";
import { RULES } from "@/lib/env";
import { avatarUrl } from "@/features/check-in/serializers";
import { ApiError, validationError } from "@/lib/http";
import { sendOtpSms } from "@/lib/sms";
import {
  hashOtp,
  newOtpCode,
  newRefreshToken,
  otpMatches,
  refreshTokenMatches,
  refreshTokenSessionId,
  signAccessToken,
} from "@/lib/tokens";

/*
 * Phone + OTP login (UC-01 register, UC-15 log in, UC-20 log out).
 * - The response never says whether the phone already has an account.
 * - An OTP expires when NOW() >= issued + 30 s; a new one can be requested
 *   after 30 s (rule D5). Only the latest OTP of a phone number counts.
 * - Sessions use refresh token rotation and end after 14 days without a
 *   refresh. Reusing an old refresh token revokes the session (theft signal).
 */

export const PHONE_RE = /^\+[1-9][0-9]{7,14}$/;

const SESSION_IDLE = `${RULES.sessionIdleDays} days`;

function invalidPhone() {
  return validationError(
    [{ field: "phone", issue: "sai định dạng" }],
    "Số điện thoại phải đúng định dạng quốc tế E.164.",
  );
}

function invalidDisplayName() {
  return validationError(
    [{ field: "displayName", issue: `phải dài ${RULES.displayNameMinChars}–${RULES.displayNameMaxChars} ký tự` }],
    `Biệt danh dài ${RULES.displayNameMinChars}–${RULES.displayNameMaxChars} ký tự.`,
  );
}

/** Returns the trimmed nickname, null when absent, or throws 422. */
export function parseDisplayName(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw invalidDisplayName();
  const name = value.trim();
  const length = [...name].length;
  if (length < RULES.displayNameMinChars || length > RULES.displayNameMaxChars) throw invalidDisplayName();
  return name;
}

export function parsePhone(value: unknown): string {
  if (typeof value !== "string" || !PHONE_RE.test(value)) throw invalidPhone();
  return value;
}

/** Serializes concurrent OTP work on one phone number inside a transaction. */
async function lockPhone(client: PoolClient, phone: string) {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`otp:${phone}`]);
}

// ---------------------------------------------------------------------------
// POST /auth/otp/request
// ---------------------------------------------------------------------------

export async function requestOtp(phone: string) {
  return withTransaction(async (client) => {
    await lockPhone(client, phone);

    const { rows: recent } = await client.query<{ wait_seconds: number; last_hour: string }>(
      `SELECT COALESCE(CEIL(EXTRACT(EPOCH FROM
                (MAX(created_at) + make_interval(secs => $2)) - NOW())), 0)::int AS wait_seconds,
              COUNT(*) FILTER (WHERE created_at > NOW() - interval '1 hour') AS last_hour
         FROM otp_codes WHERE phone = $1`,
      [phone, RULES.otpResendSeconds],
    );
    const waitSeconds = recent[0].wait_seconds;
    if (waitSeconds > 0) {
      throw new ApiError(429, "RATE_LIMITED", `Hãy chờ ${waitSeconds} giây trước khi gửi lại mã.`, {
        headers: { "Retry-After": String(waitSeconds) },
      });
    }
    if (Number(recent[0].last_hour) >= RULES.otpMaxPerHour) {
      throw new ApiError(429, "RATE_LIMITED", "Bạn đã yêu cầu quá nhiều mã. Vui lòng thử lại sau.", {
        headers: { "Retry-After": "3600" },
      });
    }

    const code = newOtpCode();
    const { rows } = await client.query<{ expires_at: Date }>(
      "INSERT INTO otp_codes (phone, code_hash) VALUES ($1, $2) RETURNING expires_at",
      [phone, hashOtp(phone, code)],
    );
    // Sent before COMMIT: if sending fails, the OTP is rolled back.
    await sendOtpSms(phone, code);

    const expiresAt = rows[0].expires_at.toISOString();
    return { expiresAt, resendAvailableAt: expiresAt };
  });
}

// ---------------------------------------------------------------------------
// POST /auth/otp/verify
// ---------------------------------------------------------------------------

type UserRow = {
  user_id: string;
  phone: string | null;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  interests: string[];
  looking_for: string | null;
  restricted_at: Date | null;
  created_at: Date;
};

export const USER_COLUMNS =
  "user_id, phone, display_name, avatar_url, bio, interests, looking_for, restricted_at, created_at";

export type { UserRow };

/**
 * OpenAPI `Me`. An uploaded avatar is stored as a storage key and returned as
 * a full URL on `origin` (see publicOrigin).
 */
export function serializeMe(user: UserRow, origin: string) {
  return {
    id: user.user_id,
    phone: user.phone,
    displayName: user.display_name,
    avatarUrl: avatarUrl(origin, user.avatar_url),
    bio: user.bio,
    interests: user.interests,
    lookingFor: user.looking_for,
    status: user.restricted_at ? "restricted" : "active",
    createdAt: user.created_at.toISOString(),
  };
}

/** Creates a session for this device (replacing the device's old one) and its tokens. */
async function startSession(client: PoolClient, userId: string, deviceId: string) {
  await client.query(
    `UPDATE sessions SET revoked_at = NOW()
      WHERE user_id = $1 AND device_id = $2 AND revoked_at IS NULL`,
    [userId, deviceId],
  );
  const sessionId = randomUUID();
  const refresh = newRefreshToken(sessionId);
  const { rows } = await client.query<{ expires_at: Date }>(
    `INSERT INTO sessions (session_id, user_id, device_id, refresh_token_hash, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + $5::interval) RETURNING expires_at`,
    [sessionId, userId, deviceId, refresh.hash, SESSION_IDLE],
  );
  return tokenPair(userId, sessionId, refresh.token, rows[0].expires_at);
}

function tokenPair(userId: string, sessionId: string, refreshToken: string, refreshExpiresAt: Date) {
  return {
    accessToken: signAccessToken(userId, sessionId),
    refreshToken,
    expiresIn: RULES.accessTokenTtlSeconds,
    refreshExpiresAt: refreshExpiresAt.toISOString(),
  };
}

export async function verifyOtp(input: {
  phone: string;
  code: string;
  deviceId: string;
  displayName: string | null;
  origin: string;
}) {
  // A wrong code must still be counted, so the transaction returns the error
  // and it is thrown after COMMIT instead of rolling the counter back.
  const outcome = await withTransaction(async (client) => {
    await lockPhone(client, input.phone);

    const { rows: users } = await client.query<UserRow>(
      `SELECT ${USER_COLUMNS} FROM users WHERE phone = $1`,
      [input.phone],
    );
    let user = users[0];
    // Registering needs a nickname; checked before the OTP is used up.
    if (!user && input.displayName === null) {
      throw validationError(
        [{ field: "displayName", issue: "bắt buộc khi đăng ký mới" }],
        "Hãy nhập biệt danh để tạo tài khoản.",
      );
    }

    const { rows: otps } = await client.query<{
      otp_id: string;
      code_hash: string;
      failed_attempts: number;
      consumed_at: Date | null;
      expired: boolean;
    }>(
      `SELECT otp_id, code_hash, failed_attempts, consumed_at, NOW() >= expires_at AS expired
         FROM otp_codes WHERE phone = $1
        ORDER BY created_at DESC LIMIT 1
        FOR UPDATE`,
      [input.phone],
    );
    const otp = otps[0];
    if (!otp) return { error: "OTP_INVALID" as const };
    if (otp.consumed_at || otp.expired || otp.failed_attempts >= RULES.otpMaxAttempts) {
      return { error: "OTP_EXPIRED" as const };
    }
    if (!otpMatches(input.phone, input.code, otp.code_hash)) {
      await client.query("UPDATE otp_codes SET failed_attempts = failed_attempts + 1 WHERE otp_id = $1", [
        otp.otp_id,
      ]);
      return { error: "OTP_INVALID" as const };
    }
    await client.query("UPDATE otp_codes SET consumed_at = NOW() WHERE otp_id = $1", [otp.otp_id]);

    const isNewAccount = !user;
    if (!user) {
      const { rows } = await client.query<UserRow>(
        `INSERT INTO users (phone, display_name) VALUES ($1, $2) RETURNING ${USER_COLUMNS}`,
        [input.phone, input.displayName],
      );
      user = rows[0];
    }
    const tokens = await startSession(client, user.user_id, input.deviceId);
    return { result: { ...tokens, user: serializeMe(user, input.origin), isNewAccount } };
  });

  if ("error" in outcome) {
    throw outcome.error === "OTP_EXPIRED"
      ? new ApiError(401, "OTP_EXPIRED", "Mã OTP đã hết hạn. Hãy gửi lại mã.")
      : new ApiError(401, "OTP_INVALID", "Mã OTP không đúng.");
  }
  return outcome.result;
}

// ---------------------------------------------------------------------------
// POST /auth/social (Google, Facebook)
// ---------------------------------------------------------------------------

const FALLBACK_DISPLAY_NAME = "Người dùng Flip";

export type SocialProvider = "GOOGLE" | "FACEBOOK";

/** An account verified with the provider. */
export type SocialIdentity = {
  provider: SocialProvider;
  /** Stable account ID at the provider. */
  subject: string;
  /**
   * Present only when the provider has verified it (Google). Always null for
   * Facebook, which does not say whether the email is verified.
   */
  email: string | null;
  name: string | null;
};

/** Uses the provider's profile name as the nickname, cut to the allowed length. */
function nicknameFrom(name: string | null): string {
  const chars = [...(name ?? "").trim()].slice(0, RULES.displayNameMaxChars);
  const nickname = chars.join("").trim();
  return [...nickname].length >= RULES.displayNameMinChars ? nickname : FALLBACK_DISPLAY_NAME;
}

/**
 * Logs in with a verified Google or Facebook identity (UC-01, UC-15).
 * - A provider account already linked opens its Flip account (200).
 * - Otherwise a Flip account with the same verified email gets the provider
 *   account linked, so no duplicate is created. Google only: a Facebook
 *   identity carries no email, so it never links to an existing account.
 * - Otherwise a new account is created (201). The nickname is `displayName`
 *   when given, else the provider's profile name.
 */
export async function socialSignIn(input: {
  identity: SocialIdentity;
  deviceId: string;
  displayName: string | null;
  origin: string;
}) {
  const { identity } = input;
  const { provider } = identity;
  return withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `social:${provider}:${identity.subject}`,
    ]);

    const { rows: linked } = await client.query<UserRow>(
      `SELECT ${USER_COLUMNS} FROM users
        WHERE user_id = (SELECT user_id FROM social_accounts
                          WHERE provider = $1 AND provider_user_id = $2)`,
      [provider, identity.subject],
    );
    let user: UserRow | undefined = linked[0];
    let isNewAccount = false;

    if (!user) {
      let emailFree = identity.email !== null;
      if (identity.email) {
        const { rows: sameEmail } = await client.query<UserRow & { has_provider: boolean }>(
          `SELECT ${USER_COLUMNS},
                  EXISTS (SELECT 1 FROM social_accounts s
                           WHERE s.user_id = users.user_id AND s.provider = $2) AS has_provider
             FROM users WHERE email = $1`,
          [identity.email, provider],
        );
        if (sameEmail[0]) {
          emailFree = false;
          if (!sameEmail[0].has_provider) user = sameEmail[0];
        }
      }

      if (!user) {
        const { rows } = await client.query<UserRow>(
          `INSERT INTO users (email, display_name) VALUES ($1, $2) RETURNING ${USER_COLUMNS}`,
          [emailFree ? identity.email : null, input.displayName ?? nicknameFrom(identity.name)],
        );
        user = rows[0];
        isNewAccount = true;
      }

      await client.query(
        "INSERT INTO social_accounts (user_id, provider, provider_user_id) VALUES ($1, $2, $3)",
        [user.user_id, provider, identity.subject],
      );
    }

    const tokens = await startSession(client, user.user_id, input.deviceId);
    return { ...tokens, user: serializeMe(user, input.origin), isNewAccount };
  });
}

// ---------------------------------------------------------------------------
// POST /auth/refresh, POST /auth/logout
// ---------------------------------------------------------------------------

function refreshInvalid() {
  return new ApiError(401, "REFRESH_TOKEN_INVALID", "Phiên đăng nhập không hợp lệ.");
}

export async function refreshSession(refreshToken: string) {
  const sessionId = refreshTokenSessionId(refreshToken);
  if (!sessionId) throw refreshInvalid();

  const outcome = await withTransaction(async (client) => {
    const { rows } = await client.query<{
      user_id: string;
      refresh_token_hash: string;
      revoked: boolean;
      expired: boolean;
    }>(
      `SELECT user_id, refresh_token_hash, revoked_at IS NOT NULL AS revoked, expires_at <= NOW() AS expired
         FROM sessions WHERE session_id = $1 FOR UPDATE`,
      [sessionId],
    );
    const session = rows[0];
    if (!session || session.revoked) return { error: "INVALID" as const };
    if (!refreshTokenMatches(refreshToken, session.refresh_token_hash)) {
      // An old (already rotated) token was used again: assume it leaked.
      await client.query("UPDATE sessions SET revoked_at = NOW() WHERE session_id = $1", [sessionId]);
      return { error: "INVALID" as const };
    }
    if (session.expired) {
      await client.query("UPDATE sessions SET revoked_at = NOW() WHERE session_id = $1", [sessionId]);
      return { error: "EXPIRED" as const };
    }

    // Rotate: new refresh token, and the 14-day window starts again.
    const refresh = newRefreshToken(sessionId);
    const { rows: updated } = await client.query<{ expires_at: Date }>(
      `UPDATE sessions SET refresh_token_hash = $2, expires_at = NOW() + $3::interval
        WHERE session_id = $1 RETURNING expires_at`,
      [sessionId, refresh.hash, SESSION_IDLE],
    );
    return { result: tokenPair(session.user_id, sessionId, refresh.token, updated[0].expires_at) };
  });

  if ("error" in outcome) {
    throw outcome.error === "EXPIRED"
      ? new ApiError(401, "REFRESH_TOKEN_EXPIRED", "Phiên đã hết hạn do không hoạt động trong 14 ngày.")
      : refreshInvalid();
  }
  return outcome.result;
}

/** Revokes only the session of this refresh token. Already revoked or unknown: no error. */
export async function logout(refreshToken: string) {
  const sessionId = refreshTokenSessionId(refreshToken);
  if (!sessionId) return;
  const { rows } = await getDatabasePool().query<{ refresh_token_hash: string }>(
    "SELECT refresh_token_hash FROM sessions WHERE session_id = $1 AND revoked_at IS NULL",
    [sessionId],
  );
  if (rows[0] && refreshTokenMatches(refreshToken, rows[0].refresh_token_hash)) {
    await getDatabasePool().query("UPDATE sessions SET revoked_at = NOW() WHERE session_id = $1", [sessionId]);
  }
}

// ---------------------------------------------------------------------------
// GET /users/me
// ---------------------------------------------------------------------------

export async function getMe(userId: string, origin: string) {
  const { rows } = await getDatabasePool().query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE user_id = $1`, [
    userId,
  ]);
  if (!rows[0]) throw new ApiError(401, "UNAUTHENTICATED", "Cần đăng nhập để tiếp tục.");
  return serializeMe(rows[0], origin);
}
