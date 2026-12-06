-- Q1: Overall repeat_90d rate among eligible customers plus sensitivity windows
-- Question: What is the overall 90-day post-delivery repeat purchase rate (primary) and how sensitive is it to 30/60/180-day and purchase-anchored windows?
-- Definition: repeat_90d = customer places a subsequent qualifying order (not canceled/unavailable) after first delivery and within 90 days, restricted to customers with first_delivery_date + 90d <= max_purchase_ts.
-- Limitations: Right-censoring excludes recent cohorts (especially for 180d); Olist spans 2016-2018 and customers may purchase outside Olist or under new accounts.

WITH metrics AS (
    SELECT 'repeat_90d' AS metric, TRUE AS is_primary, 90 AS window_days, 'delivery_anchored' AS anchor,
           COUNT(*) FILTER (WHERE eligible_90d)::BIGINT AS n,
           SUM(repeat_90d) FILTER (WHERE eligible_90d)::BIGINT AS repeaters
    FROM v_customer_first_orders
    UNION ALL
    SELECT 'repeat_30d' AS metric, FALSE AS is_primary, 30 AS window_days, 'delivery_anchored' AS anchor,
           COUNT(*) FILTER (WHERE eligible_30d)::BIGINT AS n,
           SUM(repeat_30d) FILTER (WHERE eligible_30d)::BIGINT AS repeaters
    FROM v_customer_first_orders
    UNION ALL
    SELECT 'repeat_60d' AS metric, FALSE AS is_primary, 60 AS window_days, 'delivery_anchored' AS anchor,
           COUNT(*) FILTER (WHERE eligible_60d)::BIGINT AS n,
           SUM(repeat_60d) FILTER (WHERE eligible_60d)::BIGINT AS repeaters
    FROM v_customer_first_orders
    UNION ALL
    SELECT 'repeat_180d' AS metric, FALSE AS is_primary, 180 AS window_days, 'delivery_anchored' AS anchor,
           COUNT(*) FILTER (WHERE eligible_180d)::BIGINT AS n,
           SUM(repeat_180d) FILTER (WHERE eligible_180d)::BIGINT AS repeaters
    FROM v_customer_first_orders
    UNION ALL
    SELECT 'repeat_90d_purchase_anchored' AS metric, FALSE AS is_primary, 90 AS window_days, 'purchase_anchored' AS anchor,
           COUNT(*) FILTER (WHERE eligible_90d_purchase)::BIGINT AS n,
           SUM(repeat_90d_purchase_anchored) FILTER (WHERE eligible_90d_purchase)::BIGINT AS repeaters
    FROM v_customer_first_orders
)
SELECT
    metric,
    is_primary,
    window_days,
    anchor,
    repeaters,
    n,
    ROUND(repeaters * 1.0 / NULLIF(n, 0), 6) AS repeat_rate,
    ROUND(repeaters * 100.0 / NULLIF(n, 0), 4) AS repeat_rate_pct,
    (n < 100) AS LOW_N
FROM metrics
ORDER BY is_primary DESC, anchor, window_days;
