import { OAuth2Client } from "google-auth-library";
import { ApiError } from "@/lib/http";

/*
 * Verifies Google ID tokens sent by the mobile app (POST /auth/social).
 *
 * The app configures Google Sign-In with the Web client ID, so the token's
 * `aud` is that ID on both Android and iOS. GOOGLE_CLIENT_IDS lists every
 * client ID whose tokens are accepted (comma-separated); usually just the
 * Web client ID.
 */

let client: OAuth2Client | null = null;

function allowedClientIds(): string[] {
  const ids = (process.env.GOOGLE_CLIENT_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (ids.length === 0) {
    throw new Error("GOOGLE_CLIENT_IDS must be set to accept Google sign-in");
  }
  return ids;
}

export type GoogleIdentity = {
  /** Stable Google account ID (`sub`). */
  subject: string;
  /** Present only when Google has verified it. */
  email: string | null;
  name: string | null;
};

function invalidToken() {
  return new ApiError(401, "UNAUTHENTICATED", "Không xác minh được tài khoản Google. Hãy thử lại.");
}

/** Checks the signature, issuer, audience and expiry of a Google ID token. */
export async function verifyGoogleIdToken(idToken: string): Promise<GoogleIdentity> {
  const audience = allowedClientIds();
  client ??= new OAuth2Client();

  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken, audience });
    payload = ticket.getPayload();
  } catch {
    throw invalidToken();
  }
  if (!payload?.sub) throw invalidToken();

  return {
    subject: payload.sub,
    email: payload.email && payload.email_verified ? payload.email.toLowerCase() : null,
    name: payload.name?.trim() || payload.given_name?.trim() || null,
  };
}
