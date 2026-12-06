-- Quality Check 03: Delivered orders have delivery date >= purchase timestamp
SELECT
    'delivered_date_ge_purchase_ts' AS check_name,
    CASE WHEN COUNT(*) FILTER (WHERE order_delivered_customer_date < order_purchase_timestamp) = 0 THEN 'PASS' ELSE 'FAIL' END AS status,
    COUNT(*) FILTER (WHERE order_delivered_customer_date < order_purchase_timestamp)::BIGINT AS violation_count,
    COUNT(*)::BIGINT AS total_checked,
    'Checks delivered orders (status=delivered and delivery date not null) for delivery >= purchase' AS notes
FROM raw_orders
WHERE order_status = 'delivered' AND order_delivered_customer_date IS NOT NULL;
