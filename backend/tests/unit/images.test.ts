import { detectPhotoType, mimeTypeForExtension } from "@/lib/images";

const bytes = (...values: number[]) => Uint8Array.from(values);

describe("detectPhotoType", () => {
  it("accepts a complete JPEG", () => {
    expect(detectPhotoType(bytes(0xff, 0xd8, 0xff, 0xe0, 0x00, 0xff, 0xd9))?.mimeType).toBe("image/jpeg");
  });

  it("rejects a JPEG that is cut off", () => {
    expect(detectPhotoType(bytes(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x00, 0x12))).toBeNull();
  });

  it("accepts a complete PNG and rejects one without IEND", () => {
    const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const ihdr = [0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, ...new Array(17).fill(0)];
    const iend = [0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
    expect(detectPhotoType(bytes(...signature, ...ihdr, ...iend))?.mimeType).toBe("image/png");
    expect(detectPhotoType(bytes(...signature, ...ihdr, ...new Array(8).fill(0)))).toBeNull();
  });

  it("accepts a WebP whose RIFF size matches the file length", () => {
    const riff = (size: number, total: number) => {
      const out = new Uint8Array(total);
      out.set([0x52, 0x49, 0x46, 0x46, size & 0xff, (size >> 8) & 0xff, 0, 0, 0x57, 0x45, 0x42, 0x50]);
      return out;
    };
    expect(detectPhotoType(riff(12, 20))?.mimeType).toBe("image/webp");
    expect(detectPhotoType(riff(40, 20))).toBeNull();
  });

  it("maps file extensions to MIME types", () => {
    expect(mimeTypeForExtension("jpg")).toBe("image/jpeg");
    expect(mimeTypeForExtension("png")).toBe("image/png");
    expect(mimeTypeForExtension("webp")).toBe("image/webp");
    expect(mimeTypeForExtension("gif")).toBeNull();
  });

  it("rejects a text file", () => {
    expect(detectPhotoType(new TextEncoder().encode("hello, this is not a photo"))).toBeNull();
  });
});
