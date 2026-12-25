import { randomBytes } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { after, type NextRequest } from "next/server";
import { recordApiMetric } from "./metrics";

/** Error codes from the OpenAPI `Error` schema. */
export type ErrorCode =
  | "VALIDATION_ERROR"
  | "PHOTO_REQUIRED"
  | "CAPTION_TOO_LONG"
  | "LOCATION_UNAVAILABLE"
  | "LOCATION_ACCURACY_INSUFFICIENT"
  | "UNAUTHENTICATED"
  | "TOKEN_EXPIRED"
  | "OTP_INVALID"
  | "OTP_EXPIRED"
  | "REFRESH_TOKEN_INVALID"
  | "REFRESH_TOKEN_EXPIRED"
  | "RATE_LIMITED"
  | "ACCOUNT_RESTRICTED"
  | "CHECKIN_REQUIRED"
  | "CONNECTION_CLOSED"
  | "NOT_FOUND"
  | "MOMENT_UNAVAILABLE"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "IDEMPOTENCY_IN_PROGRESS"
  | "IDEMPOTENCY_KEY_REUSED"
  | "INTERNAL_ERROR"
  | "VENUE_OUT_OF_RANGE"
  | "VENUE_SWITCH_CONFIRMATION_REQUIRED"
  | "ACTIVE_MOMENT_REQUIRED";

export type ErrorDetail = { field: string; issue: string };

export type ErrorBody = {
  code: ErrorCode;
  message: string;
  requestId: string;
  details?: ErrorDetail[];
  meta?: Record<string, unknown>;
};

/** Throw from anywhere in a handler; `route()` turns it into a JSON error response. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly extra: {
      details?: ErrorDetail[];
      meta?: Record<string, unknown>;
      headers?: Record<string, string>;
    } = {},
  ) {
    super(message);
  }

  toBody(requestId: string): ErrorBody {
    const body: ErrorBody = { code: this.code, message: this.message, requestId };
    if (this.extra.details) body.details = this.extra.details;
    if (this.extra.meta) body.meta = this.extra.meta;
    return body;
  }
}

export function validationError(details: ErrorDetail[], message = "Dữ liệu không hợp lệ.") {
  return new ApiError(422, "VALIDATION_ERROR", message, { details });
}

export function notFound() {
  return new ApiError(404, "NOT_FOUND", "Không tìm thấy tài nguyên.");
}

export function newRequestId() {
  return `req_${randomBytes(8).toString("hex")}`;
}

type Handler<C> = (request: NextRequest, context: C, requestId: string) => Promise<Response>;

/**
 * Wraps a route handler: adds an X-Request-Id header, and converts thrown
 * ApiErrors (and unexpected errors) into the API's JSON error format.
 */
export function route<C>(handler: Handler<C>) {
  return async (request: NextRequest, context: C): Promise<Response> => {
    const startedAt = Date.now();
    const requestId = newRequestId();
    let response: Response;
    let errorCode: string | null = null;
    try {
      response = await handler(request, context, requestId);
    } catch (error) {
      errorCode = error instanceof ApiError ? error.code : "INTERNAL_ERROR";
      response = errorResponse(error, requestId);
    }
    response.headers.set("X-Request-Id", requestId);
    await recordApiMetric({
      method: request.method,
      pathname: request.nextUrl.pathname,
      statusCode: response.status,
      errorCode,
      durationMs: Date.now() - startedAt,
    });
    return response;
  };
}

export function errorResponse(error: unknown, requestId: string): Response {
  if (error instanceof ApiError) {
    return Response.json(error.toBody(requestId), {
      status: error.status,
      headers: error.extra.headers,
    });
  }
  console.error(`[${requestId}]`, error);
  // Unexpected errors only: ApiErrors (4xx etc.) are normal answers, not bugs.
  Sentry.captureException(error, { tags: { requestId } });
  // Vercel may freeze the function after the response, before the event is sent.
  if (process.env.VERCEL) after(() => Sentry.flush(2000));
  const body: ErrorBody = {
    code: "INTERNAL_ERROR",
    message: "Đã có lỗi xảy ra. Vui lòng thử lại.",
    requestId,
  };
  return Response.json(body, { status: 500 });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** Parses the `limit` query parameter (1-50, default 20). */
export function parseLimit(searchParams: URLSearchParams): number {
  const raw = searchParams.get("limit");
  if (raw === null || raw === "") return 20;
  const limit = Number(raw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw validationError([{ field: "limit", issue: "phải là số nguyên từ 1 đến 50" }]);
  }
  return limit;
}

/** Opaque pagination cursors: base64url-encoded JSON. */
export function encodeCursor(value: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function decodeCursor<T>(raw: string | null, isValid: (v: unknown) => v is T): T | null {
  if (raw === null || raw === "") return null;
  try {
    const value: unknown = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (isValid(value)) return value;
  } catch {
    // fall through to the validation error
  }
  throw validationError([{ field: "cursor", issue: "không hợp lệ" }]);
}

/**
 * Origin used to build absolute URLs (e.g. photo URLs). Uses PUBLIC_BASE_URL
 * when set, otherwise the origin the client called, so a phone on the LAN
 * gets LAN URLs.
 */
export function publicOrigin(request: NextRequest): string {
  if (process.env.PUBLIC_BASE_URL) {
    return process.env.PUBLIC_BASE_URL.replace(/\/+$/, "");
  }
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) {
    const proto =
      request.headers.get("x-forwarded-proto") ??
      request.nextUrl.protocol.replace(/:$/, "") ??
      "http";
    return `${proto}://${host}`.replace(/\/+$/, "");
  }
  return request.nextUrl.origin.replace(/\/+$/, "");
}

/** Reads a JSON object body, or throws 422. */
export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw validationError([{ field: "body", issue: "phải là JSON" }]);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw validationError([{ field: "body", issue: "phải là một object JSON" }]);
  }
  return body as Record<string, unknown>;
}

/** Parses a finite number; returns null when missing or blank. */
export function parseNumber(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : NaN;
}
