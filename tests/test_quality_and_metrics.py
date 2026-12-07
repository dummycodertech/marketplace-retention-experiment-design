"""Tests for Phase 2 data quality assertions and Phase 3 metric definitions (pandas vs DuckDB)."""
from __future__ import annotations

import duckdb
import pandas as pd
import pytest

from src.build_views_and_quality import run_quality_assertions
from src.config import DATA_RAW_DIR, DB_PATH, RESULTS_DIR


@pytest.mark.requires_data
def test_quality_assertions_match_expected_gate() -> None:
    """Checks 01-06 must PASS; 07_orders_have_items reports 775 raw itemless orders openly."""
    con = duckdb.connect(str(DB_PATH), read_only=True)
    try:
        df_q = run_quality_assertions(con)
    finally:
        con.close()

    by_name = df_q.set_index("check_name")
    for must_pass in [
        "no_duplicate_order_id",
        "no_duplicate_customer_unique_id_first_order",
        "delivered_date_ge_purchase_ts",
        "order_status_within_known_set",
        "review_score_in_1_to_5",
        "item_price_and_freight_nonnegative",
    ]:
        assert by_name.loc[must_pass, "status"] == "PASS"
        assert int(by_name.loc[must_pass, "violation_count"]) == 0

    assert by_name.loc["every_order_has_at_least_one_item", "status"] == "FAIL"
    assert int(by_name.loc["every_order_has_at_least_one_item", "violation_count"]) == 775


@pytest.mark.requires_data
def test_repeat_90d_matches_independent_pandas_recomputation() -> None:
    """Independently compute repeat_90d from raw CSVs in pandas and verify exact match with Q1."""
    orders = pd.read_csv(
        DATA_RAW_DIR / "olist_orders_dataset.csv",
        parse_dates=["order_purchase_timestamp", "order_delivered_customer_date"],
    )
    customers = pd.read_csv(DATA_RAW_DIR / "olist_customers_dataset.csv")
    df = orders.merge(customers[["customer_id", "customer_unique_id"]], on="customer_id", how="inner")

    max_purchase_ts = df["order_purchase_timestamp"].max()
    delivered = df[
        (df["order_status"] == "delivered") & (df["order_delivered_customer_date"].notna())
    ].sort_values(["order_purchase_timestamp", "order_id"])

    first_orders = delivered.drop_duplicates(subset=["customer_unique_id"], keep="first").copy()
    first_orders = first_orders.rename(
        columns={
            "order_id": "first_order_id",
            "order_delivered_customer_date": "first_delivery_date",
        }
    )

    eligible = first_orders[
        first_orders["first_delivery_date"] + pd.Timedelta(days=90) <= max_purchase_ts
    ].copy()

    qualifying = df[~df["order_status"].isin(["canceled", "unavailable"])][
        ["customer_unique_id", "order_id", "order_purchase_timestamp"]
    ]
    joined = eligible[["customer_unique_id", "first_order_id", "first_delivery_date"]].merge(
        qualifying, on="customer_unique_id", how="left"
    )
    is_rep90 = (
        (joined["order_id"] != joined["first_order_id"])
        & (joined["order_purchase_timestamp"] > joined["first_delivery_date"])
        & (joined["order_purchase_timestamp"] <= joined["first_delivery_date"] + pd.Timedelta(days=90))
    )
    rep_custs = joined.loc[is_rep90, "customer_unique_id"].nunique()
    elig_n = len(eligible)

    q1 = pd.read_csv(RESULTS_DIR / "02_q1_repeat_rates.csv")
    row90 = q1.loc[q1["metric"] == "repeat_90d"].iloc[0]
    assert elig_n == int(row90["n"])
    assert rep_custs == int(row90["repeaters"])


def test_low_n_columns_present_in_grouped_outputs() -> None:
    """Every grouped Phase 3 CSV output must contain LOW_N."""
    grouped_files = [
        "02_q1_repeat_rates.csv",
        "02_q2_days_to_second_order.csv",
        "02_q3_cohort_retention.csv",
        "02_q4_rfm_segments.csv",
        "02_q5_late_delivery.csv",
        "02_q6_delay_vs_review.csv",
        "02_q7_review_vs_repeat.csv",
        "02_q8_category_repeat.csv",
        "02_q9_state_repeat_and_late.csv",
        "02_q10_payment_vs_repeat.csv",
        "02_q11_freight_ratio_vs_repeat_review.csv",
        "02_q12_repeat_revenue_share.csv",
        "02_q13_seasonality.csv",
    ]
    for fname in grouped_files:
        df = pd.read_csv(RESULTS_DIR / fname)
        assert "LOW_N" in df.columns, f"Missing LOW_N in {fname}"
