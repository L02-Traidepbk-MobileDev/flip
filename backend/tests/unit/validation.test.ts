import { parseDisplayName, parsePhone } from "@/features/auth/service";

describe("parsePhone", () => {
  it("accepts an E.164 number", () => {
    expect(parsePhone("+84912345678")).toBe("+84912345678");
  });

  it.each(["0912345678", "84912345678", "+84 912", 123])("rejects %p with 422", (value) => {
    expect(() => parsePhone(value)).toThrow(expect.objectContaining({ status: 422 }));
  });
});

describe("parseDisplayName", () => {
  it("trims the name", () => {
    expect(parseDisplayName("  An  ")).toBe("An");
  });

  it("returns null when absent", () => {
    expect(parseDisplayName(undefined)).toBeNull();
  });

  it.each(["A", "x".repeat(31), 42])("rejects %p", (value) => {
    expect(() => parseDisplayName(value)).toThrow(expect.objectContaining({ status: 422 }));
  });
});
