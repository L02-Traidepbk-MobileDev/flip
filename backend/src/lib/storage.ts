import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { storageRoot } from "./env";

/**
 * Photo storage for uploaded avatars and moments.
 * - Production (Vercel + Supabase): when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 *   are set, objects are stored in Supabase Storage (default bucket: `flip-media`).
 * - Local development: falls back to local disk (`backend/storage`).
 */
const KEY_RE = /^[a-z]+\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

function supabaseConfig() {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "flip-media";
  return { url, serviceKey, bucket };
}

function contentTypeForKey(key: string): string {
  if (key.endsWith(".png")) return "image/png";
  if (key.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

function resolveKey(key: string) {
  if (!KEY_RE.test(key)) {
    throw new Error(`Invalid storage key: ${key}`);
  }
  return path.join(storageRoot(), ...key.split("/"));
}

export function isValidStorageKey(key: string) {
  return KEY_RE.test(key);
}

export async function saveObject(key: string, bytes: Uint8Array) {
  if (!KEY_RE.test(key)) {
    throw new Error(`Invalid storage key: ${key}`);
  }

  const sb = supabaseConfig();
  if (sb) {
    const response = await fetch(`${sb.url}/storage/v1/object/${sb.bucket}/${key}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sb.serviceKey}`,
        apikey: sb.serviceKey,
        "Content-Type": contentTypeForKey(key),
        "x-upsert": "true",
      },
      body: Buffer.from(bytes),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Supabase Storage upload failed (${response.status}): ${text}`);
    }
    return;
  }

  const filePath = resolveKey(key);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, bytes, { flag: "wx" });
}

/** Returns the file's bytes, or null when it does not exist. */
export async function readObject(key: string): Promise<Buffer | null> {
  if (!KEY_RE.test(key)) {
    throw new Error(`Invalid storage key: ${key}`);
  }

  const sb = supabaseConfig();
  if (sb) {
    const response = await fetch(`${sb.url}/storage/v1/object/${sb.bucket}/${key}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${sb.serviceKey}`,
        apikey: sb.serviceKey,
      },
      cache: "no-store",
    });
    if (response.status === 404 || response.status === 400) {
      return null;
    }
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Supabase Storage read failed (${response.status}): ${text}`);
    }
    return Buffer.from(await response.arrayBuffer());
  }

  try {
    return await readFile(resolveKey(key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function deleteObject(key: string) {
  if (!KEY_RE.test(key)) {
    throw new Error(`Invalid storage key: ${key}`);
  }

  const sb = supabaseConfig();
  if (sb) {
    const response = await fetch(`${sb.url}/storage/v1/object/${sb.bucket}/${key}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${sb.serviceKey}`,
        apikey: sb.serviceKey,
      },
    });
    if (!response.ok && response.status !== 404 && response.status !== 400) {
      const text = await response.text().catch(() => "");
      throw new Error(`Supabase Storage delete failed (${response.status}): ${text}`);
    }
    return;
  }

  await rm(resolveKey(key), { force: true });
}
