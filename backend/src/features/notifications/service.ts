import type { PoolClient } from "pg";
import { accountRestricted } from "@/lib/auth";
import { getDatabasePool, withTransaction } from "@/lib/database";
import { ApiError, notFound } from "@/lib/http";
import { findActiveCheckin } from "@/features/check-in/service";
import {
  photoUrl,
  serializeMyMoment,
  serializeVenue,
  type MomentRow,
  type VenueRow,
} from "@/features/check-in/serializers";
import { BLOCKED, MATCHED_ON_CHECKIN_PAIR } from "@/features/discovery/service";

/*
 * In-app notifications (UC-10). Not push notifications.
 * - The text never reveals who acted before a Match (C6).
 * - Opening one marks it read, then checks the target again: a notification
 *   never gives access that the person no longer has (Block, ended Match,
 *   ended check-in, Moment gone).
 * - Notifications from someone with a Block in either direction are hidden.
 */

type DbType = "LIKE" | "MATCH" | "MESSAGE" | "NEW_MOMENT" | "MOMENT_EXPIRED";

type NotificationRow = {
  notification_id: string;
  type: DbType;
  text: string;
  created_at: Date;
  read_at: Date | null;
  created_at_cursor: string;
};

export type NotificationCursor = { t: string; id: string };

/** OpenAPI `Notification`. */
function serializeNotification(row: NotificationRow) {
  return {
    id: row.notification_id,
    type: row.type.toLowerCase(),
    text: row.text,
    createdAt: row.created_at.toISOString(),
    readAt: row.read_at ? row.read_at.toISOString() : null,
  };
}

// ---------------------------------------------------------------------------
// Notifications Flip creates on its own: NEW_MOMENT, MOMENT_EXPIRED
// ---------------------------------------------------------------------------

/** Only Moments that expired this recently get a notification, so old ones are not backfilled. */
const EXPIRED_LOOKBACK = "24 hours";

/**
 * MOMENT_EXPIRED: one per Moment of mine that reached its 2 hours while still
 * shown (not deleted, hidden or removed with its check-in). Expiry is never
 * stored (NOW() >= expires_at), so the notifications are created here, when I
 * load my notifications; they are dated at the expiry time so the order is
 * right. The unique index uq_notifications_moment_expired makes this safe to
 * run on every load and from two requests at once.
 */
export async function createExpiredMomentNotifications(userId: string) {
  const pool = getDatabasePool();
  try {
    await pool.query(
      `INSERT INTO notifications (user_id, type, text, check_in_id, moment_id, created_at)
       SELECT m.user_id, 'MOMENT_EXPIRED',
              LEFT('Khoảnh khắc của bạn tại ' || l.name || ' đã hết hạn sau 2 giờ.', 255),
              m.check_in_id, m.moment_id, m.expires_at
         FROM moments m
         JOIN check_ins c ON c.check_in_id = m.check_in_id
         JOIN locations l ON l.location_id = c.location_id
        WHERE m.user_id = $1
          AND m.status = 'ACTIVE'
          AND m.expires_at <= NOW()
          AND m.expires_at > NOW() - INTERVAL '${EXPIRED_LOOKBACK}'
       ON CONFLICT (user_id, moment_id) WHERE type = 'MOMENT_EXPIRED' DO NOTHING`,
      [userId],
    );
  } catch (err) {
    // Fallback when migration 003 unique index has not been applied yet (PostgreSQL 42P10).
    if ((err as { code?: string })?.code !== "42P10") {
      throw err;
    }
    await pool.query(
      `INSERT INTO notifications (user_id, type, text, check_in_id, moment_id, created_at)
       SELECT m.user_id, 'MOMENT_EXPIRED',
              LEFT('Khoảnh khắc của bạn tại ' || l.name || ' đã hết hạn sau 2 giờ.', 255),
              m.check_in_id, m.moment_id, m.expires_at
         FROM moments m
         JOIN check_ins c ON c.check_in_id = m.check_in_id
         JOIN locations l ON l.location_id = c.location_id
        WHERE m.user_id = $1
          AND m.status = 'ACTIVE'
          AND m.expires_at <= NOW()
          AND m.expires_at > NOW() - INTERVAL '${EXPIRED_LOOKBACK}'
          AND NOT EXISTS (
            SELECT 1 FROM notifications n
             WHERE n.user_id = m.user_id
               AND n.moment_id = m.moment_id
               AND n.type = 'MOMENT_EXPIRED'
          )`,
      [userId],
    );
  }
}

/**
 * NEW_MOMENT: tells the people who can discover at the same venue that a new
 * Moment was posted there. The text names the venue only, never the author (C6).
 * Recipients have an active check-in at the venue with at least one live
 * Moment, are not restricted, have no Block with the author, and have not
 * already matched with the author on this pair of check-ins (C4).
 * Each recipient keeps at most one unread NEW_MOMENT per check-in: a newer
 * Moment moves it to the top (uq_notifications_new_moment_unread).
 */
export async function notifyNewMoment(params: {
  authorId: string;
  momentId: string;
  authorCheckinId: string;
  locationId: string;
}) {
  await getDatabasePool().query(
    `INSERT INTO notifications (user_id, type, text, actor_user_id, check_in_id, moment_id)
     SELECT c.user_id, 'NEW_MOMENT',
            LEFT('Có khoảnh khắc mới tại ' || l.name || '. Vào khám phá ngay!', 255),
            $1, c.check_in_id, $2
       FROM check_ins c
       JOIN users u ON u.user_id = c.user_id
       JOIN locations l ON l.location_id = c.location_id
      WHERE c.location_id = $3
        AND c.status = 'ACTIVE'
        AND c.user_id <> $1
        AND u.restricted_at IS NULL
        AND EXISTS (SELECT 1 FROM moments m
                     WHERE m.check_in_id = c.check_in_id
                       AND m.status = 'ACTIVE' AND m.expires_at > NOW())
        AND NOT ${BLOCKED("c.user_id", "$1::uuid")}
        AND NOT ${MATCHED_ON_CHECKIN_PAIR("$4::uuid", "c.check_in_id", "c.user_id", "$1::uuid")}
     ON CONFLICT (user_id, check_in_id) WHERE type = 'NEW_MOMENT' AND read_at IS NULL
     DO UPDATE SET created_at = NOW(),
                   text = EXCLUDED.text,
                   actor_user_id = EXCLUDED.actor_user_id,
                   moment_id = EXCLUDED.moment_id`,
    [params.authorId, params.momentId, params.locationId, params.authorCheckinId],
  );
}

// ---------------------------------------------------------------------------
// GET /notifications
// ---------------------------------------------------------------------------

export async function listNotifications(params: {
  userId: string;
  limit: number;
  cursor: NotificationCursor | null;
}) {
  const values: unknown[] = [params.userId];
  let after = "";
  if (params.cursor) {
    values.push(params.cursor.t, params.cursor.id);
    after = "AND (n.created_at, n.notification_id) < ($2::timestamptz, $3::uuid)";
  }
  values.push(params.limit + 1);

  const { rows } = await getDatabasePool().query<NotificationRow>(
    `SELECT n.notification_id, n.type, n.text, n.created_at, n.read_at,
            n.created_at::text AS created_at_cursor
       FROM notifications n
      WHERE n.user_id = $1
        AND (n.actor_user_id IS NULL OR NOT ${BLOCKED("$1", "n.actor_user_id")})
        ${after}
      ORDER BY n.created_at DESC, n.notification_id DESC
      LIMIT $${values.length}`,
    values,
  );

  const hasMore = rows.length > params.limit;
  const page = rows.slice(0, params.limit);
  const last = page[page.length - 1];
  return {
    data: page.map(serializeNotification),
    hasMore,
    next: hasMore && last ? { t: last.created_at_cursor, id: last.notification_id } : null,
  };
}

/** POST /notifications/read-all: marks every unread notification of mine read. Returns how many. */
export async function markAllRead(userId: string): Promise<number> {
  const { rowCount } = await getDatabasePool().query(
    "UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL",
    [userId],
  );
  return rowCount ?? 0;
}

/** Unread count for a badge. */
export async function countUnread(userId: string): Promise<number> {
  const { rows } = await getDatabasePool().query<{ count: string }>(
    `SELECT COUNT(*) AS count FROM notifications n
      WHERE n.user_id = $1 AND n.read_at IS NULL
        AND (n.actor_user_id IS NULL OR NOT ${BLOCKED("$1", "n.actor_user_id")})`,
    [userId],
  );
  return Number(rows[0].count);
}

// ---------------------------------------------------------------------------
// POST /notifications/{id}/open
// ---------------------------------------------------------------------------

type OpenRow = {
  type: DbType;
  actor_user_id: string | null;
  check_in_id: string | null;
  moment_id: string | null;
  match_id: string | null;
};

function momentUnavailable() {
  return new ApiError(410, "MOMENT_UNAVAILABLE", "Moment không còn khả dụng.");
}

function connectionClosed() {
  return new ApiError(410, "CONNECTION_CLOSED", "Kết nối này đã kết thúc.");
}

/** Discovery is allowed: not restricted and a check-in with at least one live Moment (B1). */
async function canDiscover(client: PoolClient, userId: string, restricted: boolean) {
  if (restricted) return false;
  const checkin = await findActiveCheckin(client, userId);
  return !!checkin && Number(checkin.active_moment_count) > 0;
}

/**
 * `like`: a live Moment of the person who liked me, in the check-in the Like
 * came from, passing every Discovery filter. Only while my check-in that
 * received the Like is still active.
 */
async function likeTarget(client: PoolClient, me: string, restricted: boolean, n: OpenRow, origin: string) {
  if (restricted) throw accountRestricted();
  if (!n.actor_user_id || !n.check_in_id || !n.moment_id) throw momentUnavailable();

  const mine = await findActiveCheckin(client, me);
  if (!mine) throw momentUnavailable();
  if (Number(mine.active_moment_count) === 0) {
    throw new ApiError(403, "ACTIVE_MOMENT_REQUIRED", "Hãy đăng Moment mới để tiếp tục khám phá.");
  }
  // The liked Moment must belong to my current check-in.
  const { rowCount: sameCheckin } = await client.query(
    "SELECT 1 FROM moments WHERE moment_id = $1 AND check_in_id = $2",
    [n.moment_id, mine.check_in_id],
  );
  if (!sameCheckin) throw momentUnavailable();

  const { rows } = await client.query<Omit<MomentRow, "status">>(
    `SELECT m.moment_id, m.image_url, m.caption, m.published_at, m.expires_at,
            l.location_id, l.name AS location_name, l.category AS location_category
       FROM moments m
       JOIN check_ins c ON c.check_in_id = m.check_in_id
       JOIN users u ON u.user_id = m.user_id
       JOIN locations l ON l.location_id = c.location_id
      WHERE m.user_id = $2
        AND m.check_in_id = $3
        AND c.status = 'ACTIVE'
        AND c.location_id = $4
        AND m.status = 'ACTIVE' AND m.expires_at > NOW()
        AND u.restricted_at IS NULL
        AND NOT ${BLOCKED("$1", "m.user_id")}
        AND NOT EXISTS (SELECT 1 FROM moment_interactions i
                         WHERE i.actor_user_id = $1 AND i.target_moment_id = m.moment_id)
        AND NOT EXISTS (SELECT 1 FROM moment_reports r
                         WHERE r.reporter_id = $1 AND r.moment_id = m.moment_id)
        AND NOT ${MATCHED_ON_CHECKIN_PAIR("$5::uuid", "c.check_in_id", "$1::uuid", "m.user_id")}
      ORDER BY m.published_at DESC, m.moment_id DESC
      LIMIT 1`,
    [me, n.actor_user_id, n.check_in_id, mine.location_id, mine.check_in_id],
  );
  const card = rows[0];
  if (!card) throw momentUnavailable();

  return {
    kind: "moment" as const,
    // A Card never includes the author's identity (C6).
    moment: {
      id: card.moment_id,
      photoUrl: photoUrl(origin, card.image_url),
      caption: card.caption,
      venue: serializeVenue(card as VenueRow),
      publishedAt: card.published_at.toISOString(),
      expiresAt: card.expires_at.toISOString(),
    },
  };
}

/** `match`, `message`: the Match must still be active and without a Block. */
async function chatTarget(client: PoolClient, me: string, n: OpenRow) {
  if (!n.match_id) throw connectionClosed();
  const { rowCount } = await client.query(
    `SELECT 1 FROM matches mt
      WHERE mt.match_id = $2 AND mt.ended_at IS NULL
        AND $1 IN (mt.user_1_id, mt.user_2_id)
        AND NOT EXISTS (SELECT 1 FROM user_blocks b
                         WHERE (b.blocker_id = mt.user_1_id AND b.blocked_id = mt.user_2_id)
                            OR (b.blocker_id = mt.user_2_id AND b.blocked_id = mt.user_1_id))`,
    [me, n.match_id],
  );
  if (!rowCount) throw connectionClosed();
  return { kind: "chat" as const, matchId: n.match_id };
}

/** `moment_expired`: my expired Moment, and whether I can keep discovering. */
async function expiredMomentTarget(
  client: PoolClient,
  me: string,
  restricted: boolean,
  n: OpenRow,
  origin: string,
) {
  if (!n.moment_id) throw notFound();
  const { rows } = await client.query<MomentRow>(
    `SELECT m.moment_id, m.image_url, m.caption, m.status, m.published_at, m.expires_at,
            l.location_id, l.name AS location_name, l.category AS location_category
       FROM moments m
       JOIN check_ins c ON c.check_in_id = m.check_in_id
       JOIN locations l ON l.location_id = c.location_id
      WHERE m.moment_id = $1 AND m.user_id = $2 AND m.status IN ('ACTIVE', 'HIDDEN')`,
    [n.moment_id, me],
  );
  if (!rows[0]) throw momentUnavailable();
  return {
    kind: "expired_moment" as const,
    expiredMoment: serializeMyMoment(rows[0], origin),
    canDiscover: await canDiscover(client, me, restricted),
  };
}

export async function openNotification(params: {
  userId: string;
  restricted: boolean;
  notificationId: string;
  origin: string;
}) {
  const { userId: me } = params;

  // Marked read even when the target turns out to be gone.
  const { rows } = await getDatabasePool().query<OpenRow>(
    `UPDATE notifications n SET read_at = COALESCE(n.read_at, NOW())
      WHERE n.notification_id = $1 AND n.user_id = $2
        AND (n.actor_user_id IS NULL OR NOT ${BLOCKED("$2", "n.actor_user_id")})
      RETURNING n.type, n.actor_user_id, n.check_in_id, n.moment_id, n.match_id`,
    [params.notificationId, me],
  );
  const notification = rows[0];
  if (!notification) throw notFound();

  return withTransaction(async (client) => {
    switch (notification.type) {
      case "LIKE":
        return likeTarget(client, me, params.restricted, notification, params.origin);
      case "MATCH":
      case "MESSAGE":
        return chatTarget(client, me, notification);
      case "NEW_MOMENT":
        if (params.restricted) throw accountRestricted();
        // No live Moment of my own any more: invite me to post one instead of an error.
        return (await canDiscover(client, me, false))
          ? { kind: "discovery" as const }
          : { kind: "post_prompt" as const };
      case "MOMENT_EXPIRED":
        return expiredMomentTarget(client, me, params.restricted, notification, params.origin);
    }
  });
}
