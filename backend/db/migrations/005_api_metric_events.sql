-- 005: API request metric events for success-rate reporting (pilot / evaluation).
-- Stores aggregate operational telemetry only (no user_id, phone, email, or content).

CREATE TABLE IF NOT EXISTS api_metric_events (
    event_id    BIGSERIAL PRIMARY KEY,
    event_name  VARCHAR(64) NOT NULL,
    method      VARCHAR(10) NOT NULL,
    path        VARCHAR(128) NOT NULL,
    status_code SMALLINT NOT NULL,
    succeeded   BOOLEAN NOT NULL,
    error_code  VARCHAR(64),
    duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_api_metric_events_name_time
    ON api_metric_events (event_name, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_api_metric_events_time
    ON api_metric_events (created_at DESC);
