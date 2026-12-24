import { getDatabasePool } from "@/lib/database";
import { sqlDistanceMeters } from "@/lib/geo";

type VenueCategory = "CAFE" | "LIBRARY" | "CANTEEN" | "CAMPUS" | "OTHER";

type DiscoveredVenue = {
  name: string;
  address: string;
  category: VenueCategory;
  latitude: number;
  longitude: number;
};

type OverpassElement = {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string | undefined>;
};

type NominatimResponse = {
  name?: string;
  display_name?: string;
  address?: Record<string, string | undefined>;
};

const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/reverse";
const USER_AGENT = "FlipApp/1.0 (https://github.com/L02-Traidepbk-MobileDev/flip)";

const OVERPASS_TIMEOUT_MS = 4_500;
const NOMINATIM_TIMEOUT_MS = 4_000;
const CELL_CACHE_TTL_MS = 5 * 60 * 1000;
const EMPTY_COOLDOWN_MS = 15 * 1000;
const MAX_VENUES_PER_SYNC = 10;

/** In-memory cooldown per ~110 m grid cell so repeated refreshes don't hammer OSM. */
const syncedCells = new Map<string, number>();

function cellKey(lat: number, lon: number): string {
  return `${lat.toFixed(3)},${lon.toFixed(3)}`;
}

function clampName(raw: string): string {
  return [...raw.trim()].slice(0, 150).join("");
}

function mapCategory(tags: Record<string, string | undefined>): VenueCategory {
  const amenity = (tags.amenity ?? "").toLowerCase();
  const shop = (tags.shop ?? "").toLowerCase();

  if (amenity === "cafe" || shop === "coffee") return "CAFE";
  if (amenity === "library") return "LIBRARY";
  if (amenity === "restaurant" || amenity === "fast_food" || amenity === "food_court") return "CANTEEN";
  if (amenity === "university" || amenity === "college" || amenity === "school") return "CAMPUS";
  return "OTHER";
}

function buildAddress(tags: Record<string, string | undefined>): string {
  const street = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ").trim();
  const parts = [street, tags["addr:suburb"], tags["addr:district"], tags["addr:city"]].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "Khu vực lân cận";
}

async function fetchOverpassVenues(
  latitude: number,
  longitude: number,
  radiusMeters: number,
): Promise<DiscoveredVenue[]> {
  const radius = Math.min(Math.max(Math.round(radiusMeters), 50), 150);
  const query = `[out:json][timeout:4];
(
  node["name"]["amenity"~"cafe|library|university|college|school|restaurant|fast_food|food_court"](around:${radius},${latitude},${longitude});
  way["name"]["amenity"~"cafe|library|university|college|school|restaurant|fast_food|food_court"](around:${radius},${latitude},${longitude});
  node["name"]["shop"="coffee"](around:${radius},${latitude},${longitude});
  way["name"]["shop"="coffee"](around:${radius},${latitude},${longitude});
  node["name"]["building"](around:${radius},${latitude},${longitude});
  way["name"]["building"](around:${radius},${latitude},${longitude});
);
out center 15;`;

  try {
    const response = await fetch(OVERPASS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": USER_AGENT,
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(OVERPASS_TIMEOUT_MS),
    });
    if (!response.ok) return [];

    const payload = (await response.json()) as { elements?: OverpassElement[] };
    const seen = new Set<string>();
    const venues: DiscoveredVenue[] = [];

    for (const el of payload.elements ?? []) {
      const tags = el.tags ?? {};
      const rawName = tags.name?.trim();
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (!rawName || typeof lat !== "number" || typeof lon !== "number") continue;

      const name = clampName(rawName);
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);

      venues.push({
        name,
        address: buildAddress(tags),
        category: mapCategory(tags),
        latitude: lat,
        longitude: lon,
      });
      if (venues.length >= MAX_VENUES_PER_SYNC) break;
    }

    return venues;
  } catch {
    return [];
  }
}

async function fetchNominatimFallback(
  latitude: number,
  longitude: number,
): Promise<DiscoveredVenue | null> {
  try {
    const url = `${NOMINATIM_URL}?format=jsonv2&lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}&zoom=18&addressdetails=1&accept-language=vi`;
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(NOMINATIM_TIMEOUT_MS),
    });
    if (!response.ok) return null;

    const data = (await response.json()) as NominatimResponse;
    const addr = data.address ?? {};
    const rawName =
      data.name ||
      addr.building ||
      addr.amenity ||
      addr.road ||
      addr.neighbourhood ||
      addr.suburb ||
      addr.quarter ||
      addr.city_district ||
      "Khu vực hiện tại";

    const name = clampName(rawName) || "Khu vực hiện tại";
    const address = data.display_name?.trim() || name;

    return {
      name,
      address,
      category: "OTHER",
      latitude,
      longitude,
    };
  } catch {
    return null;
  }
}

/**
 * Fetches nearby real places from OpenStreetMap (Overpass, falling back to
 * Nominatim reverse geocoding) and stores new ones into `locations`.
 * Returns how many rows were inserted.
 */
export async function syncNearbyOsmVenues(
  latitude: number,
  longitude: number,
  radiusMeters: number,
): Promise<number> {
  const key = cellKey(latitude, longitude);
  const now = Date.now();
  const cachedUntil = syncedCells.get(key);
  if (cachedUntil && cachedUntil > now) {
    return 0;
  }

  let discovered = await fetchOverpassVenues(latitude, longitude, radiusMeters);
  if (discovered.length === 0) {
    const fallback = await fetchNominatimFallback(latitude, longitude);
    if (fallback) discovered = [fallback];
  }

  if (discovered.length === 0) {
    syncedCells.set(key, now + EMPTY_COOLDOWN_MS);
    return 0;
  }

  const pool = getDatabasePool();
  let inserted = 0;

  for (const venue of discovered) {
    const { rowCount } = await pool.query(
      `SELECT 1 FROM locations
        WHERE is_active
          AND LOWER(name) = LOWER($1)
          AND ${sqlDistanceMeters("latitude", "longitude", "$2", "$3")} <= 50
        LIMIT 1`,
      [venue.name, venue.latitude, venue.longitude],
    );
    if (rowCount && rowCount > 0) continue;

    await pool.query(
      `INSERT INTO locations (name, address, category, latitude, longitude)
       VALUES ($1, $2, $3, $4, $5)`,
      [venue.name, venue.address, venue.category, venue.latitude, venue.longitude],
    );
    inserted += 1;
  }

  syncedCells.set(key, now + CELL_CACHE_TTL_MS);
  return inserted;
}
