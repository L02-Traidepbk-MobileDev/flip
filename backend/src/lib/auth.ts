import type { NextRequest } from "next/server";
import { getDatabasePool } from "./database";
import { isProduction } from "./env";
import { ApiError, isUuid } from "./http";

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
 * TODO(auth): verify `Authorization: Bearer <accessToken>` once the auth
 * feature issues tokens. Until then, outside production only, the caller is
 * identified by the `X-Dev-User-Id: <users.user_id>` header.
 */
export async function requireUser(request: NextRequest): Promise<CurrentUser> {
  const devUserId = request.headers.get(DEV_USER_HEADER);
  if (isProduction() || !isUuid(devUserId)) {
    throw unauthenticated();
  }

  const { rows } = await getDatabasePool().query<{ user_id: string; restricted_at: Date | null }>(
    "SELECT user_id, restricted_at FROM users WHERE user_id = $1",
    [devUserId],
  );
  if (rows.length === 0) {
    throw unauthenticated();
  }
  return { userId: rows[0].user_id, restricted: rows[0].restricted_at !== null };
}

export function accountRestricted() {
  return new ApiError(403, "ACCOUNT_RESTRICTED", "Tài khoản của bạn bị hạn chế đến hết thời gian pilot.");
}
