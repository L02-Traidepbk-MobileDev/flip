import { createHash } from "node:crypto";
import { getDatabasePool } from "./database";
import { ApiError, isUuid, validationError } from "./http";

/** A finished result that can be stored and replayed. */
export type StoredResult = { status: number; body: unknown };

/** An "in progress" key older than this is treated as abandoned (e.g. a crash). */
const STALE_IN_PROGRESS_MS = 2 * 60 * 1000;

export const IDEMPOTENCY_HEADER = "idempotency-key";

export function fingerprint(parts: unknown): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

type Options = {
  userId: string;
  /** Raw Idempotency-Key header value (may be null). */
  key: string | null;
  required: boolean;
  /** Hash of method + path + payload. Same key with a different payload is rejected. */
  requestFingerprint: string;
  requestId: string;
  /** Re-check access before returning a stored response. */
  validateReplay?: (result: StoredResult) => Promise<void>;
};

/**
 * Rule C5: sending the same request again must not create duplicate data.
 *
 * Runs `work` at most once per (user, Idempotency-Key). A retry with the same
 * key and payload gets the stored response back with `Idempotent-Replayed: true`.
 * Successful and 4xx results are stored; 5xx results are not, so the client
 * can retry them.
 */
export async function withIdempotency(
  options: Options,
  work: () => Promise<StoredResult>,
): Promise<Response> {
  const { userId, key, required, requestFingerprint, requestId } = options;

  if (key === null || key === "") {
    if (required) {
      throw validationError([{ field: "Idempotency-Key", issue: "bắt buộc" }]);
    }
    const result = await runCapturingErrors(work, requestId);
    return Response.json(result.body, { status: result.status });
  }
  if (!isUuid(key)) {
    throw validationError([{ field: "Idempotency-Key", issue: "phải là UUID" }]);
  }

  const pool = getDatabasePool();
  await pool.query(
    "DELETE FROM idempotency_keys WHERE user_id = $1 AND idempotency_key = $2 AND expires_at <= NOW()",
    [userId, key],
  );
  const claimed = await pool.query(
    `INSERT INTO idempotency_keys (user_id, idempotency_key, request_fingerprint)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, idempotency_key) DO NOTHING`,
    [userId, key, requestFingerprint],
  );

  if (claimed.rowCount === 0) {
    const { rows } = await pool.query<{
      request_fingerprint: string;
      response_status: number | null;
      response_body: unknown;
      created_at: Date;
    }>(
      `SELECT request_fingerprint, response_status, response_body, created_at
       FROM idempotency_keys WHERE user_id = $1 AND idempotency_key = $2`,
      [userId, key],
    );
    const existing = rows[0];
    if (!existing) {
      throw new ApiError(409, "IDEMPOTENCY_IN_PROGRESS", "Yêu cầu này đang được xử lý.", {
        headers: { "Retry-After": "1" },
      });
    }
    if (existing.request_fingerprint !== requestFingerprint) {
      throw new ApiError(409, "IDEMPOTENCY_KEY_REUSED", "Idempotency-Key đã được dùng cho payload khác.");
    }
    if (existing.response_status !== null) {
      const storedResult: StoredResult = {
        status: existing.response_status,
        body: existing.response_body,
      };

      await options.validateReplay?.(storedResult);

      return Response.json(storedResult.body, {
        status: storedResult.status,
        headers: { "Idempotent-Replayed": "true" },
      });
    }
    const takenOver = await pool.query(
      `UPDATE idempotency_keys SET created_at = NOW()
       WHERE user_id = $1 AND idempotency_key = $2 AND response_status IS NULL
         AND created_at < NOW() - make_interval(secs => $3)`,
      [userId, key, STALE_IN_PROGRESS_MS / 1000],
    );
    if (takenOver.rowCount === 0) {
      throw new ApiError(409, "IDEMPOTENCY_IN_PROGRESS", "Yêu cầu này đang được xử lý.", {
        headers: { "Retry-After": "1" },
      });
    }
  }

  let result: StoredResult;
  try {
    result = await runCapturingErrors(work, requestId);
  } catch (error) {
    await releaseKey(userId, key);
    throw error;
  }
  if (result.status >= 500) {
    await releaseKey(userId, key);
  } else {
    await pool.query(
      `UPDATE idempotency_keys SET response_status = $3, response_body = $4
       WHERE user_id = $1 AND idempotency_key = $2`,
      [userId, key, result.status, JSON.stringify(result.body)],
    );
  }
  return Response.json(result.body, { status: result.status });
}

/** Turns ApiErrors into stored results; unexpected errors are rethrown. */
async function runCapturingErrors(work: () => Promise<StoredResult>, requestId: string) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ApiError && error.status < 500 && !error.extra.headers) {
      return { status: error.status, body: error.toBody(requestId) };
    }
    throw error;
  }
}

async function releaseKey(userId: string, key: string) {
  await getDatabasePool()
    .query("DELETE FROM idempotency_keys WHERE user_id = $1 AND idempotency_key = $2", [userId, key])
    .catch((error) => console.error("Failed to release idempotency key", error));
}
