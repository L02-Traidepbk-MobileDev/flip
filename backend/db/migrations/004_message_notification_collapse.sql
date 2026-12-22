-- ============================================================================
-- 004: at most one UNREAD "new message" notification per recipient per Match (UC-10).
--
-- A new message while one is still unread moves that notification to the top
-- (and updates who sent it) instead of adding another; once it is read, the
-- next message creates a fresh one. Same pattern as NEW_MOMENT in 003.
-- Older unread duplicates are removed first, keeping the newest, so the
-- unique index can be built.
--
--   docker compose cp backend/db/migrations/004_message_notification_collapse.sql postgres:/tmp/004.sql
--   docker compose exec postgres psql -U flip -d flip -1 -v ON_ERROR_STOP=1 -f /tmp/004.sql
-- ============================================================================

DELETE FROM notifications n
 USING (
   SELECT notification_id,
          ROW_NUMBER() OVER (PARTITION BY user_id, match_id
                             ORDER BY created_at DESC, notification_id DESC) AS rn
     FROM notifications
    WHERE type = 'MESSAGE' AND read_at IS NULL
 ) d
 WHERE n.notification_id = d.notification_id AND d.rn > 1;

CREATE UNIQUE INDEX uq_notifications_message_unread ON notifications (user_id, match_id)
    WHERE type = 'MESSAGE' AND read_at IS NULL;
