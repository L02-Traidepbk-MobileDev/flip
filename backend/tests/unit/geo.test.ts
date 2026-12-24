import { distanceMeters } from "@/lib/geo";
import { RULES } from "@/lib/env";

describe("distanceMeters", () => {
  it("is 0 for the same point", () => {
    expect(distanceMeters(10.772, 106.698, 10.772, 106.698)).toBe(0);
  });

  it("is about 111 km for 1 degree of latitude", () => {
    expect(distanceMeters(10, 106, 11, 106)).toBeCloseTo(111_195, -2);
  });

  it("puts a point 100 m away inside the 150 m geofence", () => {
    // 0.0009 degrees of latitude is about 100 m.
    const d = distanceMeters(10.772, 106.698, 10.7729, 106.698);
    expect(d).toBeGreaterThan(90);
    expect(d).toBeLessThanOrEqual(RULES.geofenceMaxMeters);
  });

  it("puts a point 200 m away outside the geofence", () => {
    expect(distanceMeters(10.772, 106.698, 10.7738, 106.698)).toBeGreaterThan(RULES.geofenceMaxMeters);
  });
});
