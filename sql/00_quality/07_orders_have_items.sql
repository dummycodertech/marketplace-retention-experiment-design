-- Quality Check 07: every order has at least one item (report failures honestly)
SELECT
    'every_order_has_at_least_one_item' AS check_name,
    CASE WHEN COUNT(*) FILTER (WHERE i.order_id IS NULL) = 0 THEN 'PASS' ELSE 'FAIL' END AS status,
    COUNT(*) FILTER (WHERE i.order_id IS NULL)::BIGINT AS violation_count,
    COUNT(*)::BIGINT AS total_checked,
    'Orders without items are mostly canceled/unavailable/created; documented in DATA_DECISIONS.md' AS notes
FROM raw_orders o
LEFT JOIN (SELECT DISTINCT order_id FROM raw_order_items) i
    ON o.order_id = i.order_id;
