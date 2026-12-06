-- Q8: Category-level repeat_90d (categories with >= 300 eligible customers only)
-- Question: Which product categories are associated with the highest and lowest 90-day repeat purchase rates?
-- Definition: Eligible 90-day first-time customers grouped by order_category (English category of highest-priced item), restricted to categories with >= 300 eligible customers.
-- Limitations: Associational only; category differences reflect product lifecycle (consumables vs durables) as well as customer mix.

SELECT
    order_category,
    COUNT(*)::BIGINT AS n,
    SUM(repeat_90d)::BIGINT AS repeaters,
    ROUND(AVG(repeat_90d), 6) AS repeat_90d_rate,
    ROUND(AVG(repeat_90d) * 100.0, 4) AS repeat_90d_rate_pct,
    ROUND(AVG(order_value), 2) AS avg_order_value,
    ROUND(AVG(review_score), 4) AS mean_review_score,
    ROUND(AVG(CASE WHEN is_late THEN 1.0 ELSE 0.0 END) * 100.0, 4) AS late_rate_pct,
    (COUNT(*) < 100) AS LOW_N
FROM v_customer_first_orders
WHERE eligible_90d = TRUE
GROUP BY order_category
HAVING COUNT(*) >= 300
ORDER BY repeat_90d_rate DESC, n DESC;
