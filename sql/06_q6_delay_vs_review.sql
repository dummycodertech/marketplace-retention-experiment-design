-- Q6: Delay bucket vs review score overall and within top 10 categories (Simpson's paradox + single-category sensitivity)
-- Question: How do mean review score and share of 1-2 star reviews vary across delay buckets overall and within each of the top 10 categories?
-- Definition: Delivered orders with non-null review_score. Top 10 categories defined by delivered order count (with non-null review_score). Single-category sensitivity restricts to is_multi_category = FALSE.
-- Limitations: Associational only; unmeasured confounders (carrier, seller quality, product type) may correlate with both delay and review score.

WITH base AS (
    SELECT
        order_id,
        order_category,
        is_multi_category,
        delay_bucket,
        review_score
    FROM v_orders_enriched
    WHERE is_delivered = TRUE
      AND review_score IS NOT NULL
),
top10_cats AS (
    SELECT order_category
    FROM base
    GROUP BY order_category
    ORDER BY COUNT(*) DESC
    LIMIT 10
),
unioned AS (
    SELECT 'overall_all_orders' AS scope, 'ALL' AS category, delay_bucket, review_score
    FROM base
    UNION ALL
    SELECT 'overall_single_category' AS scope, 'ALL' AS category, delay_bucket, review_score
    FROM base
    WHERE is_multi_category = FALSE
    UNION ALL
    SELECT 'top10_category_all_orders' AS scope, b.order_category AS category, b.delay_bucket, b.review_score
    FROM base b
    JOIN top10_cats t ON b.order_category = t.order_category
    UNION ALL
    SELECT 'top10_category_single_category' AS scope, b.order_category AS category, b.delay_bucket, b.review_score
    FROM base b
    JOIN top10_cats t ON b.order_category = t.order_category
    WHERE b.is_multi_category = FALSE
)
SELECT
    scope,
    category,
    delay_bucket,
    COUNT(*)::BIGINT AS n,
    ROUND(AVG(review_score), 4) AS mean_review_score,
    SUM(CASE WHEN review_score <= 2 THEN 1 ELSE 0 END)::BIGINT AS low_star_count,
    ROUND(AVG(CASE WHEN review_score <= 2 THEN 1.0 ELSE 0.0 END), 6) AS share_1_2_star,
    ROUND(AVG(CASE WHEN review_score <= 2 THEN 1.0 ELSE 0.0 END) * 100.0, 4) AS share_1_2_star_pct,
    (COUNT(*) < 100) AS LOW_N
FROM unioned
GROUP BY scope, category, delay_bucket
ORDER BY scope, category,
    CASE delay_bucket
        WHEN 'early' THEN 1
        WHEN 'on time' THEN 2
        WHEN '1-3 days late' THEN 3
        WHEN '4-7 days late' THEN 4
        ELSE 5
    END;
