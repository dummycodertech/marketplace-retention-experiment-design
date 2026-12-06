-- Quality Check 04: order_status values within known Olist set
SELECT
    'order_status_within_known_set' AS check_name,
    CASE WHEN COUNT(*) FILTER (
        WHERE order_status NOT IN ('delivered', 'shipped', 'canceled', 'unavailable', 'invoiced', 'processing', 'created', 'approved')
           OR order_status IS NULL
    ) = 0 THEN 'PASS' ELSE 'FAIL' END AS status,
    COUNT(*) FILTER (
        WHERE order_status NOT IN ('delivered', 'shipped', 'canceled', 'unavailable', 'invoiced', 'processing', 'created', 'approved')
           OR order_status IS NULL
    )::BIGINT AS violation_count,
    COUNT(*)::BIGINT AS total_checked,
    'Validates order_status against known Olist statuses' AS notes
FROM raw_orders;
