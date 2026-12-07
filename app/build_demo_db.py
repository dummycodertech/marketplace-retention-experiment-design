"""Step 2: Build zero-PII, aggregated-only app/data/demo.duckdb from data/olist.duckdb."""
from __future__ import annotations

import pathlib

import duckdb

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC_DB = ROOT / "data" / "olist.duckdb"
DEMO_DB = ROOT / "app" / "data" / "demo.duckdb"

FORBIDDEN_COLUMNS = {
    "customer_id",
    "customer_unique_id",
    "order_id",
    "review_comment_title",
    "review_comment_message",
    "customer_zip_code_prefix",
    "customer_city",
}


def build_demo_db(src_db: pathlib.Path = SRC_DB, demo_db: pathlib.Path = DEMO_DB) -> int:
    """Create app/data/demo.duckdb with 5 strictly aggregated tables and return byte size."""
    if not src_db.exists():
        raise FileNotFoundError(f"Source database not found: {src_db}")

    demo_db.parent.mkdir(parents=True, exist_ok=True)
    if demo_db.exists():
        demo_db.unlink()

    src_sql_path = str(src_db.resolve()).replace("'", "''")
    con = duckdb.connect(str(demo_db))
    try:
        con.execute(f"ATTACH '{src_sql_path}' AS src_db (READ_ONLY);")

        # 1. Per-month aggregation
        con.execute(
            """
            CREATE TABLE agg_monthly AS
            WITH ord AS (
                SELECT
                    purchase_month,
                    COUNT(*)::BIGINT AS delivered_orders,
                    SUM(CASE WHEN is_late THEN 1 ELSE 0 END)::BIGINT AS late_orders,
                    ROUND(AVG(CASE WHEN is_late THEN 1.0 ELSE 0.0 END), 6) AS late_rate,
                    ROUND(SUM(order_value), 2) AS total_order_value,
                    ROUND(AVG(order_value), 2) AS avg_order_value,
                    ROUND(AVG(review_score), 4) AS mean_review_score
                FROM src_db.v_orders_enriched
                WHERE is_delivered = TRUE
                GROUP BY purchase_month
            ),
            cust AS (
                SELECT
                    first_purchase_month AS purchase_month,
                    COUNT(*)::BIGINT AS new_delivered_customers,
                    COUNT(*) FILTER (WHERE eligible_90d)::BIGINT AS eligible_90d_customers,
                    COALESCE(SUM(repeat_90d) FILTER (WHERE eligible_90d), 0)::BIGINT AS repeat_90d_customers,
                    ROUND(AVG(repeat_90d) FILTER (WHERE eligible_90d), 6) AS repeat_90d_rate
                FROM src_db.v_customer_first_orders
                GROUP BY first_purchase_month
            )
            SELECT
                o.purchase_month,
                o.delivered_orders,
                COALESCE(c.new_delivered_customers, 0)::BIGINT AS new_delivered_customers,
                COALESCE(c.eligible_90d_customers, 0)::BIGINT AS eligible_90d_customers,
                COALESCE(c.repeat_90d_customers, 0)::BIGINT AS repeat_90d_customers,
                c.repeat_90d_rate,
                o.late_orders,
                o.late_rate,
                o.total_order_value,
                o.avg_order_value,
                o.mean_review_score,
                (o.delivered_orders < 100) AS LOW_N
            FROM ord o
            LEFT JOIN cust c ON o.purchase_month = c.purchase_month
            ORDER BY o.purchase_month;
            """
        )

        # 2. Per-category aggregation
        con.execute(
            """
            CREATE TABLE agg_category AS
            WITH ord AS (
                SELECT
                    COALESCE(order_category, 'unknown') AS order_category,
                    COUNT(*)::BIGINT AS delivered_orders,
                    SUM(CASE WHEN is_late THEN 1 ELSE 0 END)::BIGINT AS late_orders,
                    ROUND(AVG(CASE WHEN is_late THEN 1.0 ELSE 0.0 END), 6) AS late_rate,
                    ROUND(SUM(order_value), 2) AS total_order_value,
                    ROUND(AVG(order_value), 2) AS avg_order_value,
                    ROUND(AVG(review_score), 4) AS mean_review_score,
                    ROUND(AVG(CASE WHEN review_score <= 2 THEN 1.0 ELSE 0.0 END) FILTER (WHERE review_score IS NOT NULL), 6) AS share_1_2_star
                FROM src_db.v_orders_enriched
                WHERE is_delivered = TRUE
                GROUP BY COALESCE(order_category, 'unknown')
            ),
            cust AS (
                SELECT
                    COALESCE(order_category, 'unknown') AS order_category,
                    COUNT(*) FILTER (WHERE eligible_90d)::BIGINT AS eligible_90d_customers,
                    COALESCE(SUM(repeat_90d) FILTER (WHERE eligible_90d), 0)::BIGINT AS repeat_90d_customers,
                    ROUND(AVG(repeat_90d) FILTER (WHERE eligible_90d), 6) AS repeat_90d_rate
                FROM src_db.v_customer_first_orders
                GROUP BY COALESCE(order_category, 'unknown')
            )
            SELECT
                o.order_category,
                o.delivered_orders,
                COALESCE(c.eligible_90d_customers, 0)::BIGINT AS eligible_90d_customers,
                COALESCE(c.repeat_90d_customers, 0)::BIGINT AS repeat_90d_customers,
                c.repeat_90d_rate,
                o.late_orders,
                o.late_rate,
                o.total_order_value,
                o.avg_order_value,
                o.mean_review_score,
                o.share_1_2_star,
                (COALESCE(c.eligible_90d_customers, 0) < 100) AS LOW_N
            FROM ord o
            LEFT JOIN cust c ON o.order_category = c.order_category
            ORDER BY o.delivered_orders DESC;
            """
        )

        # 3. Per-state aggregation
        con.execute(
            """
            CREATE TABLE agg_state AS
            WITH ord AS (
                SELECT
                    customer_state,
                    COUNT(*)::BIGINT AS delivered_orders,
                    SUM(CASE WHEN is_late THEN 1 ELSE 0 END)::BIGINT AS late_orders,
                    ROUND(AVG(CASE WHEN is_late THEN 1.0 ELSE 0.0 END), 6) AS late_rate,
                    ROUND(SUM(order_value), 2) AS total_order_value,
                    ROUND(AVG(order_value), 2) AS avg_order_value,
                    ROUND(AVG(review_score), 4) AS mean_review_score
                FROM src_db.v_orders_enriched
                WHERE is_delivered = TRUE
                GROUP BY customer_state
            ),
            cust AS (
                SELECT
                    customer_state,
                    COUNT(*) FILTER (WHERE eligible_90d)::BIGINT AS eligible_90d_customers,
                    COALESCE(SUM(repeat_90d) FILTER (WHERE eligible_90d), 0)::BIGINT AS repeat_90d_customers,
                    ROUND(AVG(repeat_90d) FILTER (WHERE eligible_90d), 6) AS repeat_90d_rate
                FROM src_db.v_customer_first_orders
                GROUP BY customer_state
            )
            SELECT
                o.customer_state,
                o.delivered_orders,
                COALESCE(c.eligible_90d_customers, 0)::BIGINT AS eligible_90d_customers,
                COALESCE(c.repeat_90d_customers, 0)::BIGINT AS repeat_90d_customers,
                c.repeat_90d_rate,
                o.late_orders,
                o.late_rate,
                o.total_order_value,
                o.avg_order_value,
                o.mean_review_score,
                (COALESCE(c.eligible_90d_customers, 0) < 100) AS LOW_N
            FROM ord o
            LEFT JOIN cust c ON o.customer_state = c.customer_state
            ORDER BY o.delivered_orders DESC;
            """
        )

        # 4. Per-payment-type aggregation
        con.execute(
            """
            CREATE TABLE agg_payment_type AS
            WITH ord AS (
                SELECT
                    COALESCE(primary_payment_type, '<NULL>') AS primary_payment_type,
                    COUNT(*)::BIGINT AS delivered_orders,
                    ROUND(AVG(max_installments), 2) AS avg_installments,
                    ROUND(SUM(order_value), 2) AS total_order_value,
                    ROUND(AVG(order_value), 2) AS avg_order_value,
                    ROUND(AVG(review_score), 4) AS mean_review_score
                FROM src_db.v_orders_enriched
                WHERE is_delivered = TRUE
                GROUP BY COALESCE(primary_payment_type, '<NULL>')
            ),
            cust AS (
                SELECT
                    COALESCE(primary_payment_type, '<NULL>') AS primary_payment_type,
                    COUNT(*) FILTER (WHERE eligible_90d)::BIGINT AS eligible_90d_customers,
                    COALESCE(SUM(repeat_90d) FILTER (WHERE eligible_90d), 0)::BIGINT AS repeat_90d_customers,
                    ROUND(AVG(repeat_90d) FILTER (WHERE eligible_90d), 6) AS repeat_90d_rate
                FROM src_db.v_customer_first_orders
                GROUP BY COALESCE(primary_payment_type, '<NULL>')
            )
            SELECT
                o.primary_payment_type,
                o.delivered_orders,
                COALESCE(c.eligible_90d_customers, 0)::BIGINT AS eligible_90d_customers,
                COALESCE(c.repeat_90d_customers, 0)::BIGINT AS repeat_90d_customers,
                c.repeat_90d_rate,
                o.avg_installments,
                o.total_order_value,
                o.avg_order_value,
                o.mean_review_score,
                (COALESCE(c.eligible_90d_customers, 0) < 100) AS LOW_N
            FROM ord o
            LEFT JOIN cust c ON o.primary_payment_type = c.primary_payment_type
            ORDER BY o.delivered_orders DESC;
            """
        )

        # 5. Per-delay-bucket aggregation
        con.execute(
            """
            CREATE TABLE agg_delay_bucket AS
            WITH ord AS (
                SELECT
                    delay_bucket,
                    CASE delay_bucket
                        WHEN 'early' THEN 1
                        WHEN 'on time' THEN 2
                        WHEN '1-3 days late' THEN 3
                        WHEN '4-7 days late' THEN 4
                        ELSE 5
                    END::INTEGER AS bucket_sort_order,
                    COUNT(*)::BIGINT AS delivered_orders,
                    ROUND(AVG(delay_days), 4) AS mean_delay_days,
                    COUNT(review_score)::BIGINT AS reviewed_orders,
                    COALESCE(SUM(CASE WHEN review_score <= 2 THEN 1 ELSE 0 END), 0)::BIGINT AS low_star_orders,
                    ROUND(AVG(review_score), 4) AS mean_review_score,
                    ROUND(AVG(CASE WHEN review_score <= 2 THEN 1.0 ELSE 0.0 END) FILTER (WHERE review_score IS NOT NULL), 6) AS share_1_2_star
                FROM src_db.v_orders_enriched
                WHERE is_delivered = TRUE
                GROUP BY delay_bucket
            ),
            cust AS (
                SELECT
                    delay_bucket,
                    COUNT(*) FILTER (WHERE eligible_90d)::BIGINT AS eligible_90d_customers,
                    COALESCE(SUM(repeat_90d) FILTER (WHERE eligible_90d), 0)::BIGINT AS repeat_90d_customers,
                    ROUND(AVG(repeat_90d) FILTER (WHERE eligible_90d), 6) AS repeat_90d_rate
                FROM src_db.v_customer_first_orders
                GROUP BY delay_bucket
            )
            SELECT
                o.delay_bucket,
                o.bucket_sort_order,
                o.delivered_orders,
                o.mean_delay_days,
                o.reviewed_orders,
                o.low_star_orders,
                o.mean_review_score,
                o.share_1_2_star,
                COALESCE(c.eligible_90d_customers, 0)::BIGINT AS eligible_90d_customers,
                COALESCE(c.repeat_90d_customers, 0)::BIGINT AS repeat_90d_customers,
                c.repeat_90d_rate,
                (COALESCE(c.eligible_90d_customers, 0) < 100) AS LOW_N
            FROM ord o
            LEFT JOIN cust c ON o.delay_bucket = c.delay_bucket
            ORDER BY o.bucket_sort_order;
            """
        )

        con.execute("DETACH src_db;")

        cols = {
            r[0].lower()
            for r in con.execute(
                "SELECT column_name FROM information_schema.columns WHERE table_schema = 'main'"
            ).fetchall()
        }
        leaked = FORBIDDEN_COLUMNS.intersection(cols)
        if leaked:
            raise RuntimeError(f"Forbidden PII/order-level columns present: {sorted(leaked)}")

        for tbl in ("agg_monthly", "agg_category", "agg_state", "agg_payment_type", "agg_delay_bucket"):
            row = con.execute(
                f"SELECT COUNT(*), SUM(delivered_orders), SUM(eligible_90d_customers), SUM(repeat_90d_customers) FROM {tbl}"
            ).fetchone()
            print(f"  {tbl}: {row[0]} rows (orders={row[1]}, elig={row[2]}, rep={row[3]})")
    finally:
        con.close()

    size_bytes = demo_db.stat().st_size
    mb = size_bytes / (1024 * 1024)
    print(f"Created {demo_db}: {size_bytes:,} bytes ({mb:.3f} MB)")
    if size_bytes > 100 * 1024 * 1024:
        raise RuntimeError(f"demo.duckdb exceeds 100 MB limit ({mb:.3f} MB)")
    return size_bytes


if __name__ == "__main__":
    build_demo_db()
