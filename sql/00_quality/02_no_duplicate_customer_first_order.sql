-- Quality Check 02: No duplicate customer_unique_id in v_customer_first_orders
SELECT
    'no_duplicate_customer_unique_id_first_order' AS check_name,
    CASE WHEN (COUNT(*) - COUNT(DISTINCT customer_unique_id)) = 0 THEN 'PASS' ELSE 'FAIL' END AS status,
    (COUNT(*) - COUNT(DISTINCT customer_unique_id))::BIGINT AS violation_count,
    COUNT(*)::BIGINT AS total_checked,
    'Verifies 1 row per customer_unique_id in customer first-order table' AS notes
FROM v_customer_first_orders;
