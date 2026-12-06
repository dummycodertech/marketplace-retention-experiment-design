-- Q5: Late-delivery rate overall, by month, by customer state, and delay bucket distribution
-- Question: What is the late-delivery rate (delay > 0 and delay > 7 days) overall, over time, across states, and across delay buckets?
-- Definition: Delivered orders (order_status = 'delivered' AND order_delivered_customer_date IS NOT NULL). is_late = (delay_days > 0); is_late_gt7 = (delay_days > 7); delay_bucket uses calendar-day difference.
-- Limitations: Estimated delivery date is stored at 00:00:00 midnight in Olist, so same-calendar-day afternoon deliveries have delay_days > 0 (is_late=TRUE) while delay_bucket='on time'.

WITH overall AS (
    SELECT
        'overall' AS breakdown_type,
        'ALL' AS group_value,
        COUNT(*)::BIGINT AS n,
        SUM(CASE WHEN is_late THEN 1 ELSE 0 END)::BIGINT AS late_count,
        SUM(CASE WHEN is_late_gt7 THEN 1 ELSE 0 END)::BIGINT AS late_gt7_count,
        ROUND(AVG(delay_days), 4) AS mean_delay_days
    FROM v_orders_enriched
    WHERE is_delivered = TRUE
),
by_bucket AS (
    SELECT
        'delay_bucket' AS breakdown_type,
        delay_bucket AS group_value,
        COUNT(*)::BIGINT AS n,
        SUM(CASE WHEN is_late THEN 1 ELSE 0 END)::BIGINT AS late_count,
        SUM(CASE WHEN is_late_gt7 THEN 1 ELSE 0 END)::BIGINT AS late_gt7_count,
        ROUND(AVG(delay_days), 4) AS mean_delay_days
    FROM v_orders_enriched
    WHERE is_delivered = TRUE
    GROUP BY delay_bucket
),
by_month AS (
    SELECT
        'purchase_month' AS breakdown_type,
        purchase_month AS group_value,
        COUNT(*)::BIGINT AS n,
        SUM(CASE WHEN is_late THEN 1 ELSE 0 END)::BIGINT AS late_count,
        SUM(CASE WHEN is_late_gt7 THEN 1 ELSE 0 END)::BIGINT AS late_gt7_count,
        ROUND(AVG(delay_days), 4) AS mean_delay_days
    FROM v_orders_enriched
    WHERE is_delivered = TRUE
    GROUP BY purchase_month
),
by_state AS (
    SELECT
        'customer_state' AS breakdown_type,
        customer_state AS group_value,
        COUNT(*)::BIGINT AS n,
        SUM(CASE WHEN is_late THEN 1 ELSE 0 END)::BIGINT AS late_count,
        SUM(CASE WHEN is_late_gt7 THEN 1 ELSE 0 END)::BIGINT AS late_gt7_count,
        ROUND(AVG(delay_days), 4) AS mean_delay_days
    FROM v_orders_enriched
    WHERE is_delivered = TRUE
    GROUP BY customer_state
),
combined AS (
    SELECT * FROM overall
    UNION ALL
    SELECT * FROM by_bucket
    UNION ALL
    SELECT * FROM by_month
    UNION ALL
    SELECT * FROM by_state
)
SELECT
    breakdown_type,
    group_value,
    n,
    ROUND(n * 100.0 / (SELECT n FROM overall), 4) AS pct_of_delivered,
    late_count,
    ROUND(late_count * 1.0 / NULLIF(n, 0), 6) AS late_rate,
    ROUND(late_count * 100.0 / NULLIF(n, 0), 4) AS late_rate_pct,
    late_gt7_count,
    ROUND(late_gt7_count * 1.0 / NULLIF(n, 0), 6) AS late_gt7_rate,
    ROUND(late_gt7_count * 100.0 / NULLIF(n, 0), 4) AS late_gt7_rate_pct,
    mean_delay_days,
    (n < 100) AS LOW_N
FROM combined
ORDER BY breakdown_type, group_value;
