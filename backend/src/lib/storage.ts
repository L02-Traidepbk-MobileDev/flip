import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { storageRoot } from "./env";

/**
 * Local-disk storage for uploaded photos (development / pilot).
 * Keys look like `moments/<uuid>.jpg`. Swap this module for S3/GCS later
 * without changing callers.
 */
const KEY_RE = /^[a-z]+\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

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
  const filePath = resolveKey(key);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, bytes, { flag: "wx" });
}

/** Returns the file's bytes, or null when it does not exist. */
export async function readObject(key: string): Promise<Buffer | null> {
  try {
    return await readFile(resolveKey(key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function deleteObject(key: string) {
  await rm(resolveKey(key), { force: true });
}
