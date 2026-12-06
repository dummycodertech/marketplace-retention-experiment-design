"""Phase 7: Build 4 clean CSV extracts under tableau/ from verified results/ outputs."""
from __future__ import annotations

import pandas as pd

from src.config import RESULTS_DIR, TABLEAU_DIR


def run() -> None:
    """Write 4 clean Tableau CSV extracts."""
    TABLEAU_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Cohort retention heatmap extract
    q3 = pd.read_csv(RESULTS_DIR / "02_q3_cohort_retention.csv")
    q3_out = q3[
        [
            "cohort_month",
            "horizon_days",
            "cohort_total_n",
            "is_cohort_ge_500",
            "n",
            "repeaters",
            "repeat_rate",
            "repeat_rate_pct",
            "LOW_N",
        ]
    ].copy()
    q3_out.to_csv(TABLEAU_DIR / "01_cohort_retention_extract.csv", index=False)

    # 2. Delay vs review extract (with Wilson 95% CIs for overall + top 10 categories)
    q6 = pd.read_csv(RESULTS_DIR / "02_q6_delay_vs_review.csv")
    wilson = pd.read_csv(RESULTS_DIR / "04_delay_bucket_wilson.csv")[
        ["delay_bucket", "wilson_ci_low", "wilson_ci_high"]
    ]
    q6_sub = q6[q6["scope"].isin(["overall_all_orders", "top10_category_all_orders"])].copy()
    q6_out = q6_sub.merge(wilson, on="delay_bucket", how="left")
    q6_out.loc[q6_out["scope"] != "overall_all_orders", ["wilson_ci_low", "wilson_ci_high"]] = None
    q6_out.to_csv(TABLEAU_DIR / "02_delay_vs_review_extract.csv", index=False)

    # 3. RFM segments extract
    q4 = pd.read_csv(RESULTS_DIR / "02_q4_rfm_segments.csv")
    q4.to_csv(TABLEAU_DIR / "03_rfm_segments_extract.csv", index=False)

    # 4. Hillstrom A/B results extract (arm summary + primary/secondary metrics merged cleanly)
    verify = pd.read_csv(RESULTS_DIR / "06_hillstrom_verify.csv")
    props = pd.read_csv(RESULTS_DIR / "06_hillstrom_primary_secondary.csv")
    spend = pd.read_csv(RESULTS_DIR / "06_hillstrom_spend_bootstrap.csv")
    spend_uncond = spend[spend["metric"] == "spend_per_customer_unconditional"][
        [
            "comparison",
            "diff_mean_spend",
            "boot_ci_95_low",
            "boot_ci_95_high",
            "incr_revenue_per_1000",
            "break_even_cost_per_email",
        ]
    ].copy()
    conv_props = props[props["metric"] == "conversion"][
        [
            "comparison",
            "abs_diff_pp",
            "ci_95_low_pp",
            "ci_95_high_pp",
            "relative_lift_pct",
            "holm_p_value",
            "incr_events_per_1000",
        ]
    ].copy()
    conv_props["segment"] = conv_props["comparison"].str.replace(" vs No E-Mail", "", regex=False)
    spend_uncond["segment"] = spend_uncond["comparison"].str.replace(" vs No E-Mail", "", regex=False)

    ab_out = verify.merge(conv_props.drop(columns=["comparison"]), on="segment", how="left").merge(
        spend_uncond.drop(columns=["comparison"]), on="segment", how="left"
    )
    ab_out.to_csv(TABLEAU_DIR / "04_hillstrom_ab_extract.csv", index=False)

    print("Generated 4 Tableau extracts in", TABLEAU_DIR)


if __name__ == "__main__":
    run()
