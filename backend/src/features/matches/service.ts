import { getDatabasePool } from "@/lib/database";
import { notFound } from "@/lib/http";
import { avatarUrl } from "@/features/check-in/serializers";

export type MatchCursor = {
  t: string;
  id: string;
};

type MatchRow = {
  match_id: string;
  matched_at: Date;
  activity_cursor: string;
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

/**
 * B6, C2, C3, C4 and C6:
 * A Match is visible only to its participants while active
 * and when neither participant has blocked the other.
 *
 * Check-in validity and account restriction do not
 * terminate existing Matches.
 */
const VISIBLE_MATCHES = `
  WITH visible_matches AS (
    SELECT
      mt.match_id,
      mt.matched_at,
      u.user_id AS partner_id,
      u.display_name,
      u.avatar_url,
      u.bio,
      u.interests,
      lm.message_id AS last_message_id,
      lm.sender_id AS last_message_sender_id,
      lm.content AS last_message_content,
      lm.sent_at AS last_message_sent_at,
      GREATEST(
        mt.matched_at,
        COALESCE(lm.sent_at, mt.matched_at)
      ) AS activity_at
    FROM matches mt
    JOIN users u
      ON u.user_id = CASE
        WHEN mt.user_1_id = $1 THEN mt.user_2_id
        ELSE mt.user_1_id
      END
    LEFT JOIN LATERAL (
      SELECT message_id, sender_id, content, sent_at
      FROM messages
      WHERE match_id = mt.match_id
      ORDER BY sent_at DESC, message_id DESC
      LIMIT 1
    ) lm ON TRUE
    WHERE mt.ended_at IS NULL
      AND (
        mt.user_1_id = $1 OR mt.user_2_id = $1
      )
      AND NOT EXISTS (
        SELECT 1
        FROM user_blocks b
        WHERE (
          b.blocker_id = mt.user_1_id
          AND b.blocked_id = mt.user_2_id
        ) OR (
          b.blocker_id = mt.user_2_id
          AND b.blocked_id = mt.user_1_id
        )
      )
  )
`;

const MATCH_COLUMNS = `
  *,
  to_char(
    activity_at AT TIME ZONE 'UTC',
    'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
  ) AS activity_cursor
`;

export function serializeMatch(row: MatchRow, origin: string) {
  return {
    id: row.match_id,
    createdAt: row.matched_at.toISOString(),
    partner: {
      userId: row.partner_id,
      displayName: row.display_name,
      avatarUrl: avatarUrl(origin, row.avatar_url),
      bio: row.bio,
      interests: row.interests,
    },
    lastMessage: row.last_message_id
      ? {
          id: row.last_message_id,
          matchId: row.match_id,
          senderId: row.last_message_sender_id,
          content: row.last_message_content,
          createdAt:
            row.last_message_sent_at!.toISOString(),
        }
      : null,
  };
}

/**
 * GET /matches
 * Return active Matches ordered by latest activity.
 */
export async function listMatches(params: {
  userId: string;
  limit: number;
  cursor: MatchCursor | null;
}): Promise<MatchRow[]> {
  const { userId, limit, cursor } = params;

  const { rows } = await getDatabasePool().query<MatchRow>(
    `${VISIBLE_MATCHES}
     SELECT ${MATCH_COLUMNS}
     FROM visible_matches
     WHERE (
       $2::timestamptz IS NULL
       OR (activity_at, match_id)
          < ($2::timestamptz, $3::uuid)
     )
     ORDER BY activity_at DESC, match_id DESC
     LIMIT $4`,
    [
      userId,
      cursor?.t ?? null,
      cursor?.id ?? null,
      limit + 1,
    ],
  );

  return rows;
}

/**
 * GET /matches/{matchId}
 * Return one authorized active Match.
 */
export async function getMatch(
  userId: string,
  matchId: string,
  origin: string,
) {
  const { rows } = await getDatabasePool().query<MatchRow>(
    `${VISIBLE_MATCHES}
     SELECT ${MATCH_COLUMNS}
     FROM visible_matches
     WHERE match_id = $2`,
    [userId, matchId],
  );

  if (rows.length === 0) {
    throw notFound();
  }

  return serializeMatch(rows[0], origin);
}