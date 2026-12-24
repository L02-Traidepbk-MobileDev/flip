import { ApiError, decodeCursor, encodeCursor, isUuid, parseLimit, parseNumber } from "@/lib/http";

describe("isUuid", () => {
  it("accepts a UUID", () => {
    expect(isUuid("00000000-0000-4000-8000-000000000001")).toBe(true);
  });

  it.each(["", "abc", "00000000-0000-4000-8000-00000000000Z", null, undefined])("rejects %p", (value) => {
    expect(isUuid(value)).toBe(false);
  });
});

describe("parseLimit", () => {
  const limit = (query: string) => parseLimit(new URLSearchParams(query));

  it("defaults to 20", () => {
    expect(limit("")).toBe(20);
  });

  it("accepts 1 and 50", () => {
    expect(limit("limit=1")).toBe(1);
    expect(limit("limit=50")).toBe(50);
  });

  it.each(["limit=0", "limit=51", "limit=abc", "limit=2.5"])("rejects %s with 422", (query) => {
    expect(() => limit(query)).toThrow(ApiError);
    expect(() => limit(query)).toThrow(expect.objectContaining({ status: 422, code: "VALIDATION_ERROR" }));
  });
});

describe("cursors", () => {
  const isPage = (v: unknown): v is { page: number } =>
    typeof v === "object" && v !== null && typeof (v as { page: unknown }).page === "number";

  it("round-trips a value", () => {
    expect(decodeCursor(encodeCursor({ page: 2 }), isPage)).toEqual({ page: 2 });
  });

  it("returns null when absent", () => {
    expect(decodeCursor(null, isPage)).toBeNull();
  });

  it("rejects a broken cursor", () => {
    expect(() => decodeCursor("not-a-cursor", isPage)).toThrow(expect.objectContaining({ status: 422 }));
  });
});

describe("parseNumber", () => {
  it("parses numbers and blanks", () => {
    expect(parseNumber("10.5")).toBe(10.5);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber(null)).toBeNull();
    expect(parseNumber("abc")).toBeNaN();
  });
});
