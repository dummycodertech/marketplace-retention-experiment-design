-- Quality Check 06: item price >= 0 and freight_value >= 0
SELECT
    'item_price_and_freight_nonnegative' AS check_name,
    CASE WHEN COUNT(*) FILTER (WHERE price < 0 OR freight_value < 0 OR price IS NULL OR freight_value IS NULL) = 0 THEN 'PASS' ELSE 'FAIL' END AS status,
    COUNT(*) FILTER (WHERE price < 0 OR freight_value < 0 OR price IS NULL OR freight_value IS NULL)::BIGINT AS violation_count,
    COUNT(*)::BIGINT AS total_checked,
    'Checks all raw_order_items have non-null, non-negative price and freight_value' AS notes
FROM raw_order_items;
