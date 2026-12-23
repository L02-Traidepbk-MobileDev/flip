import { ApiError } from "@/lib/http";

/*
 * Verifies Facebook Login access tokens sent by the mobile app (POST /auth/social).
 *
 * The token is checked with the Graph API debug_token endpoint: it must be
 * valid and issued for this app (FACEBOOK_APP_ID), so a token from another
 * app cannot be replayed here. Then the profile is read with the token.
 *
 * The email is not read: Facebook does not say whether it has been verified,
 * so it cannot be used to link a Facebook account to an existing Flip account.
 * The account is identified only by its app-scoped user ID.
 *
 * Environment: FACEBOOK_APP_ID and FACEBOOK_APP_SECRET (App settings > Basic).
 */

const GRAPH = "https://graph.facebook.com/v21.0";
const TIMEOUT_MS = 10_000;

export type FacebookIdentity = {
  /** App-scoped user ID: stable for this Facebook app only. */
  subject: string;
  name: string | null;
};

function appCredentials() {
  const appId = process.env.FACEBOOK_APP_ID?.trim();
  const appSecret = process.env.FACEBOOK_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    throw new Error("FACEBOOK_APP_ID and FACEBOOK_APP_SECRET must be set to accept Facebook login");
  }
  return { appId, appSecret };
}

function invalidToken() {
  return new ApiError(401, "UNAUTHENTICATED", "Không xác minh được tài khoản Facebook. Hãy thử lại.");
}

async function graphGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = `${GRAPH}${path}?${new URLSearchParams(params).toString()}`;
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new Error(`Facebook Graph API unreachable: ${String(error)}`);
  }
  if (response.status >= 500) {
    throw new Error(`Facebook Graph API error: HTTP ${response.status}`);
  }
  if (!response.ok) throw invalidToken();
  return (await response.json()) as T;
}

/** Checks that the access token is live and was issued for this app, then reads the profile. */
export async function verifyFacebookAccessToken(accessToken: string): Promise<FacebookIdentity> {
  const { appId, appSecret } = appCredentials();

  const debug = await graphGet<{ data?: { is_valid?: boolean; app_id?: string; user_id?: string } }>(
    "/debug_token",
    { input_token: accessToken, access_token: `${appId}|${appSecret}` },
  );
  const info = debug.data;
  if (!info?.is_valid || info.app_id !== appId || !info.user_id) throw invalidToken();

  const profile = await graphGet<{ id?: string; name?: string }>("/me", {
    fields: "id,name",
    access_token: accessToken,
  });
  if (profile.id !== info.user_id) throw invalidToken();

  return {
    subject: profile.id,
    name: profile.name?.trim() || null,
  };
}
