-- Success-rate metrics query for Supabase SQL Editor / psql.
-- Covers photo upload (moment_publish), GPS venue verification (venue_verify),
-- profile/avatar updates (profile_update), auth, reactions, chat, and safety actions.

-- 1. Tỷ lệ thành công theo từng chức năng
SELECT
    event_name,
    COUNT(*) AS total_attempts,
    COUNT(*) FILTER (WHERE succeeded) AS succeeded_count,
    COUNT(*) FILTER (WHERE NOT succeeded) AS failed_count,
    ROUND(100.0 * COUNT(*) FILTER (WHERE succeeded) / NULLIF(COUNT(*), 0), 2) AS success_rate_pct,
    ROUND(AVG(duration_ms), 1) AS avg_duration_ms
FROM api_metric_events
GROUP BY event_name
ORDER BY total_attempts DESC;

-- 2. Phân tích chi tiết nguyên nhân lỗi (đặc biệt cho moment_publish / venue_verify)
SELECT
    event_name,
    status_code,
    COALESCE(error_code, 'UNKNOWN') AS error_code,
    COUNT(*) AS error_count
FROM api_metric_events
WHERE NOT succeeded
GROUP BY event_name, status_code, error_code
ORDER BY event_name, error_count DESC;
