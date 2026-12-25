import { getDatabasePool } from "./database";

type TrackedRoute = {
  eventName: string;
  normalizedPath: string;
};

/** Maps key product flows to stable metric event names (no PII or IDs stored). */
export function classifyMetricRoute(method: string, pathname: string): TrackedRoute | null {
  const m = method.toUpperCase();
  if (m === "POST" && pathname === "/api/v1/moments") {
    return { eventName: "moment_publish", normalizedPath: "/api/v1/moments" };
  }
  if (m === "GET" && pathname === "/api/v1/venues") {
    return { eventName: "venue_verify", normalizedPath: "/api/v1/venues" };
  }
  if (m === "POST" && pathname === "/api/v1/auth/otp/request") {
    return { eventName: "auth_otp_request", normalizedPath: "/api/v1/auth/otp/request" };
  }
  if (m === "POST" && pathname === "/api/v1/auth/otp/verify") {
    return { eventName: "auth_otp_verify", normalizedPath: "/api/v1/auth/otp/verify" };
  }
  if (m === "POST" && pathname === "/api/v1/auth/social") {
    return { eventName: "auth_social", normalizedPath: "/api/v1/auth/social" };
  }
  if ((m === "POST" || m === "PATCH") && pathname === "/api/v1/users/me") {
    return { eventName: "profile_update", normalizedPath: "/api/v1/users/me" };
  }
  if (m === "POST" && /^\/api\/v1\/moments\/[^/]+\/reactions$/.test(pathname)) {
    return { eventName: "moment_reaction", normalizedPath: "/api/v1/moments/:id/reactions" };
  }
  if (m === "POST" && /^\/api\/v1\/moments\/[^/]+\/reports$/.test(pathname)) {
    return { eventName: "moment_report", normalizedPath: "/api/v1/moments/:id/reports" };
  }
  if (m === "POST" && /^\/api\/v1\/matches\/[^/]+\/messages$/.test(pathname)) {
    return { eventName: "message_send", normalizedPath: "/api/v1/matches/:id/messages" };
  }
  if (m === "POST" && /^\/api\/v1\/matches\/[^/]+\/reports$/.test(pathname)) {
    return { eventName: "chat_report", normalizedPath: "/api/v1/matches/:id/reports" };
  }
  if (m === "DELETE" && /^\/api\/v1\/matches\/[^/]+$/.test(pathname)) {
    return { eventName: "unmatch", normalizedPath: "/api/v1/matches/:id" };
  }
  if (m === "POST" && pathname === "/api/v1/blocks") {
    return { eventName: "user_block", normalizedPath: "/api/v1/blocks" };
  }
  return null;
}

/**
 * Persists one operational metric event into PostgreSQL (`api_metric_events`).
 * Never throws so metric logging can never break a user-facing API response.
 */
export async function recordApiMetric(input: {
  method: string;
  pathname: string;
  statusCode: number;
  errorCode: string | null;
  durationMs: number;
}): Promise<void> {
  if (process.env.NODE_ENV === "test") return;
  const tracked = classifyMetricRoute(input.method, input.pathname);
  if (!tracked) return;

  try {
    await getDatabasePool().query(
      `INSERT INTO api_metric_events (event_name, method, path, status_code, succeeded, error_code, duration_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        tracked.eventName,
        input.method.toUpperCase(),
        tracked.normalizedPath,
        input.statusCode,
        input.statusCode >= 200 && input.statusCode < 400,
        input.errorCode,
        Math.max(0, Math.round(input.durationMs)),
      ],
    );
  } catch {
    // Ignore metric write failures (e.g. migration not yet applied) to keep API resilient.
  }
}
