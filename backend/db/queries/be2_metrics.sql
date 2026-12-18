
-- BE2 behavioral metrics export.
-- Read-only query.
-- Reporting interval: [period_start, period_end).
-- Returns aggregate counts, not personal information.

BEGIN READ ONLY;

WITH period AS (
    SELECT
        :'period_start'::timestamptz AS start_at,
        :'period_end'::timestamptz AS end_at
),

metric_names(metric) AS (
    VALUES
        ('moment_likes'),
        ('moment_passes'),
        ('checkin_pair_likes'),
        ('mutual_matches'),
        ('messages_sent'),
        ('moment_reports'),
        ('chat_reports'),
        ('blocks_created'),
        ('unmatches'),
        ('matches_closed_by_block'),
        ('hidden_moments'),
        ('restricted_accounts')
),

events AS (
    SELECT
        'moment_likes' AS metric,
        created_at AS happened_at
    FROM moment_interactions
    WHERE action_type = 'LIKE'

    UNION ALL

    SELECT 'moment_passes', created_at
    FROM moment_interactions
    WHERE action_type = 'PASS'

    UNION ALL

    SELECT 'checkin_pair_likes', created_at
    FROM likes

    UNION ALL

    SELECT 'mutual_matches', matched_at
    FROM matches

    UNION ALL

    SELECT 'messages_sent', sent_at
    FROM messages

    UNION ALL

    SELECT 'moment_reports', created_at
    FROM moment_reports

    UNION ALL

    SELECT 'chat_reports', created_at
    FROM user_reports

    UNION ALL

    SELECT 'blocks_created', created_at
    FROM user_blocks

    UNION ALL

    SELECT 'unmatches', ended_at
    FROM matches
    WHERE end_reason = 'UNMATCH'

    UNION ALL

    SELECT 'matches_closed_by_block', ended_at
    FROM matches
    WHERE end_reason = 'BLOCK'

    UNION ALL

    SELECT 'hidden_moments', status_changed_at
    FROM moments
    WHERE status = 'HIDDEN'

    UNION ALL

    SELECT 'restricted_accounts', restricted_at
    FROM users
    WHERE restricted_at IS NOT NULL
)

SELECT
    n.metric,
    COUNT(e.happened_at) AS total
FROM metric_names n
CROSS JOIN period p
LEFT JOIN events e
    ON e.metric = n.metric
    AND e.happened_at >= p.start_at
    AND e.happened_at < p.end_at
GROUP BY n.metric
ORDER BY n.metric;

COMMIT;
