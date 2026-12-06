"""Build DuckDB schema description from information_schema for NL-to-SQL prompts."""
from __future__ import annotations

from pathlib import Path

import duckdb
import yaml

from src.config import DB_PATH

ANALYSIS_VIEWS: tuple[str, ...] = (
    "v_orders_enriched",
    "v_customer_first_orders",
    "v_order_items_agg",
    "v_order_payments_agg",
    "v_order_reviews_agg",
)

JOIN_KEYS_NOTE = (
    "Join keys & grain:\n"
    "- v_orders_enriched: 1 row per order_id (joins on order_id; customer_unique_id identifies unique buyers).\n"
    "- v_customer_first_orders: 1 row per customer_unique_id (first delivered order + repeat flags; joins to v_orders_enriched on first_order_id = order_id or customer_unique_id).\n"
    "- v_order_items_agg, v_order_payments_agg, v_order_reviews_agg: 1 row per order_id.\n"
)


def build_schema_context(db_path: Path = DB_PATH) -> str:
    """Query DuckDB information_schema.columns for canonical analysis views."""
    con = duckdb.connect(str(db_path), read_only=True)
    try:
        placeholders = ", ".join(f"'{v}'" for v in ANALYSIS_VIEWS)
        df = con.execute(
            f"""
            SELECT table_name, column_name, data_type
            FROM information_schema.columns
            WHERE table_name IN ({placeholders})
            ORDER BY table_name, ordinal_position
            """
        ).fetchdf()
    finally:
        con.close()

    lines = ["DuckDB Analytical Views Schema:"]
    for view_name in ANALYSIS_VIEWS:
        sub = df[df["table_name"] == view_name]
        if sub.empty:
            continue
        lines.append(f"\nVIEW {view_name}:")
        for _, row in sub.iterrows():
            lines.append(f"  - {row['column_name']} ({row['data_type']})")

    lines.append("\n" + JOIN_KEYS_NOTE)
    return "\n".join(lines)


def load_metrics_yaml(metrics_path: Path | None = None) -> str:
    """Load ai/metrics.yml as formatted governed metric context."""
    if metrics_path is None:
        metrics_path = Path(__file__).resolve().parent / "metrics.yml"
    data = yaml.safe_load(metrics_path.read_text(encoding="utf-8"))
    lines = ["Governed Metric Definitions (USE THESE EXACT DEFINITIONS):"]
    for name, spec in data.get("metrics", {}).items():
        lines.append(f"- {name}: {spec.get('description', '')}")
        if "canonical_sql" in spec:
            lines.append(f"    SQL: {spec['canonical_sql']}")
        if "view_column" in spec:
            lines.append(f"    Column: {spec['view_column']}")
        if "canonical_table" in spec:
            lines.append(f"    Table: {spec['canonical_table']}")
    return "\n".join(lines)
