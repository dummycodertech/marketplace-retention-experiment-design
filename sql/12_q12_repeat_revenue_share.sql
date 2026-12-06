-- Q12: Share of total delivered order value contributed by customers with 2+ delivered orders vs 1 delivered order
-- Question: What share of total delivered merchandise value (order_value) comes from repeat buyers (2+ delivered orders) vs one-time buyers (1 delivered order)?
-- Definition: All customers with >=1 delivered order (v_orders_enriched WHERE is_delivered = TRUE), grouped by customer_unique_id order count (1 vs 2+).
-- Limitations: Right-censoring truncates follow-up for late-arriving customers; reflects observed 2016-2018 window only.

WITH customer_totals AS (
    SELECT
        customer_unique_id,
        COUNT(DISTINCT order_id)::BIGINT AS delivered_order_count,
        COALESCE(SUM(order_value), 0.0) AS cust_order_value,
        COALESCE(SUM(payment_value), 0.0) AS cust_payment_value
    FROM v_orders_enriched
    WHERE is_delivered = TRUE
    GROUP BY customer_unique_id
),
bucketed AS (
    SELECT
        CASE WHEN delivered_order_count >= 2 THEN '2+ delivered orders' ELSE '1 delivered order' END AS customer_group,
        delivered_order_count,
        cust_order_value,
        cust_payment_value
    FROM customer_totals
)
SELECT
    customer_group,
    COUNT(*)::BIGINT AS n,
    ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER (), 4) AS pct_of_customers,
    SUM(delivered_order_count)::BIGINT AS total_orders,
    ROUND(SUM(cust_order_value), 2) AS total_order_value,
    ROUND(SUM(cust_order_value) * 100.0 / SUM(SUM(cust_order_value)) OVER (), 4) AS share_of_order_value_pct,
    ROUND(SUM(cust_payment_value), 2) AS total_payment_value,
    ROUND(SUM(cust_payment_value) * 100.0 / SUM(SUM(cust_payment_value)) OVER (), 4) AS share_of_payment_value_pct,
    (COUNT(*) < 100) AS LOW_N
FROM bucketed
GROUP BY customer_group
ORDER BY customer_group;
