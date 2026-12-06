-- Q13: Monthly seasonality of delivered order volume and newly acquired customers (for Phase 5 runtime calibration)
-- Question: How do delivered order volume and weekly new-customer acquisitions vary by month?
-- Definition: Delivered orders by purchase_month, joined with first-order counts (all delivered first orders and eligible_90d first orders) by first_purchase_month.
-- Limitations: Late 2016 and Sep-Oct 2018 are partial/ramp-down months in Olist; Phase 5 will select an explicit steady-state window from this table.

WITH monthly_orders AS (
    SELECT
        purchase_month AS month,
        COUNT(*)::BIGINT AS delivered_orders,
        ROUND(COALESCE(SUM(order_value), 0.0), 2) AS total_order_value
    FROM v_orders_enriched
    WHERE is_delivered = TRUE
    GROUP BY purchase_month
),
monthly_new_cust AS (
    SELECT
        first_purchase_month AS month,
        COUNT(*)::BIGINT AS new_delivered_customers,
        COUNT(*) FILTER (WHERE eligible_90d)::BIGINT AS eligible_90d_customers
    FROM v_customer_first_orders
    GROUP BY first_purchase_month
),
days_per_month AS (
    SELECT
        month,
        DATE_DIFF(
            'day',
            STRPTIME(month || '-01', '%Y-%m-%d'),
            STRPTIME(month || '-01', '%Y-%m-%d') + INTERVAL '1 month'
        ) AS days_in_month
    FROM monthly_orders
)
SELECT
    o.month,
    o.delivered_orders,
    COALESCE(c.new_delivered_customers, 0)::BIGINT AS new_delivered_customers,
    COALESCE(c.eligible_90d_customers, 0)::BIGINT AS eligible_90d_customers,
    o.total_order_value,
    d.days_in_month,
    ROUND(d.days_in_month / 7.0, 4) AS weeks_in_month,
    ROUND(COALESCE(c.new_delivered_customers, 0) / (d.days_in_month / 7.0), 2) AS weekly_new_delivered_customers,
    (o.delivered_orders < 100) AS LOW_N
FROM monthly_orders o
LEFT JOIN monthly_new_cust c
    ON o.month = c.month
JOIN days_per_month d
    ON o.month = d.month
ORDER BY o.month;
