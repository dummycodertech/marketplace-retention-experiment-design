-- Q10: Primary payment type and installments vs repeat_90d
-- Question: How does repeat_90d vary by primary payment method and maximum installment count?
-- Definition: Eligible 90-day first-time customers grouped by primary_payment_type and by max_installments buckets.
-- Limitations: Associational only; payment method and installment count correlate strongly with order value and product category.

WITH by_type AS (
    SELECT
        'primary_payment_type' AS dimension,
        COALESCE(primary_payment_type, '<NULL>') AS group_value,
        COUNT(*)::BIGINT AS n,
        SUM(repeat_90d)::BIGINT AS repeaters,
        ROUND(AVG(repeat_90d), 6) AS repeat_90d_rate,
        ROUND(AVG(repeat_90d) * 100.0, 4) AS repeat_90d_rate_pct,
        ROUND(AVG(order_value), 2) AS avg_order_value
    FROM v_customer_first_orders
    WHERE eligible_90d = TRUE
    GROUP BY COALESCE(primary_payment_type, '<NULL>')
),
by_inst AS (
    SELECT
        'installments_bucket' AS dimension,
        CASE
            WHEN max_installments IS NULL THEN '<NULL>'
            WHEN max_installments <= 1 THEN '0-1'
            WHEN max_installments BETWEEN 2 AND 3 THEN '2-3'
            WHEN max_installments BETWEEN 4 AND 6 THEN '4-6'
            WHEN max_installments BETWEEN 7 AND 10 THEN '7-10'
            ELSE '11+'
        END AS group_value,
        COUNT(*)::BIGINT AS n,
        SUM(repeat_90d)::BIGINT AS repeaters,
        ROUND(AVG(repeat_90d), 6) AS repeat_90d_rate,
        ROUND(AVG(repeat_90d) * 100.0, 4) AS repeat_90d_rate_pct,
        ROUND(AVG(order_value), 2) AS avg_order_value
    FROM v_customer_first_orders
    WHERE eligible_90d = TRUE
    GROUP BY 2
),
combined AS (
    SELECT * FROM by_type
    UNION ALL
    SELECT * FROM by_inst
)
SELECT
    dimension,
    group_value,
    n,
    repeaters,
    repeat_90d_rate,
    repeat_90d_rate_pct,
    avg_order_value,
    (n < 100) AS LOW_N
FROM combined
ORDER BY dimension, repeat_90d_rate DESC, n DESC;
