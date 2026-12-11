const EARTH_RADIUS_METERS = 6_371_000;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle distance in meters between two GPS points (haversine). */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * The same haversine formula as SQL, for filtering many rows at once.
 * `$lat` / `$lng` are the placeholders holding the device position.
 */
export function sqlDistanceMeters(latColumn: string, lngColumn: string, $lat: string, $lng: string) {
  return `(2 * ${EARTH_RADIUS_METERS} * asin(least(1, sqrt(
    power(sin(radians((${latColumn})::float8 - ${$lat}::float8) / 2), 2)
    + cos(radians(${$lat}::float8)) * cos(radians((${latColumn})::float8))
    * power(sin(radians((${lngColumn})::float8 - ${$lng}::float8) / 2), 2)
  ))))`;
}
