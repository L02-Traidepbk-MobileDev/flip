import type { PoolClient } from "pg";
import { withTransaction } from "@/lib/database";
import { ApiError, notFound } from "@/lib/http";

export type MessageCursor = {
  t: string;
  id: string;
};

type MatchAccessRow = {
  user_1_id: string;
  user_2_id: string;
  ended_at: Date | null;
  blocked: boolean;
};

type MessageRow = {
  message_id: string;
  match_id: string;
  sender_id: string;
  content: string;
  sent_at: Date;
};

type MessagePageRow = MessageRow & {
  sent_cursor: string;
};

function connectionClosed() {
  return new ApiError(
    403,
    "CONNECTION_CLOSED",
    "Kết nối này không còn hoạt động.",
  );
}

/**
 * UC-11, B6, C2, C3 and C4.
 * Only participants of an active, unblocked Match
 * may access its conversation.
 */
async function requireActiveMatch(
  client: PoolClient,
  userId: string,
  matchId: string,
): Promise<MatchAccessRow> {
  const { rows: participants } = await client.query<{
    user_1_id: string;
    user_2_id: string;
  }>(
    `SELECT user_1_id, user_2_id
     FROM matches
     WHERE match_id = $1
       AND (user_1_id = $2 OR user_2_id = $2)`,
    [matchId, userId],
  );

  const pair = participants[0];

  if (!pair) {
    throw notFound();
  }

  // Use the same account lock order as Discovery.
  await client.query(
    `SELECT user_id FROM users
     WHERE user_id = ANY($1::uuid[])
     ORDER BY user_id
     FOR UPDATE`,
    [[pair.user_1_id, pair.user_2_id]],
  );

  const { rows } = await client.query<MatchAccessRow>(
    `SELECT
       mt.user_1_id,
       mt.user_2_id,
       mt.ended_at,
       EXISTS (
         SELECT 1
         FROM user_blocks b
         WHERE (
           b.blocker_id = mt.user_1_id
           AND b.blocked_id = mt.user_2_id
         ) OR (
           b.blocker_id = mt.user_2_id
           AND b.blocked_id = mt.user_1_id
         )
       ) AS blocked
     FROM matches mt
     WHERE mt.match_id = $1
       AND (
         mt.user_1_id = $2 OR mt.user_2_id = $2
       )
     FOR UPDATE`,
    [matchId, userId],
  );

  const match = rows[0];

  if (!match) {
    throw notFound();
  }

  if (match.ended_at !== null || match.blocked) {
    throw connectionClosed();
  }

  return match;
}

/**
 * OpenAPI Message schema.
 */
export function serializeMessage(row: MessageRow) {
  return {
    id: row.message_id,
    matchId: row.match_id,
    senderId: row.sender_id,
    content: row.content,
    createdAt: row.sent_at.toISOString(),
  };
}

/**
 * GET /matches/{matchId}/messages
 */
export async function listMessages(params: {
  userId: string;
  matchId: string;
  limit: number;
  cursor: MessageCursor | null;
}): Promise<MessagePageRow[]> {
  const { userId, matchId, limit, cursor } = params;

  return withTransaction(async (client) => {
    await requireActiveMatch(client, userId, matchId);

    const { rows } = await client.query<MessagePageRow>(
      `SELECT
         message_id,
         match_id,
         sender_id,
         content,
         sent_at,
         to_char(
           sent_at AT TIME ZONE 'UTC',
           'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
         ) AS sent_cursor
       FROM messages
       WHERE match_id = $1
         AND (
           $2::timestamptz IS NULL
           OR (sent_at, message_id)
              < ($2::timestamptz, $3::uuid)
         )
       ORDER BY sent_at DESC, message_id DESC
       LIMIT $4`,
      [
        matchId,
        cursor?.t ?? null,
        cursor?.id ?? null,
        limit + 1,
      ],
    );

    return rows;
  });
}

/**
 * POST /matches/{matchId}/messages
 *
 * Store the message and its notification atomically.
 * The Idempotency-Key is also the client_message_id.
 */
export async function sendMessage(params: {
  userId: string;
  matchId: string;
  clientMessageId: string;
  content: string;
}) {
  const {
    userId,
    matchId,
    clientMessageId,
    content,
  } = params;

  return withTransaction(async (client) => {
    const match = await requireActiveMatch(
      client,
      userId,
      matchId,
    );

    const recipientId =
      match.user_1_id === userId
        ? match.user_2_id
        : match.user_1_id;

    const { rows } = await client.query<MessageRow>(
      `INSERT INTO messages (
         match_id,
         sender_id,
         client_message_id,
         content,
         sent_at
       )
       VALUES ($1, $2, $3, $4, clock_timestamp())
       ON CONFLICT (sender_id, client_message_id)
       DO NOTHING
       RETURNING
         message_id,
         match_id,
         sender_id,
         content,
         sent_at`,
      [matchId, userId, clientMessageId, content],
    );

    const created = rows[0];

    // Database-level duplicate protection.
    if (!created) {
      const { rows: previous } =
        await client.query<MessageRow>(
          `SELECT
             message_id,
             match_id,
             sender_id,
             content,
             sent_at
           FROM messages
           WHERE sender_id = $1
             AND client_message_id = $2`,
          [userId, clientMessageId],
        );

      const existing = previous[0];

      if (
        !existing ||
        existing.match_id !== matchId ||
        existing.content !== content
      ) {
        throw new ApiError(
          409,
          "IDEMPOTENCY_KEY_REUSED",
          "Idempotency-Key đã được dùng cho payload khác.",
        );
      }

      return {
        status: 201,
        body: serializeMessage(existing),
      };
    }

    // UC-10: in-app message notification. One unread per Match: a new message
    // moves the unread one to the top instead of adding another (migration 004).
    await client.query(
      `INSERT INTO notifications (user_id, type, text, actor_user_id, match_id)
       VALUES ($1, 'MESSAGE', 'Bạn có tin nhắn mới.', $2, $3)
       ON CONFLICT (user_id, match_id) WHERE type = 'MESSAGE' AND read_at IS NULL
       DO UPDATE SET created_at = NOW(), actor_user_id = EXCLUDED.actor_user_id`,
      [recipientId, userId, matchId],
    );

    return {
      status: 201,
      body: serializeMessage(created),
    };
  });
}

/**
 * C3, C4 and C5:
 * Cached message responses must not bypass
 * the current conversation permissions.
 */
export async function validateMessageReplay(
  userId: string,
  matchId: string,
): Promise<void> {
  await withTransaction(async (client) => {
    await requireActiveMatch(
      client,
      userId,
      matchId,
    );
  });
}