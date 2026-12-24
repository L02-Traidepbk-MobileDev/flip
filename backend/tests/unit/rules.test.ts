import { RULES } from "@/lib/env";

// Business rules from the test plan: if one changes, the test plan must change too.
describe("business rules", () => {
  it.each([
    ["OTP expires after 30 s", RULES.otpTtlSeconds, 30],
    ["geofence is 150 m", RULES.geofenceMaxMeters, 150],
    ["GPS accuracy is at most 50 m", RULES.gpsAccuracyMaxMeters, 50],
    ["GPS result is valid for 5 minutes", RULES.verificationMaxAgeMs, 5 * 60 * 1000],
    ["photo is at most 10 MiB", RULES.photoMaxBytes, 10 * 1024 * 1024],
    ["caption is at most 50 characters", RULES.captionMaxChars, 50],
  ])("%s", (_name, actual, expected) => {
    expect(actual).toBe(expected);
  });
});
