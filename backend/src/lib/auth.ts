import type { NextRequest } from "next/server";
import { getDatabasePool } from "./database";
import { isProduction } from "./env";
import { ApiError, isUuid } from "./http";
import { verifyAccessToken } from "./tokens";

export type CurrentUser = {
  userId: string;
  restricted: boolean;
};

export const DEV_USER_HEADER = "x-dev-user-id";

function unauthenticated() {
  return new ApiError(401, "UNAUTHENTICATED", "Cần đăng nhập để tiếp tục.");
}

/**
 * Returns the signed-in user or throws 401.
 *
 * Send `Authorization: Bearer <accessToken>` from POST /auth/otp/verify or
 * /auth/refresh. An expired token gives 401 TOKEN_EXPIRED: call /auth/refresh
 * and retry. A logged-out (revoked) session is rejected straight away.
 *
 * Development only: `X-Dev-User-Id: <users.user_id>` still works when no
 * Authorization header is sent, so you can test without logging in.
 */
export async function requireUser(request: NextRequest): Promise<CurrentUser> {
  const authorization = request.headers.get("authorization");

  if (authorization !== null) {
    const match = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!match) throw unauthenticated();
    const result = verifyAccessToken(match[1]);
    if (!result.ok) {
      throw result.reason === "expired"
        ? new ApiError(401, "TOKEN_EXPIRED", "Access token đã hết hạn.")
        : unauthenticated();
    }
    const { rows } = await getDatabasePool().query<{ user_id: string; restricted_at: Date | null }>(
      `SELECT u.user_id, u.restricted_at
         FROM sessions s JOIN users u ON u.user_id = s.user_id
        WHERE s.session_id = $1 AND s.user_id = $2
          AND s.revoked_at IS NULL AND s.expires_at > NOW()`,
      [result.claims.sid, result.claims.sub],
    );
    if (rows.length === 0) throw unauthenticated();
    return { userId: rows[0].user_id, restricted: rows[0].restricted_at !== null };
  }

  const devUserId = request.headers.get(DEV_USER_HEADER);
  if (!isProduction() && isUuid(devUserId)) {
    const { rows } = await getDatabasePool().query<{ user_id: string; restricted_at: Date | null }>(
      "SELECT user_id, restricted_at FROM users WHERE user_id = $1",
      [devUserId],
    );
    if (rows.length > 0) {
      return { userId: rows[0].user_id, restricted: rows[0].restricted_at !== null };
    }
  }
  throw unauthenticated();
}

export function accountRestricted() {
  return new ApiError(403, "ACCOUNT_RESTRICTED", "Tài khoản của bạn bị hạn chế đến hết thời gian pilot.");
}
