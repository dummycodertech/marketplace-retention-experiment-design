# Data Manifest (`data/MANIFEST.md`)

Raw data files live under `data/raw/` (gitignored) and the local DuckDB database lives at `data/olist.duckdb` (gitignored). Neither is committed to version control.

## Datasets & Attribution
1. **Olist Brazilian E-Commerce Public Dataset**
   - Source: Official Kaggle dataset `olistbr/brazilian-ecommerce` (https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)
   - License: CC BY-NC-SA 4.0 (Non-Commercial, Share-Alike)
   - Credit: Olist & Andre Sionek (Kaggle)
2. **Hillstrom MineThatData E-Mail Analytics Challenge**
   - Source: Kevin Hillstrom, MineThatData (http://www.minethatdata.com/Kevin_Hillstrom_MineThatData_E-MailAnalytics_DataMiningChallenge_2008.03.20.csv)
   - License: Public challenge dataset (Kevin Hillstrom / MineThatData)
   - Credit: Kevin Hillstrom (MineThatData)

## File Inventory

| Filename | Dataset | Bytes | SHA-256 | Rows | Columns | Retrieval Date (UTC) | License |
| :--- | :--- | ---: | :--- | ---: | ---: | :--- | :--- |
| `olist_customers_dataset.csv` | Olist | 9,033,957 | `983a422239e1712ded753b3bf9ecf47dc73f144d306029dcfa99e70a226883d2` | 99,441 | 5 | 2026-12-06 18:46:06 UTC | CC BY-NC-SA 4.0 |
| `olist_geolocation_dataset.csv` | Olist | 61,273,883 | `b514f6fc991b9566aeba02aa5d67e2c3630f034b60a0e05aa0d082a3b66d88d6` | 1,000,163 | 5 | 2026-12-06 18:46:06 UTC | CC BY-NC-SA 4.0 |
| `olist_order_items_dataset.csv` | Olist | 15,438,671 | `0bc4d068c4fe38cbb01bd90e8746e3c613fe7b4baef75fab7b0e329701c3e279` | 112,650 | 7 | 2026-12-06 18:46:06 UTC | CC BY-NC-SA 4.0 |
| `olist_order_payments_dataset.csv` | Olist | 5,777,138 | `4f713964f2815dbbaa40b9488268c55aac3627bfce5aa96cf58d1f3616de3cc0` | 103,886 | 5 | 2026-12-06 18:46:06 UTC | CC BY-NC-SA 4.0 |
| `olist_order_reviews_dataset.csv` | Olist | 14,451,670 | `012b61c7593e34f51fa614efdf802b9c7056ce6aae5307ddb93236e7cfc797d7` | 99,224 | 7 | 2026-12-06 18:46:06 UTC | CC BY-NC-SA 4.0 |
| `olist_orders_dataset.csv` | Olist | 17,654,914 | `8df58ef3d2d7e9944010f7beecd9b75367f5588ec6e3c91cec19ae3345ef9ecf` | 99,441 | 8 | 2026-12-06 18:46:06 UTC | CC BY-NC-SA 4.0 |
| `olist_products_dataset.csv` | Olist | 2,379,446 | `3e6569628a17fbc75fd206ee357b59e20364b9afa90f5b6cd5b4d624c58aa9cc` | 32,951 | 9 | 2026-12-06 18:46:06 UTC | CC BY-NC-SA 4.0 |
| `olist_sellers_dataset.csv` | Olist | 174,703 | `1f643d2b950373b85735e7794b20986f528d7a000432e7c6f9bcbb44d0846a0e` | 3,095 | 4 | 2026-12-06 18:46:06 UTC | CC BY-NC-SA 4.0 |
| `product_category_name_translation.csv` | Olist | 2,613 | `a81f0d1f27b27e7293f761bc79e3ce8f348ee39c4b3ed3e49bde38f478586278` | 71 | 2 | 2026-12-06 18:46:06 UTC | CC BY-NC-SA 4.0 |
| `Kevin_Hillstrom_MineThatData_E-MailAnalytics_DataMiningChallenge_2008.03.20.csv` | Hillstrom | 3,964,977 | `0e5893329d8b93cefecc571777672028290ab69865718020c78c7284f291aece` | 64,000 | 12 | 2026-12-06 18:46:06 UTC | Public challenge dataset (Kevin Hillstrom / MineThatData) |

## Column Schemas

- **`olist_customers_dataset.csv`** (99,441 rows): `customer_id`, `customer_unique_id`, `customer_zip_code_prefix`, `customer_city`, `customer_state`
- **`olist_geolocation_dataset.csv`** (1,000,163 rows): `geolocation_zip_code_prefix`, `geolocation_lat`, `geolocation_lng`, `geolocation_city`, `geolocation_state`
- **`olist_order_items_dataset.csv`** (112,650 rows): `order_id`, `order_item_id`, `product_id`, `seller_id`, `shipping_limit_date`, `price`, `freight_value`
- **`olist_order_payments_dataset.csv`** (103,886 rows): `order_id`, `payment_sequential`, `payment_type`, `payment_installments`, `payment_value`
- **`olist_order_reviews_dataset.csv`** (99,224 rows): `review_id`, `order_id`, `review_score`, `review_comment_title`, `review_comment_message`, `review_creation_date`, `review_answer_timestamp`
- **`olist_orders_dataset.csv`** (99,441 rows): `order_id`, `customer_id`, `order_status`, `order_purchase_timestamp`, `order_approved_at`, `order_delivered_carrier_date`, `order_delivered_customer_date`, `order_estimated_delivery_date`
- **`olist_products_dataset.csv`** (32,951 rows): `product_id`, `product_category_name`, `product_name_lenght`, `product_description_lenght`, `product_photos_qty`, `product_weight_g`, `product_length_cm`, `product_height_cm`, `product_width_cm`
- **`olist_sellers_dataset.csv`** (3,095 rows): `seller_id`, `seller_zip_code_prefix`, `seller_city`, `seller_state`
- **`product_category_name_translation.csv`** (71 rows): `product_category_name`, `product_category_name_english`
- **`Kevin_Hillstrom_MineThatData_E-MailAnalytics_DataMiningChallenge_2008.03.20.csv`** (64,000 rows): `recency`, `history_segment`, `history`, `mens`, `womens`, `zip_code`, `newbie`, `channel`, `segment`, `visit`, `conversion`, `spend`
