import type { PoolClient } from "pg";
import { accountRestricted } from "@/lib/auth";
import { getDatabasePool, withTransaction } from "@/lib/database";
import { RULES } from "@/lib/env";
import { distanceMeters, sqlDistanceMeters } from "@/lib/geo";
import { ApiError, notFound, validationError } from "@/lib/http";
import type { CheckinRow, MomentRow } from "./serializers";
import { serializeCheckin } from "./serializers";
import { syncNearbyOsmVenues } from "./osmDiscovery";

/*
 * Check-in rules (docs/Use_Case_Scenarios.md 5.1.A):
 * - A check-in is created only together with its first successful Moment (A3).
 * - One current check-in per account (A5). It is valid while it has at least
 *   one ACTIVE Moment that has not expired. When none is left, the check-in
 *   ends and the next successful post starts a new one (A6, UC-06, UC-22).
 * - Posting at the same venue adds a Moment to the current check-in (A6).
 *   Posting at another venue needs confirmation; only a successful post ends
 *   the old check-in and removes its Moments (A7).
 * - Ending a check-in expires its pending Likes; Matches are kept (B5, UC-04).
 */

type EndReason = "CANCELLED" | "SWITCHED" | "NO_VALID_MOMENT" | "RESTRICTED";

const CHECKIN_SELECT = `
  SELECT c.check_in_id, c.started_at, c.location_id,
         l.name AS location_name, l.category AS location_category,
         l.latitude::double precision AS location_latitude,
         l.longitude::double precision AS location_longitude,
         (SELECT count(*) FROM moments m
           WHERE m.check_in_id = c.check_in_id
             AND m.status = 'ACTIVE' AND m.expires_at > NOW()) AS active_moment_count
  FROM check_ins c
  JOIN locations l ON l.location_id = c.location_id`;

const MOMENT_SELECT = `
  SELECT m.moment_id, m.image_url, m.caption, m.status, m.published_at, m.expires_at,
         l.location_id, l.name AS location_name, l.category AS location_category,
         l.latitude::double precision AS location_latitude,
         l.longitude::double precision AS location_longitude
  FROM moments m
  JOIN check_ins c ON c.check_in_id = m.check_in_id
  JOIN locations l ON l.location_id = c.location_id`;

/**
 * Locks the user's row for the rest of the transaction so that this user's
 * check-in changes (post, cancel, delete, like) run one at a time.
 */
export async function lockUser(client: PoolClient, userId: string) {
  const { rows } = await client.query<{ restricted_at: Date | null }>(
    "SELECT restricted_at FROM users WHERE user_id = $1 FOR UPDATE",
    [userId],
  );
  if (rows.length === 0) {
    throw new ApiError(401, "UNAUTHENTICATED", "Cần đăng nhập để tiếp tục.");
  }
  return { restricted: rows[0].restricted_at !== null };
}

/** The user's ACTIVE check-in row, even if it has no valid Moment left. */
export async function findActiveCheckin(client: PoolClient, userId: string): Promise<CheckinRow | null> {
  const { rows } = await client.query<CheckinRow>(
    `${CHECKIN_SELECT} WHERE c.user_id = $1 AND c.status = 'ACTIVE'`,
    [userId],
  );
  return rows[0] ?? null;
}

/** Ends a check-in, removes its visible Moments and expires its pending Likes. */
export async function endCheckin(client: PoolClient, checkInId: string, reason: EndReason) {
  await client.query(
    `UPDATE check_ins
        SET status = 'ENDED', ended_at = GREATEST(NOW(), started_at), end_reason = $2
      WHERE check_in_id = $1 AND status = 'ACTIVE'`,
    [checkInId, reason],
  );
  if (reason !== "NO_VALID_MOMENT") {
    await client.query(
      `UPDATE moments SET status = 'REMOVED', status_changed_at = NOW()
        WHERE check_in_id = $1 AND status = 'ACTIVE' AND expires_at > NOW()`,
      [checkInId],
    );
  }
  await client.query(
    `UPDATE likes SET status = 'EXPIRED'
      WHERE status = 'PENDING' AND (liker_check_in_id = $1 OR liked_check_in_id = $1)`,
    [checkInId],
  );
}

/**
 * Returns the user's valid current check-in. An ACTIVE check-in whose Moments
 * have all expired or been deleted is ended here (A6) and null is returned.
 * Call inside a transaction after lockUser().
 */
export async function settleCurrentCheckin(client: PoolClient, userId: string): Promise<CheckinRow | null> {
  const current = await findActiveCheckin(client, userId);
  if (current && Number(current.active_moment_count) === 0) {
    await endCheckin(client, current.check_in_id, "NO_VALID_MOMENT");
    return null;
  }
  return current;
}

// ---------------------------------------------------------------------------
// GET /venues
// ---------------------------------------------------------------------------

export type VenueSuggestionRow = {
  location_id: string;
  location_name: string;
  location_category: string;
  location_latitude: number;
  location_longitude: number;
  distance: number;
};

async function queryNearbyVenuesFromDb(params: {
  latitude: number;
  longitude: number;
  query: string | null;
  limit: number;
  offset: number;
}) {
  const values: unknown[] = [params.latitude, params.longitude, RULES.geofenceMaxMeters];
  let nameFilter = "";
  if (params.query) {
    values.push(`%${params.query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    nameFilter = `AND v.location_name ILIKE $${values.length}`;
  }
  values.push(params.limit + 1, params.offset);

  const { rows } = await getDatabasePool().query<VenueSuggestionRow>(
    `SELECT * FROM (
       SELECT l.location_id, l.name AS location_name, l.category AS location_category,
              l.latitude::double precision AS location_latitude,
              l.longitude::double precision AS location_longitude,
              l.radius_meters, ${sqlDistanceMeters("l.latitude", "l.longitude", "$1", "$2")} AS distance
       FROM locations l
       WHERE l.is_active
     ) v
     WHERE v.distance <= LEAST(v.radius_meters, $3) ${nameFilter}
     ORDER BY v.distance, v.location_id
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return rows;
}

export async function listNearbyVenues(params: {
  latitude: number;
  longitude: number;
  query: string | null;
  limit: number;
  offset: number;
}) {
  const rows = await queryNearbyVenuesFromDb(params);
  if (rows.length > 0 || params.query || params.offset > 0) {
    return rows;
  }

  const inserted = await syncNearbyOsmVenues(
    params.latitude,
    params.longitude,
    RULES.geofenceMaxMeters,
  );
  if (inserted > 0) {
    return queryNearbyVenuesFromDb(params);
  }
  return rows;
}

/** Location id of the user's valid current check-in (read-only, no locking). */
export async function currentValidLocationId(userId: string): Promise<string | null> {
  const { rows } = await getDatabasePool().query<{ location_id: string }>(
    `SELECT c.location_id FROM check_ins c
      WHERE c.user_id = $1 AND c.status = 'ACTIVE'
        AND EXISTS (SELECT 1 FROM moments m
                     WHERE m.check_in_id = c.check_in_id
                       AND m.status = 'ACTIVE' AND m.expires_at > NOW())`,
    [userId],
  );
  return rows[0]?.location_id ?? null;
}

// ---------------------------------------------------------------------------
// GET / DELETE /checkins/current, GET /checkins/current/moments
// ---------------------------------------------------------------------------

export async function getCheckinStatus(userId: string) {
  return withTransaction(async (client) => {
    const { restricted } = await lockUser(client, userId);
    const checkin = await settleCurrentCheckin(client, userId);
    return {
      checkin: checkin ? serializeCheckin(checkin) : null,
      restricted,
      canDiscover: checkin !== null && !restricted,
    };
  });
}

/** UC-04. Ending an already-ended check-in is not an error. */
export async function cancelCheckin(userId: string) {
  await withTransaction(async (client) => {
    await lockUser(client, userId);
    const current = await findActiveCheckin(client, userId);
    if (current) {
      await endCheckin(client, current.check_in_id, "CANCELLED");
    }
  });
}

/** UC-22: the Moments of the current check-in (active, expired and hidden). */
export async function listCurrentMoments(userId: string): Promise<MomentRow[]> {
  return withTransaction(async (client) => {
    await lockUser(client, userId);
    const checkin = await settleCurrentCheckin(client, userId);
    if (!checkin) return [];
    const { rows } = await client.query<MomentRow>(
      `${MOMENT_SELECT}
       WHERE m.check_in_id = $1 AND m.status IN ('ACTIVE', 'HIDDEN')
       ORDER BY m.published_at DESC, m.moment_id DESC`,
      [checkin.check_in_id],
    );
    return rows;
  });
}

// ---------------------------------------------------------------------------
// POST /moments (UC-05)
// ---------------------------------------------------------------------------

export type CreateMomentInput = {
  userId: string;
  momentId: string;
  venueId: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  verifiedAt: Date;
  caption: string | null;
  confirmVenueSwitch: boolean;
  photo: { storageKey: string; mimeType: string; sizeBytes: number };
};

export async function createMoment(input: CreateMomentInput) {
  return withTransaction(async (client) => {
    const { restricted } = await lockUser(client, input.userId);
    if (restricted) throw accountRestricted();

    const { rows: venues } = await client.query<{
      latitude: string;
      longitude: string;
      radius_meters: number;
    }>(
      "SELECT latitude, longitude, radius_meters FROM locations WHERE location_id = $1 AND is_active",
      [input.venueId],
    );
    const venue = venues[0];
    if (!venue) {
      throw validationError([{ field: "venueId", issue: "địa điểm không tồn tại" }]);
    }

    const distance = distanceMeters(
      input.latitude,
      input.longitude,
      Number(venue.latitude),
      Number(venue.longitude),
    );
    if (distance > Math.min(venue.radius_meters, RULES.geofenceMaxMeters)) {
      throw new ApiError(
        422,
        "VENUE_OUT_OF_RANGE",
        `Địa điểm phải nằm trong bán kính ${RULES.geofenceMaxMeters} m từ vị trí hiện tại.`,
      );
    }

    const current = await settleCurrentCheckin(client, input.userId);
    let checkInId: string;
    if (current && current.location_id === input.venueId) {
      checkInId = current.check_in_id; // A6: add to the current check-in
    } else {
      if (current) {
        if (!input.confirmVenueSwitch) {
          throw new ApiError(
            409,
            "VENUE_SWITCH_CONFIRMATION_REQUIRED",
            "Đăng tại địa điểm mới sẽ kết thúc check-in cũ. Hãy xác nhận để tiếp tục.",
            { meta: { currentCheckin: serializeCheckin(current) } },
          );
        }
        await endCheckin(client, current.check_in_id, "SWITCHED"); // A7
      }
      const { rows } = await client.query<{ check_in_id: string }>(
        "INSERT INTO check_ins (user_id, location_id) VALUES ($1, $2) RETURNING check_in_id",
        [input.userId, input.venueId],
      );
      checkInId = rows[0].check_in_id;
    }

    await client.query(
      `INSERT INTO moments (
         moment_id, check_in_id, user_id, image_url, image_mime_type, image_size_bytes, caption,
         verified_latitude, verified_longitude, gps_accuracy_meters, distance_meters, location_verified_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        input.momentId,
        checkInId,
        input.userId,
        input.photo.storageKey,
        input.photo.mimeType,
        input.photo.sizeBytes,
        input.caption,
        input.latitude,
        input.longitude,
        input.accuracy,
        Math.round(distance * 100) / 100,
        input.verifiedAt,
      ],
    );

    const checkin = await findActiveCheckin(client, input.userId);
    const { rows: moments } = await client.query<MomentRow>(`${MOMENT_SELECT} WHERE m.moment_id = $1`, [
      input.momentId,
    ]);
    return { checkin: checkin!, moment: moments[0] };
  });
}

// ---------------------------------------------------------------------------
// DELETE /moments/{momentId} (UC-06)
// ---------------------------------------------------------------------------

/**
 * Deletes one of the user's Moments. If it was the last valid one, the
 * check-in ends (UC-06) and `checkin` is null. Deleting twice is not an error.
 */
export async function deleteMoment(userId: string, momentId: string) {
  return withTransaction(async (client) => {
    await lockUser(client, userId);
    const { rowCount } = await client.query("SELECT 1 FROM moments WHERE moment_id = $1 AND user_id = $2", [
      momentId,
      userId,
    ]);
    if (rowCount === 0) throw notFound();

    await client.query(
      `UPDATE moments SET status = 'DELETED', status_changed_at = NOW()
        WHERE moment_id = $1 AND status = 'ACTIVE'`,
      [momentId],
    );
    const checkin = await settleCurrentCheckin(client, userId);
    return { checkin: checkin ? serializeCheckin(checkin) : null };
  });
}
