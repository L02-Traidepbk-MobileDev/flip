-- ============================================================================
-- 002: link each login session to the device it was created on.
--
-- POST /auth/otp/verify sends a deviceId. Logging in again on the same device
-- replaces that device's old session; other devices stay signed in (UC-20).
--
--   docker compose cp backend/db/migrations/002_session_device.sql postgres:/tmp/002.sql
--   docker compose exec postgres psql -U flip -d flip -1 -v ON_ERROR_STOP=1 -f /tmp/002.sql
-- ============================================================================

ALTER TABLE sessions
    ADD COLUMN device_id VARCHAR(200);

CREATE INDEX idx_sessions_user_device_active ON sessions (user_id, device_id)
    WHERE revoked_at IS NULL;
