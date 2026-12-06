"""Phase 1: Load raw CSVs into DuckDB with no transformation and generate profile outputs."""
from __future__ import annotations

from pathlib import Path

import duckdb
import pandas as pd

from src.config import (
    DATA_RAW_DIR,
    DB_PATH,
    HILLSTROM_FILENAME,
    OLIST_TABLES,
    RESULTS_DIR,
)


def load_raw_tables(con: duckdb.DuckDBPyConnection) -> list[str]:
    """Load all 9 Olist CSVs and Hillstrom CSV into raw_* tables in DuckDB."""
    loaded: list[str] = []
    for table_name, filename in OLIST_TABLES.items():
        csv_path = (DATA_RAW_DIR / filename).resolve()
        if not csv_path.exists():
            raise FileNotFoundError(f"Missing raw Olist CSV: {csv_path}")
        sql_path = str(csv_path).replace("'", "''")
        con.execute(
            f"""
            CREATE OR REPLACE TABLE {table_name} AS
            SELECT * FROM read_csv_auto('{sql_path}', header=True);
            """
        )
        loaded.append(table_name)

    hillstrom_path = (DATA_RAW_DIR / HILLSTROM_FILENAME).resolve()
    if not hillstrom_path.exists():
        raise FileNotFoundError(f"Missing raw Hillstrom CSV: {hillstrom_path}")
    h_sql_path = str(hillstrom_path).replace("'", "''")
    con.execute(
        f"""
        CREATE OR REPLACE TABLE raw_hillstrom AS
        SELECT * FROM read_csv_auto('{h_sql_path}', header=True);
        """
    )
    loaded.append("raw_hillstrom")
    return loaded


def profile_tables(con: duckdb.DuckDBPyConnection, tables: list[str]) -> pd.DataFrame:
    """Profile table-level row counts, column counts, key distinctness, and date bounds."""
    date_cols_by_table: dict[str, tuple[str, str]] = {
        "raw_orders": ("order_purchase_timestamp", "order_delivered_customer_date"),
        "raw_order_items": ("shipping_limit_date", "shipping_limit_date"),
        "raw_order_reviews": ("review_creation_date", "review_answer_timestamp"),
    }
    key_cols_by_table: dict[str, list[str]] = {
        "raw_customers": ["customer_id", "customer_unique_id"],
        "raw_geolocation": ["geolocation_zip_code_prefix"],
        "raw_order_items": ["order_id", "product_id", "seller_id"],
        "raw_order_payments": ["order_id"],
        "raw_order_reviews": ["review_id", "order_id"],
        "raw_orders": ["order_id", "customer_id"],
        "raw_products": ["product_id", "product_category_name"],
        "raw_sellers": ["seller_id"],
        "raw_product_category_name_translation": ["product_category_name"],
        "raw_hillstrom": ["segment", "channel"],
    }

    rows: list[dict[str, object]] = []
    for tbl in tables:
        row_count = int(con.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0])
        desc = con.execute(f"DESCRIBE {tbl}").fetchdf()
        col_count = len(desc)

        key_parts: list[str] = []
        for kcol in key_cols_by_table.get(tbl, []):
            dcount = int(
                con.execute(f"SELECT COUNT(DISTINCT {kcol}) FROM {tbl}").fetchone()[0]
            )
            key_parts.append(f"{kcol}:{dcount}")
        key_summary = "; ".join(key_parts)

        min_date = None
        max_date = None
        if tbl in date_cols_by_table:
            c1, c2 = date_cols_by_table[tbl]
            res = con.execute(
                f"SELECT MIN(LEAST({c1}, {c2}))::VARCHAR, MAX(GREATEST({c1}, {c2}))::VARCHAR FROM {tbl}"
            ).fetchone()
            min_date, max_date = res[0], res[1]

        rows.append(
            {
                "table_name": tbl,
                "row_count": row_count,
                "column_count": col_count,
                "key_distinct_counts": key_summary,
                "min_timestamp": min_date,
                "max_timestamp": max_date,
            }
        )
    return pd.DataFrame(rows)


def profile_columns(con: duckdb.DuckDBPyConnection, tables: list[str]) -> pd.DataFrame:
    """Profile null counts and distinct counts for every column in every raw_* table."""
    records: list[dict[str, object]] = []
    for tbl in tables:
        desc = con.execute(f"DESCRIBE {tbl}").fetchdf()
        total_rows = int(con.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0])
        for _, r in desc.iterrows():
            col = str(r["column_name"])
            dtype = str(r["column_type"])
            null_cnt, dist_cnt = con.execute(
                f'SELECT COUNT(*) - COUNT("{col}"), COUNT(DISTINCT "{col}") FROM {tbl}'
            ).fetchone()
            null_cnt = int(null_cnt)
            dist_cnt = int(dist_cnt)
            null_pct = (null_cnt / total_rows * 100.0) if total_rows > 0 else 0.0
            records.append(
                {
                    "table_name": tbl,
                    "column_name": col,
                    "data_type": dtype,
                    "row_count": total_rows,
                    "null_count": null_cnt,
                    "null_pct": round(null_pct, 4),
                    "distinct_count": dist_cnt,
                }
            )
    return pd.DataFrame(records)


def profile_categoricals(con: duckdb.DuckDBPyConnection) -> pd.DataFrame:
    """Profile value counts for key categorical columns with LOW_N flags."""
    targets = [
        ("raw_orders", "order_status"),
        ("raw_order_payments", "payment_type"),
        ("raw_hillstrom", "segment"),
        ("raw_hillstrom", "channel"),
        ("raw_hillstrom", "history_segment"),
        ("raw_hillstrom", "zip_code"),
    ]
    frames: list[pd.DataFrame] = []
    for tbl, col in targets:
        df = con.execute(
            f"""
            SELECT
                '{tbl}' AS table_name,
                '{col}' AS column_name,
                COALESCE(CAST("{col}" AS VARCHAR), '<NULL>') AS value,
                COUNT(*)::BIGINT AS n,
                ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER (), 4) AS pct,
                (COUNT(*) < 100) AS LOW_N
            FROM {tbl}
            GROUP BY 3
            ORDER BY n DESC, value ASC
            """
        ).fetchdf()
        frames.append(df)
    return pd.concat(frames, ignore_index=True)


def profile_anomalies(con: duckdb.DuckDBPyConnection) -> pd.DataFrame:
    """Check raw tables for surprises vs Olist documentation (duplicates, dates, orphan keys)."""
    checks: list[tuple[str, str, str]] = [
        (
            "raw_order_reviews_duplicate_review_id",
            "SELECT COUNT(*) - COUNT(DISTINCT review_id) FROM raw_order_reviews",
            "Extra rows sharing a review_id across multiple orders",
        ),
        (
            "raw_order_reviews_orders_with_multiple_reviews",
            "SELECT COUNT(*) FROM (SELECT order_id FROM raw_order_reviews GROUP BY order_id HAVING COUNT(*) > 1)",
            "Orders having more than 1 review row",
        ),
        (
            "raw_orders_without_reviews",
            "SELECT COUNT(*) FROM raw_orders o LEFT JOIN raw_order_reviews r ON o.order_id = r.order_id WHERE r.order_id IS NULL",
            "Orders with zero rows in raw_order_reviews",
        ),
        (
            "raw_orders_without_items",
            "SELECT COUNT(*) FROM raw_orders o LEFT JOIN raw_order_items i ON o.order_id = i.order_id WHERE i.order_id IS NULL",
            "Orders with zero rows in raw_order_items",
        ),
        (
            "raw_orders_without_payments",
            "SELECT COUNT(*) FROM raw_orders o LEFT JOIN raw_order_payments p ON o.order_id = p.order_id WHERE p.order_id IS NULL",
            "Orders with zero rows in raw_order_payments",
        ),
        (
            "raw_orders_delivered_before_purchase",
            "SELECT COUNT(*) FROM raw_orders WHERE order_delivered_customer_date IS NOT NULL AND order_delivered_customer_date < order_purchase_timestamp",
            "Delivered date earlier than purchase timestamp",
        ),
        (
            "raw_orders_carrier_before_purchase",
            "SELECT COUNT(*) FROM raw_orders WHERE order_delivered_carrier_date IS NOT NULL AND order_delivered_carrier_date < order_purchase_timestamp",
            "Carrier handoff earlier than purchase timestamp",
        ),
        (
            "raw_orders_delivered_status_null_date",
            "SELECT COUNT(*) FROM raw_orders WHERE order_status = 'delivered' AND order_delivered_customer_date IS NULL",
            "Orders with status='delivered' but NULL delivery timestamp",
        ),
        (
            "raw_orders_non_delivered_status_with_date",
            "SELECT COUNT(*) FROM raw_orders WHERE order_status <> 'delivered' AND order_delivered_customer_date IS NOT NULL",
            "Orders with status!='delivered' but non-NULL delivery timestamp",
        ),
        (
            "raw_geolocation_duplicate_zip_prefix",
            "SELECT COUNT(*) - COUNT(DISTINCT geolocation_zip_code_prefix) FROM raw_geolocation",
            "Multiple lat/lng rows per geolocation_zip_code_prefix",
        ),
        (
            "raw_products_missing_category",
            "SELECT COUNT(*) FROM raw_products WHERE product_category_name IS NULL",
            "Products with NULL product_category_name",
        ),
        (
            "raw_products_missing_translation",
            """
            SELECT COUNT(DISTINCT p.product_category_name)
            FROM raw_products p
            LEFT JOIN raw_product_category_name_translation t
              ON p.product_category_name = t.product_category_name
            WHERE p.product_category_name IS NOT NULL
              AND t.product_category_name_english IS NULL
            """,
            "Distinct non-null Portuguese categories absent from translation table",
        ),
        (
            "raw_order_payments_not_defined",
            "SELECT COUNT(*) FROM raw_order_payments WHERE payment_type = 'not_defined'",
            "Payment rows with payment_type = 'not_defined'",
        ),
        (
            "raw_order_payments_zero_installments",
            "SELECT COUNT(*) FROM raw_order_payments WHERE payment_installments = 0",
            "Payment rows with payment_installments = 0",
        ),
    ]

    records: list[dict[str, object]] = []
    for name, sql, desc in checks:
        cnt = int(con.execute(sql).fetchone()[0])
        records.append({"check_name": name, "count": cnt, "description": desc})
    return pd.DataFrame(records)


def run() -> None:
    """Load raw CSVs into DuckDB and save 00_profile_*.csv outputs."""
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)

    con = duckdb.connect(str(DB_PATH))
    try:
        tables = load_raw_tables(con)
        df_tables = profile_tables(con, tables)
        df_cols = profile_columns(con, tables)
        df_cats = profile_categoricals(con)
        df_anom = profile_anomalies(con)
    finally:
        con.close()

    df_tables.to_csv(RESULTS_DIR / "00_profile_tables.csv", index=False)
    df_cols.to_csv(RESULTS_DIR / "00_profile_columns.csv", index=False)
    df_cats.to_csv(RESULTS_DIR / "00_profile_categoricals.csv", index=False)
    df_anom.to_csv(RESULTS_DIR / "00_profile_anomalies.csv", index=False)

    print("Loaded tables:", tables)
    print("\n--- Table Summary ---")
    print(df_tables.to_string(index=False))
    print("\n--- Anomalies / Documentation Surprises ---")
    print(df_anom.to_string(index=False))


if __name__ == "__main__":
    run()
