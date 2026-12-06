-- Q4: RFM-style segments on Recency and Monetary quintiles (Frequency is nearly constant ~1)
-- Question: How do segment size, average order value, and repeat_90d rate vary across Recency x Monetary segments?
-- Definition: Among eligible_90d first-time customers, compute NTILE(5) for Recency (first_delivery_date ASC, so R=5 is most recent) and Monetary (order_value ASC, so M=5 is highest spend). Group into 3x3 bands (Low/Mid/High R x M).
-- Limitations: Frequency is ~1 across nearly all Olist customers by construction at first-order baseline (total_qualifying_orders > 1 is reported per segment for transparency).

WITH base AS (
    SELECT
        customer_unique_id,
        first_delivery_date,
        EXTRACT(EPOCH FROM (max_purchase_ts - first_delivery_date)) / 86400.0 AS recency_days,
        order_value,
        repeat_90d,
        total_qualifying_orders,
        NTILE(5) OVER (ORDER BY first_delivery_date ASC, first_order_id ASC) AS r_quintile,
        NTILE(5) OVER (ORDER BY order_value ASC, first_order_id ASC) AS m_quintile
    FROM v_customer_first_orders
    WHERE eligible_90d = TRUE
      AND order_value IS NOT NULL
),
segmented AS (
    SELECT
        *,
        CASE
            WHEN r_quintile >= 4 THEN 'Recent (R4-5)'
            WHEN r_quintile = 3 THEN 'Mid-Recency (R3)'
            ELSE 'Older (R1-2)'
        END AS recency_band,
        CASE
            WHEN m_quintile >= 4 THEN 'High-Spend (M4-5)'
            WHEN m_quintile = 3 THEN 'Mid-Spend (M3)'
            ELSE 'Low-Spend (M1-2)'
        END AS monetary_band
    FROM base
)
SELECT
    recency_band || ' / ' || monetary_band AS rfm_segment,
    recency_band,
    monetary_band,
    COUNT(*)::BIGINT AS n,
    ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER (), 4) AS pct_of_eligible,
    ROUND(AVG(order_value), 2) AS avg_order_value,
    ROUND(AVG(recency_days), 1) AS avg_recency_days,
    ROUND(AVG(total_qualifying_orders), 4) AS avg_total_orders,
    SUM(repeat_90d)::BIGINT AS repeaters,
    ROUND(AVG(repeat_90d), 6) AS repeat_90d_rate,
    ROUND(AVG(repeat_90d) * 100.0, 4) AS repeat_90d_rate_pct,
    (COUNT(*) < 100) AS LOW_N
FROM segmented
GROUP BY recency_band, monetary_band
ORDER BY repeat_90d_rate DESC, avg_order_value DESC;
