-- Q9: State-level repeat_90d and late-delivery rate (LOW_N flagged; no rankings on LOW_N rows)
-- Question: How do 90-day repeat purchase rates and late-delivery rates vary across Brazilian states?
-- Definition: Eligible 90-day first-time customers grouped by customer_state, paired with state-level late-delivery rate across all delivered orders. Rankings exclude LOW_N (n < 100) states.
-- Limitations: Associational only; geographic differences combine shipping distance, carrier infrastructure, and regional income/category mix.

WITH first_order_state AS (
    SELECT
        customer_state,
        COUNT(*)::BIGINT AS n,
        SUM(repeat_90d)::BIGINT AS repeaters,
        ROUND(AVG(repeat_90d), 6) AS repeat_90d_rate,
        ROUND(AVG(repeat_90d) * 100.0, 4) AS repeat_90d_rate_pct,
        ROUND(AVG(CASE WHEN is_late THEN 1.0 ELSE 0.0 END) * 100.0, 4) AS first_order_late_rate_pct,
        ROUND(AVG(review_score), 4) AS mean_review_score
    FROM v_customer_first_orders
    WHERE eligible_90d = TRUE
    GROUP BY customer_state
),
all_delivered_state AS (
    SELECT
        customer_state,
        COUNT(*)::BIGINT AS delivered_orders_n,
        ROUND(AVG(CASE WHEN is_late THEN 1.0 ELSE 0.0 END) * 100.0, 4) AS all_delivered_late_rate_pct
    FROM v_orders_enriched
    WHERE is_delivered = TRUE
    GROUP BY customer_state
)
SELECT
    f.customer_state,
    f.n,
    f.repeaters,
    f.repeat_90d_rate,
    f.repeat_90d_rate_pct,
    f.first_order_late_rate_pct,
    a.delivered_orders_n,
    a.all_delivered_late_rate_pct,
    f.mean_review_score,
    (f.n < 100) AS LOW_N,
    CASE
        WHEN f.n >= 100 THEN ROW_NUMBER() OVER (PARTITION BY (f.n >= 100) ORDER BY f.repeat_90d_rate DESC, f.n DESC)
        ELSE NULL
    END AS rank_repeat_non_low_n
FROM first_order_state f
LEFT JOIN all_delivered_state a
    ON f.customer_state = a.customer_state
ORDER BY LOW_N ASC, f.repeat_90d_rate DESC, f.n DESC;
