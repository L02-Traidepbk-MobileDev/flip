/** Photo formats accepted for Moments (rule D3). */
export type PhotoType = { mimeType: "image/jpeg" | "image/png" | "image/webp"; extension: "jpg" | "png" | "webp" };

const JPEG: PhotoType = { mimeType: "image/jpeg", extension: "jpg" };
const PNG: PhotoType = { mimeType: "image/png", extension: "png" };
const WEBP: PhotoType = { mimeType: "image/webp", extension: "webp" };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_IEND = [0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];

function startsWith(bytes: Uint8Array, prefix: number[], offset = 0) {
  return prefix.every((value, i) => bytes[offset + i] === value);
}

function ascii(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

/**
 * Detects the format from the file's bytes (never from the file name or the
 * client's Content-Type) and rejects files that are cut off or damaged.
 * Returns null when the file is not a complete JPEG, PNG or WebP.
 */
export function detectPhotoType(bytes: Uint8Array): PhotoType | null {
  const n = bytes.length;

  // JPEG: starts with SOI (FF D8 FF) and ends with EOI (FF D9).
  if (n >= 4 && startsWith(bytes, [0xff, 0xd8, 0xff])) {
    let end = n;
    while (end > 2 && bytes[end - 1] === 0x00) end--; // some encoders pad with zeros
    return bytes[end - 2] === 0xff && bytes[end - 1] === 0xd9 ? JPEG : null;
  }

  // PNG: 8-byte signature, IHDR first, IEND chunk at the end.
  if (n >= 33 && startsWith(bytes, PNG_SIGNATURE)) {
    const hasHeader = ascii(bytes, 12, 4) === "IHDR";
    const hasEnd = startsWith(bytes, PNG_IEND, n - PNG_IEND.length);
    return hasHeader && hasEnd ? PNG : null;
  }

  // WebP: "RIFF" <size> "WEBP"; the RIFF size must match the file length.
  if (n >= 16 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    const riffSize = bytes[4] | (bytes[5] << 8) | (bytes[6] << 16) | (bytes[7] << 24);
    const expected = riffSize + 8;
    return expected === n || expected + 1 === n ? WEBP : null;
  }

  return null;
}

export function mimeTypeForExtension(extension: string): string | null {
  switch (extension) {
    case "jpg":
      return JPEG.mimeType;
    case "png":
      return PNG.mimeType;
    case "webp":
      return WEBP.mimeType;
    default:
      return null;
  }
}
