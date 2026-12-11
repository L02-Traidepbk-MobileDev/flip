import path from "node:path";

/** Business thresholds from docs/Use_Case_Scenarios.md section 5.1.D. */
export const RULES = {
  /** D1: a venue is verified when the GPS distance is at most this many meters. */
  geofenceMaxMeters: 150,
  /** D1: the device-reported GPS accuracy must be at most this many meters. */
  gpsAccuracyMaxMeters: 50,
  /** D2: a location verification can be used for one post within this window. */
  verificationMaxAgeMs: 5 * 60 * 1000,
  /** D3: largest photo accepted, in bytes (10 MiB). */
  photoMaxBytes: 10 * 1024 * 1024,
  /** D4: optional caption length. */
  captionMaxChars: 50,
} as const;

export function isProduction() {
  return process.env.NODE_ENV === "production";
}

/** Folder where uploaded photos are written. Defaults to backend/storage. */
export function storageRoot() {
  return path.resolve(process.env.STORAGE_DIR ?? path.join(process.cwd(), "storage"));
}
