"""Phase 5: Power, sample size, and runtime calculations for hypothetical Olist follow-up email test."""
from __future__ import annotations

import math

import pandas as pd
from statsmodels.stats.power import NormalIndPower
from statsmodels.stats.proportion import proportion_effectsize

from src.config import RESULTS_DIR


def compute_two_proportion_sample_size(
    p0: float,
    mde_abs: float,
    alpha: float = 0.05,
    power: float = 0.80,
) -> tuple[int, int]:
    """Compute per-arm and total sample size using statsmodels NormalIndPower."""
    p1 = p0 + mde_abs
    effect_size = abs(proportion_effectsize(p1, p0))
    analysis = NormalIndPower()
    n_per_arm = math.ceil(
        analysis.solve_power(
            effect_size=effect_size,
            alpha=alpha,
            power=power,
            ratio=1.0,
            alternative="two-sided",
        )
    )
    return n_per_arm, 2 * n_per_arm


def run() -> tuple[pd.DataFrame, dict[str, object]]:
    """Compute sample size & runtime table from Q1 baseline and Q13 steady-state traffic."""
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    q1 = pd.read_csv(RESULTS_DIR / "02_q1_repeat_rates.csv")
    q13 = pd.read_csv(RESULTS_DIR / "02_q13_seasonality.csv")

    p0 = float(q1.loc[q1["metric"] == "repeat_90d", "repeat_rate"].iloc[0])

    # Steady-state window: 2018-01 through 2018-08 (8 full months post-2017 ramp-up)
    steady = q13[q13["month"].between("2018-01", "2018-08")].copy()
    total_steady_new_cust = int(steady["new_delivered_customers"].sum())
    total_steady_weeks = float(steady["weeks_in_month"].sum())
    weekly_eligible = total_steady_new_cust / total_steady_weeks

    rows: list[dict[str, object]] = []
    for mde_pp in [0.5, 1.0, 2.0]:
        mde_abs = mde_pp / 100.0
        rel_lift_pct = (mde_abs / p0) * 100.0
        for pwr in [0.80, 0.90]:
            n_arm, n_total = compute_two_proportion_sample_size(
                p0=p0, mde_abs=mde_abs, alpha=0.05, power=pwr
            )
            enroll_weeks = n_total / weekly_eligible
            total_study_weeks = enroll_weeks + (90.0 / 7.0)
            rows.append(
                {
                    "baseline_p0": round(p0, 6),
                    "baseline_p0_pct": round(p0 * 100.0, 4),
                    "mde_abs_pp": mde_pp,
                    "target_p1_pct": round((p0 + mde_abs) * 100.0, 4),
                    "relative_lift_pct": round(rel_lift_pct, 2),
                    "alpha": 0.05,
                    "power": pwr,
                    "n_per_arm": n_arm,
                    "total_n": n_total,
                    "steady_state_weekly_customers": round(weekly_eligible, 2),
                    "enrollment_weeks": round(enroll_weeks, 2),
                    "followup_tail_weeks": round(90.0 / 7.0, 2),
                    "total_calendar_weeks": round(total_study_weeks, 2),
                }
            )

    df_sizing = pd.DataFrame(rows)
    df_sizing.to_csv(RESULTS_DIR / "05_olist_power_sizing.csv", index=False)

    summary = {
        "p0": p0,
        "steady_window": "2018-01 to 2018-08",
        "steady_new_customers": total_steady_new_cust,
        "steady_weeks": round(total_steady_weeks, 4),
        "weekly_eligible": round(weekly_eligible, 2),
    }
    print("--- Olist Steady-State Traffic Summary ---")
    print(summary)
    print("\n--- Power & Runtime Scenarios ---")
    print(df_sizing.to_string(index=False))
    return df_sizing, summary


if __name__ == "__main__":
    run()
