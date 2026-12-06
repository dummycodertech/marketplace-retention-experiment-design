"""Phase 3: Execute numbered SQL analysis queries (Q1-Q13) and generate headline candidates."""
from __future__ import annotations

import duckdb
import pandas as pd

from src.config import DB_PATH, RESULTS_DIR, SQL_DIR


QUERY_OUTPUTS: list[tuple[str, str]] = [
    ("01_q1_repeat_rates.sql", "02_q1_repeat_rates.csv"),
    ("02_q2_days_to_second_order.sql", "02_q2_days_to_second_order.csv"),
    ("03_q3_cohort_retention.sql", "02_q3_cohort_retention.csv"),
    ("04_q4_rfm_segments.sql", "02_q4_rfm_segments.csv"),
    ("05_q5_late_delivery.sql", "02_q5_late_delivery.csv"),
    ("06_q6_delay_vs_review.sql", "02_q6_delay_vs_review.csv"),
    ("07_q7_review_vs_repeat.sql", "02_q7_review_vs_repeat.csv"),
    ("08_q8_category_repeat.sql", "02_q8_category_repeat.csv"),
    ("09_q9_state_repeat_and_late.sql", "02_q9_state_repeat_and_late.csv"),
    ("10_q10_payment_vs_repeat.sql", "02_q10_payment_vs_repeat.csv"),
    ("11_q11_freight_ratio_vs_repeat_review.sql", "02_q11_freight_ratio_vs_repeat_review.csv"),
    ("12_q12_repeat_revenue_share.sql", "02_q12_repeat_revenue_share.csv"),
    ("13_q13_seasonality.sql", "02_q13_seasonality.csv"),
]


def build_headline_candidates(results_dir) -> pd.DataFrame:
    """Programmatically extract 8 decision-relevant headline candidates from saved Phase 3 CSVs."""
    q1 = pd.read_csv(results_dir / "02_q1_repeat_rates.csv")
    q2 = pd.read_csv(results_dir / "02_q2_days_to_second_order.csv")
    q5 = pd.read_csv(results_dir / "02_q5_late_delivery.csv")
    q6 = pd.read_csv(results_dir / "02_q6_delay_vs_review.csv")
    q7 = pd.read_csv(results_dir / "02_q7_review_vs_repeat.csv")
    q8 = pd.read_csv(results_dir / "02_q8_category_repeat.csv")
    q12 = pd.read_csv(results_dir / "02_q12_repeat_revenue_share.csv")

    r90 = q1.loc[q1["metric"] == "repeat_90d"].iloc[0]
    r180 = q1.loc[q1["metric"] == "repeat_180d"].iloc[0]
    med_all = q2.loc[q2["scope"] == "all_post_delivery_repeaters"].iloc[0]
    late_ov = q5.loc[(q5["breakdown_type"] == "overall") & (q5["group_value"] == "ALL")].iloc[0]
    q6_early = q6.loc[(q6["scope"] == "overall_all_orders") & (q6["delay_bucket"] == "early")].iloc[0]
    q6_late8 = q6.loc[(q6["scope"] == "overall_all_orders") & (q6["delay_bucket"] == "8+ days late")].iloc[0]
    q7_low = q7.loc[(q7["grouping_type"] == "score_band") & (q7["review_group"] == "1-2 stars")].iloc[0]
    q7_high = q7.loc[(q7["grouping_type"] == "score_band") & (q7["review_group"] == "4-5 stars")].iloc[0]
    q8_top = q8.sort_values("repeat_90d_rate", ascending=False).iloc[0]
    q12_rep = q12.loc[q12["customer_group"] == "2+ delivered orders"].iloc[0]

    rows = [
        {
            "candidate_id": "H1",
            "metric_name": "Primary 90-day post-delivery repeat rate (repeat_90d)",
            "value": f"{r90['repeat_rate_pct']:.4f}% ({int(r90['repeaters']):,}/{int(r90['n']):,})",
            "numeric_value": float(r90["repeat_rate_pct"]),
            "unit": "percent",
            "source_query": "sql/01_q1_repeat_rates.sql",
            "source_file": "results/02_q1_repeat_rates.csv",
        },
        {
            "candidate_id": "H2",
            "metric_name": "180-day post-delivery repeat rate (sensitivity)",
            "value": f"{r180['repeat_rate_pct']:.4f}% ({int(r180['repeaters']):,}/{int(r180['n']):,})",
            "numeric_value": float(r180["repeat_rate_pct"]),
            "unit": "percent",
            "source_query": "sql/01_q1_repeat_rates.sql",
            "source_file": "results/02_q1_repeat_rates.csv",
        },
        {
            "candidate_id": "H3",
            "metric_name": "Median days from first delivery to second qualifying order (all repeaters)",
            "value": f"{med_all['median_days']:.2f} days (IQR {med_all['p25_days']:.2f}-{med_all['p75_days']:.2f}, n={int(med_all['n']):,})",
            "numeric_value": float(med_all["median_days"]),
            "unit": "days",
            "source_query": "sql/02_q2_days_to_second_order.sql",
            "source_file": "results/02_q2_days_to_second_order.csv",
        },
        {
            "candidate_id": "H4",
            "metric_name": "Overall delivered-order late rate (delay_days > 0)",
            "value": f"{late_ov['late_rate_pct']:.4f}% ({int(late_ov['late_count']):,}/{int(late_ov['n']):,}; >7d: {late_ov['late_gt7_rate_pct']:.4f}%)",
            "numeric_value": float(late_ov["late_rate_pct"]),
            "unit": "percent",
            "source_query": "sql/05_q5_late_delivery.sql",
            "source_file": "results/02_q5_late_delivery.csv",
        },
        {
            "candidate_id": "H5",
            "metric_name": "1-2 star review share: early vs 8+ days late deliveries",
            "value": f"{q6_early['share_1_2_star_pct']:.2f}% (early, n={int(q6_early['n']):,}) vs {q6_late8['share_1_2_star_pct']:.2f}% (8+ days late, n={int(q6_late8['n']):,})",
            "numeric_value": float(q6_late8["share_1_2_star_pct"] - q6_early["share_1_2_star_pct"]),
            "unit": "percentage_points_diff",
            "source_query": "sql/06_q6_delay_vs_review.sql",
            "source_file": "results/02_q6_delay_vs_review.csv",
        },
        {
            "candidate_id": "H6",
            "metric_name": "repeat_90d rate by first-order review band (1-2 vs 4-5 stars)",
            "value": f"{q7_low['repeat_90d_rate_pct']:.4f}% (1-2 stars, n={int(q7_low['n']):,}) vs {q7_high['repeat_90d_rate_pct']:.4f}% (4-5 stars, n={int(q7_high['n']):,})",
            "numeric_value": float(q7_high["repeat_90d_rate_pct"] - q7_low["repeat_90d_rate_pct"]),
            "unit": "percentage_points_diff",
            "source_query": "sql/07_q7_review_vs_repeat.sql",
            "source_file": "results/02_q7_review_vs_repeat.csv",
        },
        {
            "candidate_id": "H7",
            "metric_name": "Highest repeat_90d category (among categories with n >= 300)",
            "value": f"{q8_top['order_category']}: {q8_top['repeat_90d_rate_pct']:.4f}% ({int(q8_top['repeaters']):,}/{int(q8_top['n']):,})",
            "numeric_value": float(q8_top["repeat_90d_rate_pct"]),
            "unit": "percent",
            "source_query": "sql/08_q8_category_repeat.sql",
            "source_file": "results/02_q8_category_repeat.csv",
        },
        {
            "candidate_id": "H8",
            "metric_name": "Share of total delivered merchandise value from 2+ order customers",
            "value": f"{q12_rep['share_of_order_value_pct']:.2f}% from {q12_rep['pct_of_customers']:.2f}% of customers (n={int(q12_rep['n']):,})",
            "numeric_value": float(q12_rep["share_of_order_value_pct"]),
            "unit": "percent",
            "source_query": "sql/12_q12_repeat_revenue_share.sql",
            "source_file": "results/02_q12_repeat_revenue_share.csv",
        },
    ]
    return pd.DataFrame(rows)


def run() -> None:
    """Execute all Q1-Q13 SQL queries on read-only DuckDB and export CSVs."""
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect(str(DB_PATH), read_only=True)
    try:
        for sql_name, out_name in QUERY_OUTPUTS:
            sql_path = SQL_DIR / sql_name
            query = sql_path.read_text(encoding="utf-8")
            df = con.execute(query).fetchdf()
            out_path = RESULTS_DIR / out_name
            df.to_csv(out_path, index=False)
            print(f"{sql_name} -> {out_name} ({len(df)} rows)")
    finally:
        con.close()

    headlines = build_headline_candidates(RESULTS_DIR)
    headlines.to_csv(RESULTS_DIR / "03_headline_candidates.csv", index=False)
    print("\n--- Headline Candidates ---")
    print(headlines[["candidate_id", "metric_name", "value"]].to_string(index=False))


if __name__ == "__main__":
    run()
