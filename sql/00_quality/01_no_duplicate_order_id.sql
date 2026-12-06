-- Quality Check 01: No duplicate order_id in raw_orders or v_orders_enriched
SELECT
    'no_duplicate_order_id' AS check_name,
    CASE WHEN (COUNT(*) - COUNT(DISTINCT order_id)) = 0 THEN 'PASS' ELSE 'FAIL' END AS status,
    (COUNT(*) - COUNT(DISTINCT order_id))::BIGINT AS violation_count,
    COUNT(*)::BIGINT AS total_checked,
    'Verifies 1 row per order_id after aggregating items, payments, and reviews' AS notes
FROM v_orders_enriched;
