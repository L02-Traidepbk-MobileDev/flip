import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { sql } from "./db";

/** Uploaded photos go to a throwaway folder. */
process.env.STORAGE_DIR = mkdtempSync(path.join(tmpdir(), "flip-test-storage-"));

// Each route types its own params.
type Handler = (request: NextRequest, context: any) => Promise<Response>;

export type CallOptions = {
  /** Acts as this user through the development X-Dev-User-Id header. */
  as?: string;
  /** Sends Authorization: Bearer <token> instead. */
  token?: string;
  json?: unknown;
  form?: FormData;
  params?: Record<string, string>;
  headers?: Record<string, string>;
  idempotencyKey?: string;
};

export type ApiResult<T = any> = { status: number; body: T; headers: Headers };

/** Calls a Next.js route handler the way the app's HTTP client would. */
export async function call<T = any>(
  handler: Handler,
  method: string,
  url: string,
  options: CallOptions = {},
): Promise<ApiResult<T>> {
  const headers = new Headers(options.headers);
  if (options.as) headers.set("x-dev-user-id", options.as);
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.idempotencyKey) headers.set("idempotency-key", options.idempotencyKey);

  let body: BodyInit | undefined;
  if (options.json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(options.json);
  } else if (options.form) {
    // Let Request set the multipart boundary.
    const encoded = new Request("http://x", { method: "POST", body: options.form });
    headers.set("content-type", encoded.headers.get("content-type")!);
    body = await encoded.arrayBuffer();
    headers.set("content-length", String((body as ArrayBuffer).byteLength));
  }

  const request = new NextRequest(new URL(url, "http://localhost:3000"), { method, headers, body });
  const response = await handler(request, { params: Promise.resolve(options.params ?? {}) });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

let phoneCounter = 0;

export async function createUser(displayName = "QA User"): Promise<string> {
  phoneCounter += 1;
  const [row] = await sql<{ user_id: string }>(
    "INSERT INTO users (phone, display_name) VALUES ($1, $2) RETURNING user_id",
    [`+8490${String(1000000 + phoneCounter).slice(-7)}`, displayName],
  );
  return row.user_id;
}

/** Venue centers used by the tests (Test Data DT-011, DT-012). */
export const ZONE_A = { latitude: 10, longitude: 106 };
export const ZONE_B = { latitude: 10.019785075, longitude: 106 };

export async function createVenue(name = "FLIP QA Zone A", at = ZONE_A): Promise<string> {
  const [row] = await sql<{ location_id: string }>(
    `INSERT INTO locations (name, address, category, latitude, longitude)
     VALUES ($1, 'QA', 'CAFE', $2, $3) RETURNING location_id`,
    [name, at.latitude, at.longitude],
  );
  return row.location_id;
}

/** A point `meters` north of `from` (1 degree of latitude is about 111.195 km). */
export function north(from: { latitude: number; longitude: number }, meters: number) {
  return { latitude: from.latitude + meters / 111195.0798, longitude: from.longitude };
}

/** Smallest byte sequence that passes the JPEG check; `seed` makes each photo unique. */
export function jpeg(seed = 0, extraBytes = 0): Uint8Array {
  const body = new Uint8Array(extraBytes + 4);
  body.set([seed & 0xff, (seed >> 8) & 0xff, 0x11, 0x22]);
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...body, 0xff, 0xd9]);
}

export function momentForm(fields: {
  venueId: string;
  at?: { latitude: number; longitude: number };
  accuracy?: number | null;
  caption?: string;
  capturedAt?: string;
  confirmVenueSwitch?: boolean;
  photo?: Uint8Array | Blob | null;
  seed?: number;
}): FormData {
  const form = new FormData();
  const at = fields.at ?? ZONE_A;
  if (fields.photo !== null) {
    const photo = fields.photo ?? jpeg(fields.seed ?? Math.floor(Math.random() * 60000));
    form.set("photo", photo instanceof Blob ? photo : new Blob([photo as BlobPart], { type: "image/jpeg" }), "photo.jpg");
  }
  form.set("venueId", fields.venueId);
  form.set("latitude", String(at.latitude));
  form.set("longitude", String(at.longitude));
  if (fields.accuracy !== null) form.set("accuracy", String(fields.accuracy ?? 5));
  if (fields.caption !== undefined) form.set("caption", fields.caption);
  if (fields.capturedAt !== undefined) form.set("capturedAt", fields.capturedAt);
  if (fields.confirmVenueSwitch) form.set("confirmVenueSwitch", "true");
  return form;
}

export const newKey = () => randomUUID();
