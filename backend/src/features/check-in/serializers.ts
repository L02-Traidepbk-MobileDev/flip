/**
 * Maps database rows to the OpenAPI response shapes
 * (Venue, Checkin, MyMoment). Status values are lower-case in the API.
 */

export type VenueRow = {
  location_id: string;
  location_name: string;
  location_category: string;
  location_latitude?: number | string | null;
  location_longitude?: number | string | null;
};

export type CheckinRow = VenueRow & {
  check_in_id: string;
  started_at: Date;
  active_moment_count: number | string;
};

export type MomentRow = VenueRow & {
  moment_id: string;
  image_url: string;
  caption: string | null;
  status: "ACTIVE" | "DELETED" | "HIDDEN" | "REMOVED";
  published_at: Date;
  expires_at: Date;
};

export function serializeVenue(row: VenueRow) {
  const lat = row.location_latitude != null ? Number(row.location_latitude) : undefined;
  const lon = row.location_longitude != null ? Number(row.location_longitude) : undefined;
  return {
    id: row.location_id,
    name: row.location_name,
    category: row.location_category.toLowerCase(),
    ...(Number.isFinite(lat) ? { latitude: lat } : {}),
    ...(Number.isFinite(lon) ? { longitude: lon } : {}),
  };
}

export function serializeCheckin(row: CheckinRow) {
  return {
    id: row.check_in_id,
    venue: serializeVenue(row),
    startedAt: row.started_at.toISOString(),
    activeMomentCount: Number(row.active_moment_count),
  };
}

/** Builds the public photo URL from the stored key and the request's origin. */
export function photoUrl(origin: string, storageKey: string) {
  return `${origin}/api/v1/media/${storageKey}`;
}

/** users.avatar_url holds a storage key for uploaded avatars; anything else is returned as is. */
export function avatarUrl(origin: string, stored: string | null): string | null {
  return stored && /^avatars\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(stored) ? photoUrl(origin, stored) : stored;
}

function myMomentStatus(row: MomentRow, now: Date) {
  switch (row.status) {
    case "ACTIVE":
      return row.expires_at <= now ? "expired" : "active";
    case "HIDDEN":
      return "hidden";
    default:
      return "deleted";
  }
}

/** MyMoment: a Moment as its owner sees it (includes its status). */
export function serializeMyMoment(row: MomentRow, origin: string, now = new Date()) {
  return {
    id: row.moment_id,
    photoUrl: photoUrl(origin, row.image_url),
    caption: row.caption,
    venue: serializeVenue(row),
    publishedAt: row.published_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    status: myMomentStatus(row, now),
  };
}
