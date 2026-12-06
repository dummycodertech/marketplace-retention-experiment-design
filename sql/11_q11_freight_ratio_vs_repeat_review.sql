-- Q11: Freight ratio quintiles vs repeat_90d and review score
-- Question: How do 90-day repeat purchase rate and review score vary across quintiles of freight-to-item-value ratio?
-- Definition: Eligible 90-day first-time customers with non-null freight_ratio split into NTILE(5) quintiles (Q1 = lowest freight ratio, Q5 = highest freight ratio).
-- Limitations: Associational only; freight_ratio is inversely correlated with item price and varies by item weight and distance.

WITH quintiled AS (
    SELECT
        freight_ratio,
        order_value,
        freight_value,
        repeat_90d,
        review_score,
        NTILE(5) OVER (ORDER BY freight_ratio ASC, first_order_id ASC) AS freight_ratio_quintile
    FROM v_customer_first_orders
    WHERE eligible_90d = TRUE
      AND freight_ratio IS NOT NULL
)
SELECT
    freight_ratio_quintile,
    COUNT(*)::BIGINT AS n,
    ROUND(MIN(freight_ratio), 4) AS min_freight_ratio,
    ROUND(QUANTILE_CONT(freight_ratio, 0.50), 4) AS median_freight_ratio,
    ROUND(MAX(freight_ratio), 4) AS max_freight_ratio,
    ROUND(AVG(order_value), 2) AS avg_order_value,
    SUM(repeat_90d)::BIGINT AS repeaters,
    ROUND(AVG(repeat_90d), 6) AS repeat_90d_rate,
    ROUND(AVG(repeat_90d) * 100.0, 4) AS repeat_90d_rate_pct,
    COUNT(review_score)::BIGINT AS reviewed_n,
    ROUND(AVG(review_score), 4) AS mean_review_score,
    ROUND(AVG(CASE WHEN review_score <= 2 THEN 1.0 ELSE 0.0 END) * 100.0, 4) AS share_1_2_star_pct,
    (COUNT(*) < 100) AS LOW_N
FROM quintiled
GROUP BY freight_ratio_quintile
ORDER BY freight_ratio_quintile;
