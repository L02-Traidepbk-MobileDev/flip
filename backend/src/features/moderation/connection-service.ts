import type { PoolClient } from "pg";

import { withTransaction } from "@/lib/database";
import { notFound } from "@/lib/http";
import type { StoredResult } from "@/lib/idempotency";

type MatchRow = {
  match_id: string;
  user_1_id: string;
  user_2_id: string;
  ended_at: Date | null;
};

type BlockRow = {
  block_id: string;
  created_at: Date;
};

export type ChatReportReason =
  | "harassment"
  | "inappropriate"
  | "fake_or_spam";

/**
 * Lock both participants before changing connection state.
 * The order is consistent with Reaction and Chat services.
 */
async function lockOwnedMatch(
  client: PoolClient,
  userId: string,
  matchId: string,
): Promise<MatchRow> {
  const { rows: initial } = await client.query<MatchRow>(
    `SELECT match_id, user_1_id, user_2_id, ended_at
     FROM matches
     WHERE match_id = $1
       AND (
         user_1_id = $2
         OR user_2_id = $2
       )`,
    [matchId, userId],
  );

  const match = initial[0];

  if (!match) throw notFound();

  await client.query(
    `SELECT user_id
     FROM users
     WHERE user_id = ANY($1::uuid[])
     ORDER BY user_id
     FOR UPDATE`,
    [[match.user_1_id, match.user_2_id]],
  );

  const { rows } = await client.query<MatchRow>(
    `SELECT match_id, user_1_id, user_2_id, ended_at
     FROM matches
     WHERE match_id = $1
       AND (
         user_1_id = $2
         OR user_2_id = $2
       )
     FOR UPDATE`,
    [matchId, userId],
  );

  if (!rows[0]) throw notFound();

  return rows[0];
}

function getPartnerId(
  match: MatchRow,
  userId: string,
): string {
  return match.user_1_id === userId
    ? match.user_2_id
    : match.user_1_id;
}

async function requireReportableMatch(
  client: PoolClient,
  userId: string,
  matchId: string,
) {
  const match = await lockOwnedMatch(
    client,
    userId,
    matchId,
  );

  if (match.ended_at) throw notFound();

  const blocked = await client.query(
    `SELECT 1
     FROM user_blocks
     WHERE
       (
         blocker_id = $1
         AND blocked_id = $2
       )
       OR
       (
         blocker_id = $2
         AND blocked_id = $1
       )`,
    [match.user_1_id, match.user_2_id],
  );

  if (blocked.rowCount) throw notFound();

  return match;
}

/**
 * UC-12: Report a user from Chat.
 * Does not create a Block, Unmatch or Moment violation.
 */
export async function reportUserInChat(input: {
  userId: string;
  matchId: string;
  reason: ChatReportReason;
}): Promise<StoredResult> {
  return withTransaction(async (client) => {
    const match = await requireReportableMatch(
      client,
      input.userId,
      input.matchId,
    );

    const partnerId = getPartnerId(
      match,
      input.userId,
    );

    await client.query(
      `INSERT INTO user_reports (
         reporter_id,
         reported_user_id,
         match_id,
         reason
       )
       VALUES ($1, $2, $3, $4)`,
      [
        input.userId,
        partnerId,
        input.matchId,
        input.reason.toUpperCase(),
      ],
    );

    return {
      status: 201,
      body: { status: "received" },
    };
  });
}

export async function validateChatReportReplay(
  userId: string,
  matchId: string,
  result: StoredResult,
): Promise<void> {
  if (result.status !== 201) return;

  await withTransaction(async (client) => {
    await requireReportableMatch(
      client,
      userId,
      matchId,
    );
  });
}

/**
 * UC-18: Unmatch.
 * Ends the connection for both participants.
 */
export async function unmatch(
  userId: string,
  matchId: string,
): Promise<void> {
  await withTransaction(async (client) => {
    const match = await lockOwnedMatch(
      client,
      userId,
      matchId,
    );

    if (match.ended_at) return;

    await client.query(
      `UPDATE matches
       SET ended_at = NOW(),
           end_reason = 'UNMATCH',
           ended_by = $2
       WHERE match_id = $1
         AND ended_at IS NULL`,
      [matchId, userId],
    );
  });
}

/**
 * UC-13: Block an account identified through an owned Match.
 * An old Match may still establish the Block target.
 */
export async function blockUser(
  userId: string,
  matchId: string,
): Promise<StoredResult> {
  return withTransaction(async (client) => {
    const match = await lockOwnedMatch(
      client,
      userId,
      matchId,
    );

    const partnerId = getPartnerId(
      match,
      userId,
    );

    const { rows: inserted } =
      await client.query<BlockRow>(
        `INSERT INTO user_blocks (
           blocker_id,
           blocked_id
         )
         VALUES ($1, $2)
         ON CONFLICT (blocker_id, blocked_id)
         DO NOTHING
         RETURNING block_id, created_at`,
        [userId, partnerId],
      );

    if (!inserted[0]) {
      const { rows } = await client.query<BlockRow>(
        `SELECT block_id, created_at
         FROM user_blocks
         WHERE blocker_id = $1
           AND blocked_id = $2`,
        [userId, partnerId],
      );

      const existingBlock = rows[0];

      if (!existingBlock) {
        throw new Error("Existing Block not found");
      }

      return {
        status: 200,
        body: {
          id: existingBlock.block_id,
          createdAt:
            existingBlock.created_at.toISOString(),
        },
      };
    }

    // Close any active Match between these accounts.
    // Preserve previously closed Match records.

    await client.query(
      `UPDATE matches
       SET ended_at = NOW(),
           end_reason = 'BLOCK',
           ended_by = $1
       WHERE ended_at IS NULL
         AND user_1_id = LEAST($1::uuid, $2::uuid)
         AND user_2_id = GREATEST($1::uuid, $2::uuid)`,
      [userId, partnerId],
    );

    // Expire pending Likes in both directions.

    await client.query(
      `UPDATE likes
       SET status = 'EXPIRED'
       WHERE status = 'PENDING'
         AND (
           (
             liker_id = $1
             AND liked_user_id = $2
           )
           OR
           (
             liker_id = $2
             AND liked_user_id = $1
           )
         )`,
      [userId, partnerId],
    );

    const block = inserted[0];

    return {
      status: 201,
      body: {
        id: block.block_id,
        createdAt: block.created_at.toISOString(),
      },
    };
  });
}
