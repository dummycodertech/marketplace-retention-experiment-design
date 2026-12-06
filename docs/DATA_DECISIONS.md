# Data Decisions & Quality Gate (`docs/DATA_DECISIONS.md`)

All data cleaning, grain, and eligibility rules below are implemented in [sql/00_build_views.sql](../sql/00_build_views.sql) and verified by [sql/00_quality/](../sql/00_quality/). Every row count below comes directly from [results/01_data_decisions_impact.csv](../results/01_data_decisions_impact.csv), [results/01_quality_assertions.csv](../results/01_quality_assertions.csv), and [results/00_profile_anomalies.csv](../results/00_profile_anomalies.csv).

---

## 1. Grain & Anti-Fan-Out Rules

1. **Pre-Aggregation Before Joining to Orders (`v_order_items_agg`, `v_order_payments_agg`, `v_order_reviews_agg`):**
   - `raw_order_items` has `112,650` rows across `98,666` orders; `raw_order_payments` has `103,886` rows across `99,440` orders; `raw_order_reviews` has `99,224` rows across `98,673` orders.
   - Each child table is aggregated to **1 row per `order_id`** in its own view before joining to `raw_orders` (`99,441` rows).
   - **Verified Impact:** `v_orders_enriched` has exactly `99,441` rows and `0` duplicate `order_id` values (`01_no_duplicate_order_id.sql`: `PASS`).
2. **Customer Identity (`customer_unique_id`):**
   - `raw_customers` has `99,441` distinct `customer_id` values (1 per order) but `96,096` distinct `customer_unique_id` values.
   - All customer-level retention, cohort, and RFM analyses group strictly by `customer_unique_id`.
3. **Geolocation Table (`raw_geolocation`):**
   - `raw_geolocation` has `1,000,163` rows across `19,015` unique `geolocation_zip_code_prefix` values (`981,148` duplicate zip prefix rows). It is **not** joined directly to orders or customers so no fan-out can occur.

---

## 2. Order & Attribute Definitions (Measured Impacts)

| Rule / Decision | Definition | Measured Row Impact |
| :--- | :--- | :--- |
| **Delivered Order (`is_delivered`)** | `order_status = 'delivered' AND order_delivered_customer_date IS NOT NULL` | `96,470` delivered orders; `2,971` non-delivered orders excluded (includes `8` orders with `order_status = 'delivered'` but `NULL` delivery timestamp, and `6` non-delivered orders with non-null delivery timestamps). |
| **Order Items Missing (`item_count IS NULL`)** | Left join from `raw_orders` to `v_order_items_agg` | `775` total orders have `0` items (`772` are in `canceled`, `unavailable`, or `created` status); `0` delivered orders are missing items. |
| **Payments Missing (`payment_row_count IS NULL`)** | Left join from `raw_orders` to `v_order_payments_agg`; `primary_payment_type` = type with highest `SUM(payment_value)` (tie-break alphabetical); `max_installments = MAX(payment_installments)` | `1` order has `0` payment rows (`order_id` without payment); `3` raw payment rows have `payment_type = 'not_defined'`; `2` raw payment rows have `payment_installments = 0`. |
| **Review Score (`review_score`)** | Latest review per order by `review_answer_timestamp DESC, review_creation_date DESC, review_id DESC` | `547` orders have `> 1` review resolved by latest timestamp; `768` total orders (`646` delivered orders) have `0` reviews (`review_score` is `NULL`). Note: `814` duplicate `review_id` rows exist across different orders in `raw_order_reviews` (preserved per `order_id` before deduplication). |
| **Order Category (`order_category`) & Multi-Category Flag** | English category (`raw_product_category_name_translation`) of highest-`price` item (tie-break: lowest `product_id`, then `order_item_id`). Falls back to Portuguese `product_category_name` (`2` untranslated categories: `pc_gamer`, `portateis_cozinha_e_preparadores_de_alimentos`) or `'unknown'` (`610` products with `NULL` category). | `786` total orders (`780` delivered orders) span `> 1` distinct category (`is_multi_category = TRUE`). Within-category delay analyses run both overall and on single-category orders as a sensitivity check. |
| **Order Value & Freight Ratio** | `order_value = SUM(price)`, `freight_value = SUM(freight_value)`, `freight_ratio = freight_value / NULLIF(order_value, 0)` | Protects against divide-by-zero if any order has `0` item price. |
| **Delivery Delay (`delay_days`, `is_late`, `delay_bucket`)** | `delay_days` = `(order_delivered_customer_date - order_estimated_delivery_date)` in fractional days; `is_late = (delay_days > 0)`; `is_late_gt7 = (delay_days > 7)`. `delay_bucket` uses calendar-day difference (`CAST(delivered AS DATE) - CAST(estimated AS DATE)`): `<0` `'early'`, `=0` `'on time'`, `1..3` `'1-3 days late'`, `4..7` `'4-7 days late'`, `>=8` `'8+ days late'`. | Because `order_estimated_delivery_date` is stored at `00:00:00` midnight in Olist, `1,292` delivered orders arrived on the estimated calendar date after `00:00:00` (`is_late = TRUE` under `delay_days > 0`, while `delay_bucket = 'on time'`). Both indicators are retained transparently. |

---

## 3. Customer First Order, Repeat Metric, and Right-Censoring

1. **First Order (`v_customer_first_orders`):**
   - Earliest delivered order per `customer_unique_id` ordered by `order_purchase_timestamp ASC, order_id ASC`.
   - **Impact:** Out of `96,096` unique customers in `raw_customers`, `93,350` have at least one delivered order (`2,746` customers have no delivered order and are excluded from post-delivery retention analysis).
2. **Primary Repeat Metric (`repeat_90d`):**
   - Binary `1` if the customer places another qualifying order (`order_status NOT IN ('canceled', 'unavailable')` and `order_id != first_order_id`) with `order_purchase_timestamp > first_delivery_date` and `<= first_delivery_date + 90 days`.
3. **Right-Censoring Eligibility (`eligible_90d`):**
   - Customer is eligible for `repeat_90d` if and only if `first_delivery_date + 90 days <= max(order_purchase_timestamp)` (`2018-10-17 17:30:18`).
   - **Impact:** `82,502` customers are eligible for `repeat_90d`; `10,848` customers are excluded due to right-censoring (fewer than 90 days of observable follow-up after first delivery).
   - **Sensitivity Windows:**
     - `eligible_30d`: `93,339` customers (`11` excluded)
     - `eligible_60d`: `89,846` customers (`3,504` excluded)
     - `eligible_180d`: `63,753` customers (`29,597` excluded)
     - `eligible_90d_purchase_anchored`: `84,371` customers (`8,979` excluded)

---

## 4. Quality Gate Results (`results/01_quality_assertions.csv`)

| SQL Check | Check Name | Status | Violations | Checked | Handling / Notes |
| :--- | :--- | :--- | ---: | ---: | :--- |
| `01_no_duplicate_order_id.sql` | `no_duplicate_order_id` | **PASS** | 0 | 99,441 | 1 row per `order_id` confirmed. |
| `02_no_duplicate_customer_first_order.sql` | `no_duplicate_customer_unique_id_first_order` | **PASS** | 0 | 93,350 | 1 row per `customer_unique_id` confirmed. |
| `03_delivered_after_purchase.sql` | `delivered_date_ge_purchase_ts` | **PASS** | 0 | 96,470 | Zero negative delivery durations among delivered orders. *(Note: `166` orders in `raw_orders` had `order_delivered_carrier_date < order_purchase_timestamp`, flagged in raw profiling.)* |
| `04_known_order_status.sql` | `order_status_within_known_set` | **PASS** | 0 | 99,441 | All statuses within expected 8 values. |
| `05_review_score_range.sql` | `review_score_in_1_to_5` | **PASS** | 0 | 99,224 | All review scores in `1..5`. |
| `06_nonnegative_prices.sql` | `item_price_and_freight_nonnegative` | **PASS** | 0 | 112,650 | No negative prices or freight values. |
| `07_orders_have_items.sql` | `every_order_has_at_least_one_item` | **FAIL** | 775 | 99,441 | **Reported openly:** `775` raw orders lack item rows (`772` are `canceled`/`unavailable`/`created`; `0` delivered orders lack items). |
