-- Q2: Days from first delivery to second qualifying order among repeaters
-- Question: Among repeaters, how quickly does the second order occur after first delivery (median, p25, p75, p90)?
-- Definition: days_to_second_order = (earliest qualifying order purchase timestamp after first_delivery_date - first_delivery_date) in fractional days.
-- Limitations: Restricted to customers with a qualifying order strictly after first delivery; all-horizon repeaters have uneven follow-up time compared to eligible_90d repeaters.

WITH scopes AS (
    SELECT
        'all_post_delivery_repeaters' AS scope,
        days_to_second_order
    FROM v_customer_first_orders
    WHERE days_to_second_order IS NOT NULL
    UNION ALL
    SELECT
        'repeat_90d_eligible_repeaters' AS scope,
        days_to_second_order
    FROM v_customer_first_orders
    WHERE eligible_90d = TRUE
      AND repeat_90d = 1
      AND days_to_second_order IS NOT NULL
)
SELECT
    scope,
    COUNT(*)::BIGINT AS n,
    ROUND(QUANTILE_CONT(days_to_second_order, 0.25), 4) AS p25_days,
    ROUND(QUANTILE_CONT(days_to_second_order, 0.50), 4) AS median_days,
    ROUND(QUANTILE_CONT(days_to_second_order, 0.75), 4) AS p75_days,
    ROUND(QUANTILE_CONT(days_to_second_order, 0.90), 4) AS p90_days,
    ROUND(AVG(days_to_second_order), 4) AS mean_days,
    (COUNT(*) < 30) AS LOW_N
FROM scopes
GROUP BY scope
ORDER BY scope;
