-- Q7: First-order review score vs repeat_90d
-- Question: How does 90-day repeat purchase rate vary by first-order review score (1-2 stars vs 3 stars vs 4-5 stars, and by exact score)?
-- Definition: Eligible 90-day first-time customers grouped by first-order review_score band and exact score (including missing reviews).
-- Limitations: Associational only; customers with 0 reviews (NULL) are shown separately to avoid silent dropping.

WITH grouped AS (
    SELECT
        'score_band' AS grouping_type,
        CASE
            WHEN review_score IS NULL THEN 'missing_review'
            WHEN review_score <= 2 THEN '1-2 stars'
            WHEN review_score = 3 THEN '3 stars'
            ELSE '4-5 stars'
        END AS review_group,
        repeat_90d
    FROM v_customer_first_orders
    WHERE eligible_90d = TRUE
    UNION ALL
    SELECT
        'exact_score' AS grouping_type,
        COALESCE(CAST(review_score AS VARCHAR), 'missing_review') AS review_group,
        repeat_90d
    FROM v_customer_first_orders
    WHERE eligible_90d = TRUE
)
SELECT
    grouping_type,
    review_group,
    COUNT(*)::BIGINT AS n,
    SUM(repeat_90d)::BIGINT AS repeaters,
    ROUND(AVG(repeat_90d), 6) AS repeat_90d_rate,
    ROUND(AVG(repeat_90d) * 100.0, 4) AS repeat_90d_rate_pct,
    (COUNT(*) < 100) AS LOW_N
FROM grouped
GROUP BY grouping_type, review_group
ORDER BY grouping_type, review_group;
