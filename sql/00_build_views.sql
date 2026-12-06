-- Phase 2: Canonical analytical views for Olist (anti-fan-out grain enforcement)
-- Grain rules:
--   1. Aggregate order_items, order_payments, and order_reviews to 1 row per order_id BEFORE joining to orders.
--   2. Identify customers strictly by customer_unique_id (customer_id is per-order in Olist).
--   3. Delivered orders require order_status = 'delivered' AND order_delivered_customer_date IS NOT NULL.

CREATE OR REPLACE VIEW v_order_items_agg AS
WITH items_with_cat AS (
    SELECT
        oi.order_id,
        oi.order_item_id,
        oi.product_id,
        oi.seller_id,
        oi.price,
        oi.freight_value,
        COALESCE(
            t.product_category_name_english,
            p.product_category_name,
            'unknown'
        ) AS category_name
    FROM raw_order_items oi
    LEFT JOIN raw_products p
        ON oi.product_id = p.product_id
    LEFT JOIN raw_product_category_name_translation t
        ON p.product_category_name = t.product_category_name
),
ranked_cat AS (
    SELECT
        order_id,
        category_name AS order_category,
        ROW_NUMBER() OVER (
            PARTITION BY order_id
            ORDER BY price DESC NULLS LAST, product_id ASC, order_item_id ASC
        ) AS rn
    FROM items_with_cat
),
agg AS (
    SELECT
        order_id,
        SUM(price) AS order_value,
        SUM(freight_value) AS freight_value,
        SUM(freight_value) / NULLIF(SUM(price), 0) AS freight_ratio,
        COUNT(*)::BIGINT AS item_count,
        COUNT(DISTINCT category_name)::BIGINT AS distinct_category_count,
        (COUNT(DISTINCT category_name) > 1) AS is_multi_category
    FROM items_with_cat
    GROUP BY order_id
)
SELECT
    a.order_id,
    a.order_value,
    a.freight_value,
    a.freight_ratio,
    a.item_count,
    r.order_category,
    a.distinct_category_count,
    a.is_multi_category
FROM agg a
JOIN ranked_cat r
    ON a.order_id = r.order_id
   AND r.rn = 1;

CREATE OR REPLACE VIEW v_order_payments_agg AS
WITH pay_by_type AS (
    SELECT
        order_id,
        payment_type,
        SUM(payment_value) AS type_value
    FROM raw_order_payments
    GROUP BY order_id, payment_type
),
ranked_type AS (
    SELECT
        order_id,
        payment_type AS primary_payment_type,
        ROW_NUMBER() OVER (
            PARTITION BY order_id
            ORDER BY type_value DESC NULLS LAST, payment_type ASC
        ) AS rn
    FROM pay_by_type
),
agg AS (
    SELECT
        order_id,
        SUM(payment_value) AS payment_value,
        MAX(payment_installments) AS max_installments,
        COUNT(*)::BIGINT AS payment_row_count
    FROM raw_order_payments
    GROUP BY order_id
)
SELECT
    a.order_id,
    a.payment_value,
    rt.primary_payment_type,
    a.max_installments,
    a.payment_row_count
FROM agg a
JOIN ranked_type rt
    ON a.order_id = rt.order_id
   AND rt.rn = 1;

CREATE OR REPLACE VIEW v_order_reviews_agg AS
WITH ranked_reviews AS (
    SELECT
        order_id,
        review_id,
        review_score,
        review_creation_date,
        review_answer_timestamp,
        COUNT(*) OVER (PARTITION BY order_id) AS review_count,
        ROW_NUMBER() OVER (
            PARTITION BY order_id
            ORDER BY review_answer_timestamp DESC NULLS LAST,
                     review_creation_date DESC NULLS LAST,
                     review_id DESC
        ) AS rn
    FROM raw_order_reviews
)
SELECT
    order_id,
    review_score,
    review_count::BIGINT AS review_count,
    (review_count > 1) AS has_multiple_reviews,
    review_answer_timestamp
FROM ranked_reviews
WHERE rn = 1;

CREATE OR REPLACE VIEW v_orders_enriched AS
SELECT
    o.order_id,
    o.customer_id,
    c.customer_unique_id,
    c.customer_zip_code_prefix,
    c.customer_city,
    c.customer_state,
    o.order_status,
    o.order_purchase_timestamp,
    o.order_approved_at,
    o.order_delivered_carrier_date,
    o.order_delivered_customer_date,
    o.order_estimated_delivery_date,
    STRFTIME(o.order_purchase_timestamp, '%Y-%m') AS purchase_month,
    CASE
        WHEN o.order_delivered_customer_date IS NOT NULL
        THEN STRFTIME(o.order_delivered_customer_date, '%Y-%m')
        ELSE NULL
    END AS delivery_month,
    (o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL) AS is_delivered,
    CASE
        WHEN o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL
        THEN EXTRACT(EPOCH FROM (o.order_delivered_customer_date - o.order_estimated_delivery_date)) / 86400.0
        ELSE NULL
    END AS delay_days,
    CASE
        WHEN o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL
        THEN DATE_DIFF('day', CAST(o.order_estimated_delivery_date AS DATE), CAST(o.order_delivered_customer_date AS DATE))
        ELSE NULL
    END AS delay_calendar_days,
    CASE
        WHEN o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL
        THEN (EXTRACT(EPOCH FROM (o.order_delivered_customer_date - o.order_estimated_delivery_date)) / 86400.0 > 0)
        ELSE NULL
    END AS is_late,
    CASE
        WHEN o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL
        THEN (EXTRACT(EPOCH FROM (o.order_delivered_customer_date - o.order_estimated_delivery_date)) / 86400.0 > 7)
        ELSE NULL
    END AS is_late_gt7,
    CASE
        WHEN o.order_status = 'delivered' AND o.order_delivered_customer_date IS NOT NULL THEN
            CASE
                WHEN DATE_DIFF('day', CAST(o.order_estimated_delivery_date AS DATE), CAST(o.order_delivered_customer_date AS DATE)) < 0 THEN 'early'
                WHEN DATE_DIFF('day', CAST(o.order_estimated_delivery_date AS DATE), CAST(o.order_delivered_customer_date AS DATE)) = 0 THEN 'on time'
                WHEN DATE_DIFF('day', CAST(o.order_estimated_delivery_date AS DATE), CAST(o.order_delivered_customer_date AS DATE)) BETWEEN 1 AND 3 THEN '1-3 days late'
                WHEN DATE_DIFF('day', CAST(o.order_estimated_delivery_date AS DATE), CAST(o.order_delivered_customer_date AS DATE)) BETWEEN 4 AND 7 THEN '4-7 days late'
                ELSE '8+ days late'
            END
        ELSE NULL
    END AS delay_bucket,
    i.order_value,
    i.freight_value,
    i.freight_ratio,
    i.item_count,
    i.order_category,
    i.distinct_category_count,
    i.is_multi_category,
    p.payment_value,
    p.primary_payment_type,
    p.max_installments,
    p.payment_row_count,
    r.review_score,
    r.review_count,
    r.has_multiple_reviews
FROM raw_orders o
JOIN raw_customers c
    ON o.customer_id = c.customer_id
LEFT JOIN v_order_items_agg i
    ON o.order_id = i.order_id
LEFT JOIN v_order_payments_agg p
    ON o.order_id = p.order_id
LEFT JOIN v_order_reviews_agg r
    ON o.order_id = r.order_id;

CREATE OR REPLACE VIEW v_customer_first_orders AS
WITH max_ts AS (
    SELECT MAX(order_purchase_timestamp) AS max_purchase_ts
    FROM raw_orders
),
delivered_ranked AS (
    SELECT
        *,
        ROW_NUMBER() OVER (
            PARTITION BY customer_unique_id
            ORDER BY order_purchase_timestamp ASC, order_id ASC
        ) AS delivered_rn
    FROM v_orders_enriched
    WHERE is_delivered = TRUE
),
first_orders AS (
    SELECT *
    FROM delivered_ranked
    WHERE delivered_rn = 1
),
qualifying_orders AS (
    SELECT
        customer_unique_id,
        order_id,
        order_purchase_timestamp,
        is_delivered,
        order_value
    FROM v_orders_enriched
    WHERE order_status NOT IN ('canceled', 'unavailable')
),
repeat_agg AS (
    SELECT
        f.customer_unique_id,
        MAX(CASE
            WHEN q.order_id <> f.order_id
             AND q.order_purchase_timestamp > f.order_delivered_customer_date
             AND q.order_purchase_timestamp <= f.order_delivered_customer_date + INTERVAL '30 days'
            THEN 1 ELSE 0
        END) AS repeat_30d,
        MAX(CASE
            WHEN q.order_id <> f.order_id
             AND q.order_purchase_timestamp > f.order_delivered_customer_date
             AND q.order_purchase_timestamp <= f.order_delivered_customer_date + INTERVAL '60 days'
            THEN 1 ELSE 0
        END) AS repeat_60d,
        MAX(CASE
            WHEN q.order_id <> f.order_id
             AND q.order_purchase_timestamp > f.order_delivered_customer_date
             AND q.order_purchase_timestamp <= f.order_delivered_customer_date + INTERVAL '90 days'
            THEN 1 ELSE 0
        END) AS repeat_90d,
        MAX(CASE
            WHEN q.order_id <> f.order_id
             AND q.order_purchase_timestamp > f.order_delivered_customer_date
             AND q.order_purchase_timestamp <= f.order_delivered_customer_date + INTERVAL '180 days'
            THEN 1 ELSE 0
        END) AS repeat_180d,
        MAX(CASE
            WHEN q.order_id <> f.order_id
             AND q.order_purchase_timestamp > f.order_purchase_timestamp
             AND q.order_purchase_timestamp <= f.order_purchase_timestamp + INTERVAL '90 days'
            THEN 1 ELSE 0
        END) AS repeat_90d_purchase_anchored,
        MIN(CASE
            WHEN q.order_id <> f.order_id
             AND q.order_purchase_timestamp > f.order_delivered_customer_date
            THEN q.order_purchase_timestamp
            ELSE NULL
        END) AS second_qualifying_order_ts,
        COUNT(DISTINCT q.order_id)::BIGINT AS total_qualifying_orders,
        COUNT(DISTINCT CASE WHEN q.is_delivered THEN q.order_id END)::BIGINT AS total_delivered_orders,
        COALESCE(SUM(q.order_value), 0.0) AS customer_total_order_value
    FROM first_orders f
    LEFT JOIN qualifying_orders q
        ON f.customer_unique_id = q.customer_unique_id
    GROUP BY f.customer_unique_id
)
SELECT
    f.customer_unique_id,
    f.order_id AS first_order_id,
    f.order_purchase_timestamp AS first_purchase_ts,
    f.order_delivered_customer_date AS first_delivery_date,
    f.order_estimated_delivery_date AS first_estimated_delivery_date,
    f.purchase_month AS first_purchase_month,
    f.delivery_month AS first_delivery_month,
    f.customer_state,
    f.customer_city,
    f.order_category,
    f.is_multi_category,
    f.order_value,
    f.freight_value,
    f.freight_ratio,
    f.item_count,
    f.payment_value,
    f.primary_payment_type,
    f.max_installments,
    f.review_score,
    f.delay_days,
    f.delay_calendar_days,
    f.is_late,
    f.is_late_gt7,
    f.delay_bucket,
    m.max_purchase_ts,
    (f.order_delivered_customer_date + INTERVAL '30 days' <= m.max_purchase_ts) AS eligible_30d,
    (f.order_delivered_customer_date + INTERVAL '60 days' <= m.max_purchase_ts) AS eligible_60d,
    (f.order_delivered_customer_date + INTERVAL '90 days' <= m.max_purchase_ts) AS eligible_90d,
    (f.order_delivered_customer_date + INTERVAL '180 days' <= m.max_purchase_ts) AS eligible_180d,
    (f.order_purchase_timestamp + INTERVAL '90 days' <= m.max_purchase_ts) AS eligible_90d_purchase,
    ra.repeat_30d,
    ra.repeat_60d,
    ra.repeat_90d,
    ra.repeat_180d,
    ra.repeat_90d_purchase_anchored,
    ra.second_qualifying_order_ts,
    CASE
        WHEN ra.second_qualifying_order_ts IS NOT NULL
        THEN EXTRACT(EPOCH FROM (ra.second_qualifying_order_ts - f.order_delivered_customer_date)) / 86400.0
        ELSE NULL
    END AS days_to_second_order,
    ra.total_qualifying_orders,
    ra.total_delivered_orders,
    ra.customer_total_order_value
FROM first_orders f
CROSS JOIN max_ts m
JOIN repeat_agg ra
    ON f.customer_unique_id = ra.customer_unique_id;
