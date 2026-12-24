import type { PoolClient } from "pg";
import { accountRestricted } from "@/lib/auth";
import { getDatabasePool, withTransaction } from "@/lib/database";
import { ApiError, isUuid, notFound } from "@/lib/http";
import { findActiveCheckin } from "@/features/check-in/service";
import { avatarUrl } from "@/features/check-in/serializers";
import type { CheckinRow, MomentRow } from "@/features/check-in/serializers";

/*
 * Discovery rules (docs/Use_Case_Scenarios.md 5.1.B and C):
 * - Only a user with a valid check-in (at least one live Moment) who is not
 *   restricted can use Discovery, and only at that check-in's venue (B1).
 * - The deck shows other people's live Moments at the same venue, without
 *   deleted/hidden/removed ones, Moments I passed, liked or reported, and
 *   people with a Block in either direction (B2, B3, B8, C3).
 * - A Like targets the other account within the pair of current check-ins
 *   (B4). Two Likes on the same pair of check-ins create one Match (B6).
 * - After an Unmatch, the same pair of check-ins cannot connect again or see
 *   each other in Discovery (C4).
 */

export type DeckCursor = { t: string; id: string };

export type CardRow = Omit<MomentRow, "status"> & { published_at_cursor: string };

function checkinRequired(message = "Hãy đăng một khoảnh khắc tại địa điểm để bắt đầu khám phá.") {
  return new ApiError(403, "CHECKIN_REQUIRED", message);
}

function activeMomentRequired() {
  return new ApiError(403, "ACTIVE_MOMENT_REQUIRED", "Hãy đăng Moment mới để tiếp tục khám phá.");
}

function momentUnavailable() {
  return new ApiError(410, "MOMENT_UNAVAILABLE", "Khoảnh khắc này không còn khả dụng.");
}

/** The caller's check-in if Discovery is allowed, otherwise throws 403. */
async function requireDiscoveryCheckin(client: PoolClient, userId: string): Promise<CheckinRow> {
  const checkin = await findActiveCheckin(client, userId);
  if (!checkin) throw checkinRequired();
  if (Number(checkin.active_moment_count) === 0) throw activeMomentRequired();
  return checkin;
}

/** SQL: true when a Block exists between $me and the given user column. */
export const BLOCKED = (me: string, other: string) => `EXISTS (
  SELECT 1 FROM user_blocks b
   WHERE (b.blocker_id = ${me} AND b.blocked_id = ${other})
      OR (b.blocker_id = ${other} AND b.blocked_id = ${me}))`;

/** C4: both participants need new check-ins after Unmatch. */
export const MATCHED_ON_CHECKIN_PAIR = (
  a: string,
  b: string,
  me: string,
  other: string,
) => `EXISTS (
  SELECT 1 FROM matches mt
  WHERE mt.user_1_id = LEAST(${me}, ${other})
    AND mt.user_2_id = GREATEST(${me}, ${other})
    AND (
      (
        ${a} IN (mt.user_1_check_in_id, mt.user_2_check_in_id)
        AND
        ${b} IN (mt.user_1_check_in_id, mt.user_2_check_in_id)
      )
      OR (
        mt.end_reason = 'UNMATCH'
        AND (
          ${a} IN (mt.user_1_check_in_id, mt.user_2_check_in_id)
          OR
          ${b} IN (mt.user_1_check_in_id, mt.user_2_check_in_id)
        )
      )
    ))`;

// ---------------------------------------------------------------------------
// GET /discovery/deck (UC-07)
// ---------------------------------------------------------------------------

export async function getDeck(params: {
  userId: string;
  restricted: boolean;
  limit: number;
  cursor: DeckCursor | null;
}): Promise<CardRow[]> {
  if (params.restricted) throw accountRestricted();

  return withTransaction(async (client) => {
    const checkin = await requireDiscoveryCheckin(client, params.userId);

    const values: unknown[] = [params.userId, checkin.location_id, checkin.check_in_id];
    let after = "";
    if (params.cursor) {
      values.push(params.cursor.t, params.cursor.id);
      after = `AND (m.published_at, m.moment_id) < ($4::timestamptz, $5::uuid)`;
    }
    values.push(params.limit + 1);

    const { rows } = await client.query<CardRow>(
      `SELECT m.moment_id, m.image_url, m.caption, m.published_at, m.expires_at,
              m.published_at::text AS published_at_cursor,
              l.location_id, l.name AS location_name, l.category AS location_category
       FROM moments m
       JOIN check_ins c ON c.check_in_id = m.check_in_id
       JOIN users u ON u.user_id = m.user_id
       JOIN locations l ON l.location_id = c.location_id
       WHERE c.location_id = $2
         AND c.status = 'ACTIVE'
         AND m.user_id <> $1
         AND m.status = 'ACTIVE' AND m.expires_at > NOW()
         AND u.restricted_at IS NULL
         AND NOT ${BLOCKED("$1", "m.user_id")}
         AND NOT EXISTS (SELECT 1 FROM moment_interactions i
                          WHERE i.actor_user_id = $1 AND i.target_moment_id = m.moment_id)
         AND NOT EXISTS (SELECT 1 FROM moment_reports r
                          WHERE r.reporter_id = $1 AND r.moment_id = m.moment_id)
         AND NOT ${MATCHED_ON_CHECKIN_PAIR("$3::uuid", "c.check_in_id", "$1::uuid", "m.user_id")}
         ${after}
       ORDER BY m.published_at DESC, m.moment_id DESC
       LIMIT $${values.length}`,
      values,
    );
    return rows;
  });
}

// ---------------------------------------------------------------------------
// POST /moments/{momentId}/reactions (UC-09, UC-21)
// ---------------------------------------------------------------------------

export type ReactionType = "like" | "pass";
type CurrentState = "liked" | "passed" | "reported" | "matched";

type MatchRow = {
  match_id: string;
  matched_at: Date;
  partner_id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  interests: string[];
  last_message_id: string | null;
  last_message_sender_id: string | null;
  last_message_content: string | null;
  last_message_sent_at: Date | null;
};

export type ReactionResult = {
  status: 200 | 201;
  body: {
    type: ReactionType;
    matched: boolean;
    match: ReturnType<typeof serializeMatch> | null;
    actionApplied: boolean;
    currentState: CurrentState;
  };
};

/** OpenAPI `Match`: the partner's profile is visible only after a Match (C6). */
function serializeMatch(row: MatchRow) {
  return {
    id: row.match_id,
    createdAt: row.matched_at.toISOString(),
    partner: {
      userId: row.partner_id,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      bio: row.bio,
      interests: row.interests,
    },
    lastMessage: row.last_message_id
      ? {
          id: row.last_message_id,
          matchId: row.match_id,
          senderId: row.last_message_sender_id,
          content: row.last_message_content,
          createdAt: row.last_message_sent_at!.toISOString(),
        }
      : null,
  };
}

/** The active Match between two users, seen from `me`, or null. */
async function findActiveMatch(client: PoolClient, me: string, other: string): Promise<MatchRow | null> {
  const { rows } = await client.query<MatchRow>(
    `SELECT mt.match_id, mt.matched_at,
            u.user_id AS partner_id, u.display_name, u.avatar_url, u.bio, u.interests,
            lm.message_id AS last_message_id, lm.sender_id AS last_message_sender_id,
            lm.content AS last_message_content, lm.sent_at AS last_message_sent_at
     FROM matches mt
     JOIN users u ON u.user_id = $2
     LEFT JOIN LATERAL (
       SELECT message_id, sender_id, content, sent_at FROM messages
        WHERE match_id = mt.match_id ORDER BY sent_at DESC LIMIT 1
     ) lm ON TRUE
     WHERE mt.ended_at IS NULL
       AND mt.user_1_id = LEAST($1::uuid, $2::uuid)
       AND mt.user_2_id = GREATEST($1::uuid, $2::uuid)`,
    [me, other],
  );
  return rows[0] ?? null;
}

function result(
  status: 200 | 201,
  type: ReactionType,
  currentState: CurrentState,
  match: MatchRow | null = null,
): ReactionResult {
  return {
    status,
    body: {
      type,
      matched: currentState === "matched",
      match: match ? serializeMatch(match) : null,
      actionApplied: status === 201,
      currentState,
    },
  };
}

/**
 * Re-check access to a Match contained in a stored Reaction response.
 * Rules C3, C4 and C5: replay must not restore revoked access.
 */
export async function validateReactionReplay(
  userId: string,
  body: unknown,
): Promise<void> {
  const reaction = body as {
    matched?: unknown;
    match?: { id?: unknown } | null;
  } | null;

  // Responses without Match data do not expose a partner profile.
  if (reaction?.match == null && reaction?.matched !== true) {
    return;
  }

  const matchId = reaction?.match?.id;

  if (typeof matchId !== "string" || !isUuid(matchId)) {
    throw momentUnavailable();
  }

  const { rows } = await getDatabasePool().query(
    `SELECT 1
     FROM matches mt
     WHERE mt.match_id = $1
       AND mt.ended_at IS NULL
       AND (mt.user_1_id = $2 OR mt.user_2_id = $2)
       AND NOT ${BLOCKED("mt.user_1_id", "mt.user_2_id")}`,
    [matchId, userId],
  );

  if (rows.length === 0) {
    throw momentUnavailable();
  }
}

export async function react(params: {
  userId: string;
  momentId: string;
  type: ReactionType;
  origin: string;
}): Promise<ReactionResult> {
  const outcome = await reactInTransaction(params);
  const partner = outcome.body.match?.partner;
  if (partner) partner.avatarUrl = avatarUrl(params.origin, partner.avatarUrl);
  return outcome;
}

function reactInTransaction(params: { userId: string; momentId: string; type: ReactionType }) {
  const { userId: me, momentId, type } = params;

  return withTransaction(async (client): Promise<ReactionResult> => {
    const findTarget = () => client.query<{
      author_id: string;
      check_in_id: string;
      location_id: string;
      moment_status: string;
      live: boolean;
      check_in_status: string;
    }>(
      `SELECT m.user_id AS author_id, m.check_in_id, c.location_id, m.status AS moment_status,
              (m.expires_at > statement_timestamp()) AS live, c.status AS check_in_status
       FROM moments m JOIN check_ins c ON c.check_in_id = m.check_in_id
       WHERE m.moment_id = $1`,
      [momentId],
    );
    const { rows: targets } = await findTarget();
    const initialTarget = targets[0];
    if (!initialTarget || initialTarget.author_id === me) throw notFound();
    const author = initialTarget.author_id;

    // Lock both accounts in a fixed order, so two people liking each other at
    // the same time still create exactly one Match (UC-09) without deadlocks.
    const { rows: people } = await client.query<{ user_id: string; restricted_at: Date | null }>(
      "SELECT user_id, restricted_at FROM users WHERE user_id = ANY($1::uuid[]) ORDER BY user_id FOR UPDATE",
      [[me, author]],
    );
    const meRow = people.find((p) => p.user_id === me);
    const authorRow = people.find((p) => p.user_id === author);
    if (!meRow) throw new ApiError(401, "UNAUTHENTICATED", "Cần đăng nhập để tiếp tục.");
    if (meRow.restricted_at) throw accountRestricted();

    // C3: Block must be checked before returning any previous reaction.
    const blocked = await client.query(
      `SELECT ${BLOCKED("$1::uuid", "$2::uuid")} AS blocked`,
      [me, author],
    );
    if (blocked.rows[0].blocked) throw momentUnavailable();

    // Repeated calls keep the existing state (200, actionApplied: false).
    const reported = await client.query(
      "SELECT 1 FROM moment_reports WHERE reporter_id = $1 AND moment_id = $2",
      [me, momentId],
    );
    if (reported.rowCount) return result(200, type, "reported");

    const { rows: previous } = await client.query<{ action_type: "LIKE" | "PASS" }>(
      "SELECT action_type FROM moment_interactions WHERE actor_user_id = $1 AND target_moment_id = $2",
      [me, momentId],
    );
    if (previous[0]?.action_type === "PASS") return result(200, type, "passed");
    if (previous[0]?.action_type === "LIKE") {
      // UC-21: after a Like, moving to the next card does not record a Pass.
      const match = await findActiveMatch(client, me, author);
      return result(200, type, match ? "matched" : "liked", match);
    }

    // New reaction: re-check access before acting (B2, UC-09 step 1).
    const { rows: currentTargets } = await findTarget();
    const target = currentTargets[0];
    if (!target || target.author_id !== author) throw momentUnavailable();

    const mine = await requireDiscoveryCheckin(client, me);
    const momentLive =
      target.moment_status === "ACTIVE" && target.live && target.check_in_status === "ACTIVE";
    if (!momentLive || !authorRow || authorRow.restricted_at) throw momentUnavailable();
    if (target.location_id !== mine.location_id) {
      throw checkinRequired("Bạn cần có check-in hợp lệ tại địa điểm này.");
    }
    const closedPair = await client.query(
      `SELECT ${MATCHED_ON_CHECKIN_PAIR("$1::uuid", "$2::uuid", "$3::uuid", "$4::uuid")} AS closed`,
      [mine.check_in_id, target.check_in_id, me, author],
    );
    if (closedPair.rows[0].closed) throw momentUnavailable();

    await client.query(
      `INSERT INTO moment_interactions (actor_user_id, target_moment_id, action_type)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [me, momentId, type === "like" ? "LIKE" : "PASS"],
    );
    if (type === "pass") return result(201, "pass", "passed");

    // Like the account within this pair of check-ins (B4). A second Like on
    // another Moment of the same person keeps the existing state.
    const inserted = await client.query<{ like_id: string }>(
      `INSERT INTO likes (liker_id, liker_check_in_id, liked_user_id, liked_check_in_id, source_moment_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (liker_check_in_id, liked_check_in_id) DO NOTHING
       RETURNING like_id`,
      [me, mine.check_in_id, author, target.check_in_id, momentId],
    );
    if (inserted.rowCount === 0) {
      const match = await findActiveMatch(client, me, author);
      return result(200, "like", match ? "matched" : "liked", match);
    }
    const myLikeId = inserted.rows[0].like_id;

    const { rows: reciprocal } = await client.query<{ like_id: string }>(
      `SELECT like_id FROM likes
        WHERE liker_check_in_id = $1 AND liked_check_in_id = $2 AND status = 'PENDING'`,
      [target.check_in_id, mine.check_in_id],
    );

    if (reciprocal.length === 0) {
      // Notify the author without revealing who liked them (C6).
      await client.query(
        `INSERT INTO notifications (user_id, type, text, actor_user_id, check_in_id, moment_id)
         VALUES ($1, 'LIKE', 'Có người vừa thích khoảnh khắc của bạn.', $2, $3, $4)`,
        [author, me, mine.check_in_id, momentId],
      );
      return result(201, "like", "liked");
    }

    // Mutual Like -> one Match per pair of accounts (B6).
    await client.query("UPDATE likes SET status = 'MATCHED' WHERE like_id = ANY($1::uuid[])", [
      [myLikeId, reciprocal[0].like_id],
    ]);
    let match = await findActiveMatch(client, me, author);
    if (!match) {
      const meFirst = me.toLowerCase() < author.toLowerCase();
      const { rows: created } = await client.query<{ match_id: string }>(
        `INSERT INTO matches (user_1_id, user_1_check_in_id, user_2_id, user_2_check_in_id, location_id)
         VALUES ($1, $2, $3, $4, $5) RETURNING match_id`,
        meFirst
          ? [me, mine.check_in_id, author, target.check_in_id, mine.location_id]
          : [author, target.check_in_id, me, mine.check_in_id, mine.location_id],
      );
      await client.query(
        `INSERT INTO notifications (user_id, type, text, actor_user_id, match_id) VALUES
           ($1, 'MATCH', 'Bạn có một kết nối mới! Hãy bắt đầu trò chuyện.', $2, $3),
           ($2, 'MATCH', 'Bạn có một kết nối mới! Hãy bắt đầu trò chuyện.', $1, $3)`,
        [me, author, created[0].match_id],
      );
      match = await findActiveMatch(client, me, author);
    }
    return result(201, "like", "matched", match);
  });
}
