"""Phase 2: Build canonical DuckDB analytical views, run quality assertions, and measure decision impacts."""
from __future__ import annotations

import duckdb
import pandas as pd

from src.config import DB_PATH, RESULTS_DIR, SQL_DIR


def build_views(con: duckdb.DuckDBPyConnection) -> None:
    """Execute sql/00_build_views.sql to create canonical analytical views."""
    sql_path = SQL_DIR / "00_build_views.sql"
    sql_text = sql_path.read_text(encoding="utf-8")
    con.execute(sql_text)


def run_quality_assertions(con: duckdb.DuckDBPyConnection) -> pd.DataFrame:
    """Execute all SQL files in sql/00_quality/ and return combined assertion DataFrame."""
    quality_dir = SQL_DIR / "00_quality"
    sql_files = sorted(quality_dir.glob("*.sql"))
    if not sql_files:
        raise FileNotFoundError(f"No SQL quality files found in {quality_dir}")

    frames: list[pd.DataFrame] = []
    for path in sql_files:
        query = path.read_text(encoding="utf-8")
        df = con.execute(query).fetchdf()
        df.insert(0, "sql_file", path.name)
        frames.append(df)
    return pd.concat(frames, ignore_index=True)


def measure_data_decision_impacts(con: duckdb.DuckDBPyConnection) -> pd.DataFrame:
    """Measure exact row counts affected by each Phase 2 data rule."""
    queries: list[tuple[str, str, str]] = [
        ("total_raw_orders", "SELECT COUNT(*) FROM raw_orders", "All rows in raw_orders"),
        ("delivered_orders", "SELECT COUNT(*) FROM v_orders_enriched WHERE is_delivered", "order_status='delivered' AND delivery date not null"),
        ("non_delivered_orders", "SELECT COUNT(*) FROM v_orders_enriched WHERE NOT is_delivered", "Orders excluded from delivered-order analyses"),
        ("delivered_status_but_null_delivery_date", "SELECT COUNT(*) FROM raw_orders WHERE order_status='delivered' AND order_delivered_customer_date IS NULL", "Excluded from delivered orders due to missing delivery timestamp"),
        ("orders_without_items", "SELECT COUNT(*) FROM v_orders_enriched WHERE item_count IS NULL", "Orders with 0 rows in raw_order_items"),
        ("delivered_orders_without_items", "SELECT COUNT(*) FROM v_orders_enriched WHERE is_delivered AND item_count IS NULL", "Delivered orders with 0 rows in raw_order_items"),
        ("orders_without_payments", "SELECT COUNT(*) FROM v_orders_enriched WHERE payment_row_count IS NULL", "Orders with 0 rows in raw_order_payments"),
        ("orders_without_reviews", "SELECT COUNT(*) FROM v_orders_enriched WHERE review_count IS NULL", "Orders with 0 rows in raw_order_reviews"),
        ("delivered_orders_without_reviews", "SELECT COUNT(*) FROM v_orders_enriched WHERE is_delivered AND review_count IS NULL", "Delivered orders with 0 rows in raw_order_reviews"),
        ("orders_with_multiple_reviews", "SELECT COUNT(*) FROM v_orders_enriched WHERE has_multiple_reviews", "Orders with >1 review row (resolved by latest review_answer_timestamp)"),
        ("orders_multi_category", "SELECT COUNT(*) FROM v_orders_enriched WHERE is_multi_category", "Orders spanning >1 distinct product category"),
        ("delivered_orders_multi_category", "SELECT COUNT(*) FROM v_orders_enriched WHERE is_delivered AND is_multi_category", "Delivered orders spanning >1 distinct product category"),
        ("delivered_orders_same_calendar_day_but_delay_gt_0", "SELECT COUNT(*) FROM v_orders_enriched WHERE is_delivered AND delay_calendar_days = 0 AND delay_days > 0", "Delivered on estimated calendar date after 00:00:00 (is_late=TRUE, delay_bucket='on time')"),
        ("total_unique_customers_raw", "SELECT COUNT(DISTINCT customer_unique_id) FROM raw_customers", "All distinct customer_unique_id in raw_customers"),
        ("customers_with_delivered_first_order", "SELECT COUNT(*) FROM v_customer_first_orders", "Distinct customer_unique_id with >=1 delivered order"),
        ("customers_excluded_no_delivered_order", "SELECT (SELECT COUNT(DISTINCT customer_unique_id) FROM raw_customers) - (SELECT COUNT(*) FROM v_customer_first_orders)", "Customers whose orders were never delivered"),
        ("customers_eligible_90d", "SELECT COUNT(*) FROM v_customer_first_orders WHERE eligible_90d", "First delivery + 90d <= max_purchase_ts"),
        ("customers_excluded_right_censoring_90d", "SELECT COUNT(*) FROM v_customer_first_orders WHERE NOT eligible_90d", "Excluded from repeat_90d due to <90d follow-up before max_purchase_ts"),
        ("customers_eligible_30d", "SELECT COUNT(*) FROM v_customer_first_orders WHERE eligible_30d", "First delivery + 30d <= max_purchase_ts"),
        ("customers_eligible_60d", "SELECT COUNT(*) FROM v_customer_first_orders WHERE eligible_60d", "First delivery + 60d <= max_purchase_ts"),
        ("customers_eligible_180d", "SELECT COUNT(*) FROM v_customer_first_orders WHERE eligible_180d", "First delivery + 180d <= max_purchase_ts"),
        ("customers_eligible_90d_purchase_anchored", "SELECT COUNT(*) FROM v_customer_first_orders WHERE eligible_90d_purchase", "First purchase + 90d <= max_purchase_ts"),
        ("orders_without_items_by_canceled_unavailable", "SELECT COUNT(*) FROM raw_orders o LEFT JOIN v_order_items_agg i ON o.order_id = i.order_id WHERE i.order_id IS NULL AND o.order_status IN ('canceled', 'unavailable', 'created')", "Itemless orders in canceled/unavailable/created status"),
    ]
    rows: list[dict[str, object]] = []
    for metric, sql, note in queries:
        val = int(con.execute(sql).fetchone()[0])
        rows.append({"rule_metric": metric, "row_count": val, "notes": note})
    return pd.DataFrame(rows)


def run() -> None:
    """Build views, run quality checks, and save impact counts."""
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect(str(DB_PATH))
    try:
        build_views(con)
        df_quality = run_quality_assertions(con)
        df_impact = measure_data_decision_impacts(con)
    finally:
        con.close()

    df_quality.to_csv(RESULTS_DIR / "01_quality_assertions.csv", index=False)
    df_impact.to_csv(RESULTS_DIR / "01_data_decisions_impact.csv", index=False)

    print("--- Quality Assertions ---")
    print(df_quality.to_string(index=False))
    print("\n--- Data Decision Impacts ---")
    print(df_impact.to_string(index=False))


if __name__ == "__main__":
    run()
