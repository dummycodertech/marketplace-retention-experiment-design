-- Q3: Monthly cohort retention (long format for heatmap)
-- Question: How do 30d, 60d, 90d, and 180d repeat rates vary across monthly first-order cohorts?
-- Definition: Cohort = first_purchase_month of delivered first order. Cohorts with >=500 total first-time customers are flagged is_cohort_ge_500 = TRUE; smaller cohorts are retained and flagged.
-- Limitations: Later cohorts have fewer or zero eligible customers for longer windows (90d/180d) due to right-censoring; 2016/early-2017 cohorts have small sample sizes.

WITH cohort_sizes AS (
    SELECT
        first_purchase_month AS cohort_month,
        COUNT(*)::BIGINT AS cohort_total_n
    FROM v_customer_first_orders
    GROUP BY first_purchase_month
),
long_windows AS (
    SELECT first_purchase_month AS cohort_month, 30 AS horizon_days, eligible_30d AS eligible, repeat_30d AS repeated
    FROM v_customer_first_orders
    UNION ALL
    SELECT first_purchase_month AS cohort_month, 60 AS horizon_days, eligible_60d AS eligible, repeat_60d AS repeated
    FROM v_customer_first_orders
    UNION ALL
    SELECT first_purchase_month AS cohort_month, 90 AS horizon_days, eligible_90d AS eligible, repeat_90d AS repeated
    FROM v_customer_first_orders
    UNION ALL
    SELECT first_purchase_month AS cohort_month, 180 AS horizon_days, eligible_180d AS eligible, repeat_180d AS repeated
    FROM v_customer_first_orders
)
SELECT
    lw.cohort_month,
    lw.horizon_days,
    cs.cohort_total_n,
    (cs.cohort_total_n >= 500) AS is_cohort_ge_500,
    COUNT(*) FILTER (WHERE lw.eligible)::BIGINT AS n,
    COALESCE(SUM(lw.repeated) FILTER (WHERE lw.eligible), 0)::BIGINT AS repeaters,
    ROUND(
        COALESCE(SUM(lw.repeated) FILTER (WHERE lw.eligible), 0) * 1.0
        / NULLIF(COUNT(*) FILTER (WHERE lw.eligible), 0),
        6
    ) AS repeat_rate,
    ROUND(
        COALESCE(SUM(lw.repeated) FILTER (WHERE lw.eligible), 0) * 100.0
        / NULLIF(COUNT(*) FILTER (WHERE lw.eligible), 0),
        4
    ) AS repeat_rate_pct,
    (COUNT(*) FILTER (WHERE lw.eligible) < 100) AS LOW_N
FROM long_windows lw
JOIN cohort_sizes cs
    ON lw.cohort_month = cs.cohort_month
GROUP BY lw.cohort_month, lw.horizon_days, cs.cohort_total_n
HAVING COUNT(*) FILTER (WHERE lw.eligible) > 0
ORDER BY lw.cohort_month, lw.horizon_days;
