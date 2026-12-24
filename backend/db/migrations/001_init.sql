-- ============================================================================
-- Flip: initial schema (PostgreSQL 17)
-- Rules come from docs/Use_Case_Scenarios.md (section 5.1 A-D, UC-01..UC-22).
--
-- Run once against the `flip` database that Docker Compose already created:
--   docker compose cp backend/db/migrations/001_init.sql postgres:/tmp/001_init.sql
--   docker compose exec postgres psql -U flip -d flip -1 -v ON_ERROR_STOP=1 -f /tmp/001_init.sql
--
-- Conventions
--   * All times are TIMESTAMPTZ and compared in server UTC (rule D5).
--   * "Expired" is never stored. A Moment is expired when NOW() >= expires_at.
--   * A check-in is valid when status = 'ACTIVE', it is not restricted, and it
--     still has at least one ACTIVE Moment with expires_at > NOW() (rule A5).
--     There is no shared expiry time on check-ins.
--   * Status values are stored in UPPER CASE; the API returns them in lower case.
-- ============================================================================

-- Shared trigger function: keep updated_at current on UPDATE.
CREATE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 1. USERS (UC-01, UC-14, UC-15)
-- ============================================================================
CREATE TABLE users (
    user_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- NULL when the account was created with Apple/Google/Facebook only.
    phone           VARCHAR(16) UNIQUE
                    CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),          -- E.164, e.g. +84901234567
    email           VARCHAR(255) UNIQUE,                             -- optional, from social login
    display_name    VARCHAR(30) NOT NULL
                    CHECK (char_length(display_name) >= 2),          -- rule D4: 2-30 characters
    avatar_url      TEXT,
    bio             VARCHAR(160),                                    -- rule D4: 0-160 characters
    interests       TEXT[] NOT NULL DEFAULT '{}'
                    CHECK (cardinality(interests) <= 5),             -- rule D4: at most 5 items
    looking_for     TEXT,                                            -- "Đang tìm": values come from the UI
    -- Set when 3 of the user's Moments are hidden by reports (rule C2).
    -- NULL = active. Restriction lasts until the end of the pilot.
    restricted_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_users_updated_at
BEFORE UPDATE ON users
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 2. AUTH: social accounts, OTP codes, sessions (UC-01, UC-15, UC-20)
-- ============================================================================
-- Apple / Google / Facebook. One provider account maps to one Flip account
-- ("Phương thức đã gắn với tài khoản có sẵn: ... không tạo bản sao").
CREATE TABLE social_accounts (
    social_account_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    provider          VARCHAR(10) NOT NULL
                      CHECK (provider IN ('APPLE', 'GOOGLE', 'FACEBOOK')),
    provider_user_id  VARCHAR(255) NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_social_accounts_provider_user UNIQUE (provider, provider_user_id),
    CONSTRAINT uq_social_accounts_user_provider UNIQUE (user_id, provider)
);

-- 6-digit OTP. Store only a hash of the code, never the code itself.
-- Expired when NOW() >= expires_at (rule D5: issued time + 30 seconds).
CREATE TABLE otp_codes (
    otp_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone           VARCHAR(16) NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
    code_hash       VARCHAR(255) NOT NULL,
    failed_attempts INT NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '30 seconds',
    consumed_at     TIMESTAMPTZ,
    CONSTRAINT chk_otp_codes_30s CHECK (expires_at = created_at + INTERVAL '30 seconds')
);

-- One row per logged-in device. Logout sets revoked_at (UC-20).
CREATE TABLE sessions (
    session_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    refresh_token_hash  VARCHAR(255) NOT NULL UNIQUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMPTZ NOT NULL,
    revoked_at          TIMESTAMPTZ,
    CONSTRAINT chk_sessions_time CHECK (expires_at > created_at)
);

-- ============================================================================
-- 3. LOCATIONS (venues, UC-03)
-- ============================================================================
CREATE TABLE locations (
    location_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(150) NOT NULL,
    address         TEXT NOT NULL,
    category        VARCHAR(10) NOT NULL DEFAULT 'OTHER'
                    CHECK (category IN ('CAFE', 'LIBRARY', 'CANTEEN', 'CAMPUS', 'OTHER')),
    latitude        DECIMAL(10, 7) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude       DECIMAL(10, 7) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    radius_meters   INT NOT NULL DEFAULT 150 CHECK (radius_meters > 0),  -- rule D1: geofence <= 150 m
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. CHECK-INS (rules A3-A8, UC-04, UC-22)
-- ============================================================================
-- Created only in the same transaction as the first successful Moment (A3).
-- Ends when the user cancels (A8), posts at another location (A7), the last
-- valid Moment is deleted/expired (A6, UC-06), or the account is restricted (C2).
CREATE TABLE check_ins (
    check_in_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    location_id     UUID NOT NULL REFERENCES locations(location_id) ON DELETE RESTRICT,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),   -- time of the first Moment (A6)
    status          VARCHAR(10) NOT NULL DEFAULT 'ACTIVE'
                    CHECK (status IN ('ACTIVE', 'ENDED')),
    ended_at        TIMESTAMPTZ,
    end_reason      VARCHAR(20)
                    CHECK (end_reason IN ('CANCELLED', 'SWITCHED', 'NO_VALID_MOMENT', 'RESTRICTED')),
    -- Lets other tables prove "this check-in belongs to this user".
    CONSTRAINT uq_check_ins_id_user UNIQUE (check_in_id, user_id),
    CONSTRAINT chk_check_ins_end_state CHECK (
        (status = 'ACTIVE' AND ended_at IS NULL     AND end_reason IS NULL) OR
        (status = 'ENDED'  AND ended_at IS NOT NULL AND end_reason IS NOT NULL)
    ),
    CONSTRAINT chk_check_ins_time CHECK (ended_at IS NULL OR ended_at >= started_at)
);

-- ============================================================================
-- 5. MOMENTS (rules A4, A6, A8, A9, D1-D3, UC-05, UC-06)
-- ============================================================================
-- A check-in can hold many Moments; each one has its own 2-hour lifetime (A4, A6).
--   ACTIVE  : visible until expires_at
--   DELETED : removed by the owner (UC-06)
--   HIDDEN  : hidden after 2 valid reports; counts as one violation (C1)
--   REMOVED : taken down because the check-in was cancelled/switched or the
--             account was restricted (A7, A8, C2)
CREATE TABLE moments (
    moment_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    check_in_id          UUID NOT NULL,
    user_id              UUID NOT NULL,
    image_url            TEXT NOT NULL,
    image_mime_type      VARCHAR(20) NOT NULL
                         CHECK (image_mime_type IN ('image/jpeg', 'image/png', 'image/webp')),  -- D3
    image_size_bytes     INT NOT NULL
                         CHECK (image_size_bytes > 0 AND image_size_bytes <= 10485760),         -- D3: 10 MiB
    caption              VARCHAR(50),                                                           -- D4
    -- Location verification used for this post (A9, D1, D2).
    verified_latitude    DECIMAL(10, 7) NOT NULL CHECK (verified_latitude BETWEEN -90 AND 90),
    verified_longitude   DECIMAL(10, 7) NOT NULL CHECK (verified_longitude BETWEEN -180 AND 180),
    gps_accuracy_meters  NUMERIC(7, 2) NOT NULL
                         CHECK (gps_accuracy_meters >= 0 AND gps_accuracy_meters <= 50),         -- D1
    distance_meters      NUMERIC(7, 2) NOT NULL CHECK (distance_meters >= 0),  -- backend checks <= locations.radius_meters
    location_verified_at TIMESTAMPTZ NOT NULL,
    status               VARCHAR(10) NOT NULL DEFAULT 'ACTIVE'
                         CHECK (status IN ('ACTIVE', 'DELETED', 'HIDDEN', 'REMOVED')),
    status_changed_at    TIMESTAMPTZ,
    published_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at           TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '2 hours',
    CONSTRAINT fk_moments_check_in_owner FOREIGN KEY (check_in_id, user_id)
        REFERENCES check_ins (check_in_id, user_id) ON DELETE CASCADE,
    CONSTRAINT chk_moments_2h CHECK (expires_at = published_at + INTERVAL '2 hours'),           -- A4
    CONSTRAINT chk_moments_verification_fresh CHECK (
        published_at <= location_verified_at + INTERVAL '5 minutes'                              -- D2
    ),
    CONSTRAINT chk_moments_status_time CHECK ((status = 'ACTIVE') = (status_changed_at IS NULL))
);

-- ============================================================================
-- 6. DISCOVERY DECK STATE (rules B2, B3, UC-07, UC-21)
-- ============================================================================
-- What a viewer did with each card, so it is not shown again.
-- Reported cards are excluded through moment_reports.
CREATE TABLE moment_interactions (
    interaction_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id       UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    target_moment_id    UUID NOT NULL REFERENCES moments(moment_id) ON DELETE CASCADE,
    action_type         VARCHAR(10) NOT NULL CHECK (action_type IN ('LIKE', 'PASS')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_moment_interactions_actor_moment UNIQUE (actor_user_id, target_moment_id)
);

-- ============================================================================
-- 7. LIKES (rules B4-B6, UC-09)
-- ============================================================================
-- A Like targets the other ACCOUNT within the pair of current check-ins;
-- the Moment only triggers it (B4). One Like per direction per check-in pair.
-- Mutual check: look for the row with the two check-ins swapped.
--   PENDING : waiting for the other side
--   MATCHED : turned into a Match
--   EXPIRED : one of the check-ins ended, or a Block happened (B5, C2, UC-13)
CREATE TABLE likes (
    like_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    liker_id            UUID NOT NULL,
    liker_check_in_id   UUID NOT NULL,
    liked_user_id       UUID NOT NULL,
    liked_check_in_id   UUID NOT NULL,
    source_moment_id    UUID REFERENCES moments(moment_id) ON DELETE SET NULL,
    status              VARCHAR(10) NOT NULL DEFAULT 'PENDING'
                        CHECK (status IN ('PENDING', 'MATCHED', 'EXPIRED')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_likes_liker_check_in FOREIGN KEY (liker_check_in_id, liker_id)
        REFERENCES check_ins (check_in_id, user_id) ON DELETE CASCADE,
    CONSTRAINT fk_likes_liked_check_in FOREIGN KEY (liked_check_in_id, liked_user_id)
        REFERENCES check_ins (check_in_id, user_id) ON DELETE CASCADE,
    CONSTRAINT chk_likes_not_self CHECK (liker_id <> liked_user_id),
    CONSTRAINT uq_likes_check_in_pair UNIQUE (liker_check_in_id, liked_check_in_id)
);

-- ============================================================================
-- 8. MATCHES (rules B6, C3, C4, UC-09, UC-13, UC-18)
-- ============================================================================
-- Store the pair in a fixed order (user_1_id < user_2_id) so (A,B) and (B,A)
-- are the same row. A Match does not depend on Moment/check-in lifetime (B6);
-- it ends only by Unmatch or Block.
CREATE TABLE matches (
    match_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_1_id           UUID NOT NULL,
    user_1_check_in_id  UUID NOT NULL,
    user_2_id           UUID NOT NULL,
    user_2_check_in_id  UUID NOT NULL,
    location_id         UUID NOT NULL REFERENCES locations(location_id) ON DELETE RESTRICT,
    matched_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at            TIMESTAMPTZ,
    end_reason          VARCHAR(10) CHECK (end_reason IN ('UNMATCH', 'BLOCK')),
    ended_by            UUID REFERENCES users(user_id) ON DELETE SET NULL,
    CONSTRAINT fk_matches_user_1_check_in FOREIGN KEY (user_1_check_in_id, user_1_id)
        REFERENCES check_ins (check_in_id, user_id) ON DELETE CASCADE,
    CONSTRAINT fk_matches_user_2_check_in FOREIGN KEY (user_2_check_in_id, user_2_id)
        REFERENCES check_ins (check_in_id, user_id) ON DELETE CASCADE,
    CONSTRAINT chk_matches_canonical_order CHECK (user_1_id < user_2_id),
    CONSTRAINT chk_matches_end_state CHECK (
        (ended_at IS NULL     AND end_reason IS NULL) OR
        (ended_at IS NOT NULL AND end_reason IS NOT NULL)
    ),
    -- C4: after Unmatch, the same pair of check-ins can never connect again.
    CONSTRAINT uq_matches_check_in_pair UNIQUE (user_1_check_in_id, user_2_check_in_id)
);

-- ============================================================================
-- 9. MESSAGES (UC-11)
-- ============================================================================
CREATE TABLE messages (
    message_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    match_id            UUID NOT NULL REFERENCES matches(match_id) ON DELETE CASCADE,
    sender_id           UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    -- Generated by the app; resending the same message cannot create a duplicate.
    client_message_id   UUID NOT NULL,
    content             TEXT NOT NULL CHECK (char_length(btrim(content)) > 0),
    sent_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read_at             TIMESTAMPTZ,
    CONSTRAINT uq_messages_sender_client_id UNIQUE (sender_id, client_message_id),
    CONSTRAINT chk_messages_read_after_sent CHECK (read_at IS NULL OR read_at >= sent_at)
);

-- ============================================================================
-- 10. MOMENT REPORTS (rules B8, C1, C2, UC-08)
-- ============================================================================
-- 2 reports from different people hide the Moment (status HIDDEN = 1 violation).
-- Violations of a user = COUNT(moments WHERE user_id = ? AND status = 'HIDDEN').
CREATE TABLE moment_reports (
    report_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id     UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    moment_id       UUID NOT NULL REFERENCES moments(moment_id) ON DELETE CASCADE,
    reason          VARCHAR(20) NOT NULL
                    CHECK (reason IN ('INAPPROPRIATE', 'HARASSMENT', 'SPAM')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_moment_reports_reporter_moment UNIQUE (reporter_id, moment_id)
);

-- ============================================================================
-- 11. USER REPORTS FROM CHAT (UC-12)
-- ============================================================================
-- Does not block, unmatch, or count as a Moment violation (C2).
CREATE TABLE user_reports (
    report_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id       UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    reported_user_id  UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    match_id          UUID NOT NULL REFERENCES matches(match_id) ON DELETE CASCADE,
    reason            VARCHAR(20) NOT NULL
                      CHECK (reason IN ('HARASSMENT', 'INAPPROPRIATE', 'FAKE_OR_SPAM')),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_user_reports_not_self CHECK (reporter_id <> reported_user_id)
);

-- ============================================================================
-- 12. USER BLOCKS (rule C3, UC-13)
-- ============================================================================
-- Applies in both directions and across new check-ins. Unblock is not in the MVP.
CREATE TABLE user_blocks (
    block_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    blocker_id      UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    blocked_id      UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_user_blocks_not_self CHECK (blocker_id <> blocked_id),
    CONSTRAINT uq_user_blocks_pair UNIQUE (blocker_id, blocked_id)
);

-- ============================================================================
-- 13. IN-APP NOTIFICATIONS (rule B7, UC-10)
-- ============================================================================
-- text must not reveal the other person's identity before a Match (C6).
-- The backend re-checks access to the target before opening it.
CREATE TABLE notifications (
    notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,   -- recipient
    type            VARCHAR(20) NOT NULL
                    CHECK (type IN ('LIKE', 'MATCH', 'MESSAGE', 'NEW_MOMENT', 'MOMENT_EXPIRED')),
    text            VARCHAR(255) NOT NULL,
    actor_user_id   UUID REFERENCES users(user_id) ON DELETE CASCADE,
    check_in_id     UUID REFERENCES check_ins(check_in_id) ON DELETE CASCADE,
    moment_id       UUID REFERENCES moments(moment_id) ON DELETE CASCADE,
    match_id        UUID REFERENCES matches(match_id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read_at         TIMESTAMPTZ
);

-- ============================================================================
-- 14. IDEMPOTENCY KEYS (rule C5: retrying a request must not create duplicates)
-- ============================================================================
-- Stores the result of each request sent with an Idempotency-Key header so a
-- retry returns the saved response instead of running the action again.
CREATE TABLE idempotency_keys (
    user_id             UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    idempotency_key     UUID NOT NULL,
    request_fingerprint VARCHAR(64) NOT NULL,   -- hash of method + path + body
    response_status     INT,                    -- NULL while the request is still running
    response_body       JSONB,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '24 hours',
    PRIMARY KEY (user_id, idempotency_key)
);

-- ============================================================================
-- INDEXES
-- ============================================================================
-- A5: at most one current check-in per account.
CREATE UNIQUE INDEX uq_check_ins_one_active_per_user ON check_ins (user_id)
    WHERE status = 'ACTIVE';
-- Discovery: active check-ins at a location.
CREATE INDEX idx_check_ins_location_active ON check_ins (location_id)
    WHERE status = 'ACTIVE';

-- Discovery deck and "is my check-in still valid?" checks.
CREATE INDEX idx_moments_check_in_active ON moments (check_in_id, expires_at)
    WHERE status = 'ACTIVE';
-- UC-22: my Moments; C2: count hidden Moments per user.
CREATE INDEX idx_moments_user_published ON moments (user_id, published_at DESC);

CREATE INDEX idx_moment_interactions_target ON moment_interactions (target_moment_id);

-- Pending Likes received (notifications, mutual check).
CREATE INDEX idx_likes_liked_user_pending ON likes (liked_user_id)
    WHERE status = 'PENDING';

-- B6: only one active connection per pair; also blocks a double Match when
-- both sides Like at the same moment (UC-09).
CREATE UNIQUE INDEX uq_matches_active_user_pair ON matches (user_1_id, user_2_id)
    WHERE ended_at IS NULL;
CREATE INDEX idx_matches_user_1_active ON matches (user_1_id) WHERE ended_at IS NULL;
CREATE INDEX idx_matches_user_2_active ON matches (user_2_id) WHERE ended_at IS NULL;

-- Chat pagination and unread badge counts.
CREATE INDEX idx_messages_match_sent_at ON messages (match_id, sent_at DESC);
CREATE INDEX idx_messages_unread ON messages (match_id, sender_id)
    WHERE read_at IS NULL;

-- Moderation lookups.
CREATE INDEX idx_moment_reports_moment_id ON moment_reports (moment_id);
CREATE INDEX idx_user_reports_reported_user ON user_reports (reported_user_id);
CREATE INDEX idx_user_blocks_blocked_id ON user_blocks (blocked_id);

-- Notification tab.
CREATE INDEX idx_notifications_user_created ON notifications (user_id, created_at DESC);
CREATE INDEX idx_notifications_user_unread ON notifications (user_id)
    WHERE read_at IS NULL;

-- Auth lookups and cleanup.
CREATE INDEX idx_otp_codes_phone_created ON otp_codes (phone, created_at DESC);
CREATE INDEX idx_sessions_user_active ON sessions (user_id) WHERE revoked_at IS NULL;
CREATE INDEX idx_idempotency_keys_expires ON idempotency_keys (expires_at);
