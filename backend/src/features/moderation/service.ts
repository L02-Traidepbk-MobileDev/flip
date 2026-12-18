import { accountRestricted } from "@/lib/auth";
import { withTransaction } from "@/lib/database";
import { ApiError } from "@/lib/http";
import type { StoredResult } from "@/lib/idempotency";

import {
  endCheckin,
  settleCurrentCheckin,
} from "@/features/check-in/service";

const REPORTS_TO_HIDE = 2;
const VIOLATIONS_TO_RESTRICT = 3;

export type MomentReportReason =
  | "inappropriate"
  | "harassment"
  | "spam";

type ReportMomentInput = {
  reporterId: string;
  momentId: string;
  reason: MomentReportReason;
};

function momentUnavailable() {
  return new ApiError(
    410,
    "MOMENT_UNAVAILABLE",
    "Khoảnh khắc này không còn khả dụng.",
  );
}

function reportReceipt(status: 200 | 201): StoredResult {
  return {
    status,
    body: {
      status: "received",
    },
  };
}

/**
 * UC-08: Report Moment.
 *
 * B8: Remove the reported card from the reporter's deck.
 * C1: Two distinct eligible reporters hide a Moment.
 * C2: Three hidden Moments restrict the author.
 * C5: Prevent duplicate business records.
 */
export async function reportMoment(
  input: ReportMomentInput,
): Promise<StoredResult> {
  const { reporterId, momentId, reason } = input;

  return withTransaction(async (client) => {
    // 1. Identify the author before acquiring account locks.

    const { rows: owners } = await client.query<{
      user_id: string;
    }>(
      `SELECT user_id
       FROM moments
       WHERE moment_id = $1`,
      [momentId],
    );

    const authorId = owners[0]?.user_id;

    if (!authorId || authorId === reporterId) {
      throw momentUnavailable();
    }

    // 2. Lock both accounts in a consistent order.

    const { rows: accounts } = await client.query<{
      user_id: string;
      restricted_at: Date | null;
    }>(
      `SELECT user_id, restricted_at
       FROM users
       WHERE user_id = ANY($1::uuid[])
       ORDER BY user_id
       FOR UPDATE`,
      [[reporterId, authorId]],
    );

    const reporter = accounts.find(
      (account) => account.user_id === reporterId,
    );

    const author = accounts.find(
      (account) => account.user_id === authorId,
    );

    if (!reporter) {
      throw new ApiError(
        401,
        "UNAUTHENTICATED",
        "Cần đăng nhập để tiếp tục.",
      );
    }

    if (!author) {
      throw momentUnavailable();
    }

    // 3. A previously recorded Report is a no-op.

    const existingReport = await client.query(
      `SELECT 1
       FROM moment_reports
       WHERE reporter_id = $1
         AND moment_id = $2`,
      [reporterId, momentId],
    );

    if (existingReport.rowCount) {
      return reportReceipt(200);
    }

    // 4. Check current Discovery permission.

    if (reporter.restricted_at) {
      throw accountRestricted();
    }

    const { rows: checkins } = await client.query<{
      check_in_id: string;
      location_id: string;
      has_live_moment: boolean;
    }>(
      `SELECT c.check_in_id,
              c.location_id,
              EXISTS (
                SELECT 1
                FROM moments m
                WHERE m.check_in_id = c.check_in_id
                  AND m.status = 'ACTIVE'
                  AND m.expires_at > statement_timestamp()
              ) AS has_live_moment
       FROM check_ins c
       WHERE c.user_id = $1
         AND c.status = 'ACTIVE'`,
      [reporterId],
    );

    const reporterCheckin = checkins[0];

    if (!reporterCheckin) {
      throw new ApiError(
        403,
        "CHECKIN_REQUIRED",
        "Bạn cần có check-in hợp lệ tại địa điểm này.",
      );
    }

    if (!reporterCheckin.has_live_moment) {
      throw new ApiError(
        403,
        "ACTIVE_MOMENT_REQUIRED",
        "Hãy đăng Moment mới để tiếp tục khám phá.",
      );
    }

    // 5. Re-check the target after account locks are acquired.

    const { rows: targets } = await client.query<{
      check_in_id: string;
      location_id: string;
      is_available: boolean;
      is_blocked: boolean;
      is_passed: boolean;
      is_excluded_by_match: boolean;
    }>(
      `SELECT
           m.check_in_id,
           c.location_id,

           (
             m.status = 'ACTIVE'
             AND m.expires_at > statement_timestamp()
             AND c.status = 'ACTIVE'
           ) AS is_available,

           EXISTS (
             SELECT 1
             FROM user_blocks b
             WHERE
               (
                 b.blocker_id = $2
                 AND b.blocked_id = m.user_id
               )
               OR
               (
                 b.blocker_id = m.user_id
                 AND b.blocked_id = $2
               )
           ) AS is_blocked,

           EXISTS (
             SELECT 1
             FROM moment_interactions i
             WHERE i.actor_user_id = $2
               AND i.target_moment_id = m.moment_id
               AND i.action_type = 'PASS'
           ) AS is_passed,

           EXISTS (
             SELECT 1
             FROM matches mt
             WHERE (
               (
                 mt.user_1_id = $2
                 AND mt.user_2_id = m.user_id
               )
               OR
               (
                 mt.user_2_id = $2
                 AND mt.user_1_id = m.user_id
               )
             )
             AND (
               (
                 $3::uuid IN (
                   mt.user_1_check_in_id,
                   mt.user_2_check_in_id
                 )
                 AND m.check_in_id IN (
                   mt.user_1_check_in_id,
                   mt.user_2_check_in_id
                 )
               )
               OR
               (
                 mt.end_reason = 'UNMATCH'
                 AND (
                   $3::uuid IN (
                     mt.user_1_check_in_id,
                     mt.user_2_check_in_id
                   )
                   OR m.check_in_id IN (
                     mt.user_1_check_in_id,
                     mt.user_2_check_in_id
                   )
                 )
               )
             )
           ) AS is_excluded_by_match

       FROM moments m
       JOIN check_ins c
         ON c.check_in_id = m.check_in_id
       WHERE m.moment_id = $1`,
      [
        momentId,
        reporterId,
        reporterCheckin.check_in_id,
      ],
    );

    const target = targets[0];

    if (
      !target ||
      !target.is_available ||
      author.restricted_at ||
      target.is_blocked ||
      target.is_passed ||
      target.is_excluded_by_match
    ) {
      throw momentUnavailable();
    }

    if (
      target.location_id !== reporterCheckin.location_id
    ) {
      throw new ApiError(
        403,
        "CHECKIN_REQUIRED",
        "Bạn cần có check-in hợp lệ tại địa điểm này.",
      );
    }

    // 6. Insert exactly one Report per reporter and Moment.

    const inserted = await client.query(
      `INSERT INTO moment_reports (
         reporter_id,
         moment_id,
         reason
       )
       VALUES ($1, $2, $3)
       ON CONFLICT (reporter_id, moment_id)
       DO NOTHING
       RETURNING report_id`,
      [reporterId, momentId, reason.toUpperCase()],
    );

    if (inserted.rowCount === 0) {
      return reportReceipt(200);
    }

    // 7. Count distinct valid Reports already recorded.

    const { rows: reportCounts } = await client.query<{
      total: string;
    }>(
      `SELECT COUNT(*) AS total
       FROM moment_reports
       WHERE moment_id = $1`,
      [momentId],
    );

    if (
      Number(reportCounts[0].total) < REPORTS_TO_HIDE
    ) {
      return reportReceipt(201);
    }

    // 8. Hide the Moment once the threshold is reached.

    const hidden = await client.query(
      `UPDATE moments
       SET status = 'HIDDEN',
           status_changed_at = NOW()
       WHERE moment_id = $1
         AND status = 'ACTIVE'
         AND expires_at > statement_timestamp()
       RETURNING moment_id`,
      [momentId],
    );

    if (hidden.rowCount === 0) {
      throw momentUnavailable();
    }

    // 9. Count hidden Moments, not the number of Reports.

    const { rows: violationCounts } = await client.query<{
      total: string;
    }>(
      `SELECT COUNT(*) AS total
       FROM moments
       WHERE user_id = $1
         AND status = 'HIDDEN'`,
      [authorId],
    );

    const violationCount = Number(
      violationCounts[0].total,
    );

    // 10. Restrict the account after three violating Moments.

    if (violationCount >= VIOLATIONS_TO_RESTRICT) {
      await client.query(
        `UPDATE users
         SET restricted_at = NOW()
         WHERE user_id = $1
           AND restricted_at IS NULL`,
        [authorId],
      );

      await endCheckin(
        client,
        target.check_in_id,
        "RESTRICTED",
      );

      await client.query(
        `UPDATE likes
         SET status = 'EXPIRED'
         WHERE status = 'PENDING'
           AND (
             liker_id = $1
             OR liked_user_id = $1
           )`,
        [authorId],
      );

      // Existing Matches and messages are intentionally
      // unchanged (Scenario C2).
    } else {
      // A check-in without a valid Moment must end.
      await settleCurrentCheckin(client, authorId);
    }

    return reportReceipt(201);
  });
}