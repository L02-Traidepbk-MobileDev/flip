-- ============================================================================
-- 003: one notification per event for the two kinds Flip creates on its own (UC-10).
--
-- MOMENT_EXPIRED: created when the owner next loads notifications, once per
-- Moment. The unique index makes repeated loads add nothing.
-- NEW_MOMENT: at most one UNREAD per recipient per check-in. A newer Moment at
-- the same venue moves that notification to the top instead of adding another;
-- once it is read, the next new Moment creates a fresh one.
--
--   docker compose cp backend/db/migrations/003_notification_dedup.sql postgres:/tmp/003.sql
--   docker compose exec postgres psql -U flip -d flip -1 -v ON_ERROR_STOP=1 -f /tmp/003.sql
-- ============================================================================

CREATE UNIQUE INDEX uq_notifications_moment_expired ON notifications (user_id, moment_id)
    WHERE type = 'MOMENT_EXPIRED';

CREATE UNIQUE INDEX uq_notifications_new_moment_unread ON notifications (user_id, check_in_id)
    WHERE type = 'NEW_MOMENT' AND read_at IS NULL;
