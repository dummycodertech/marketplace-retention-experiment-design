"""Phase 6: End-to-end A/B test analysis on Hillstrom dataset + A/A & peeking simulations."""
from __future__ import annotations

import duckdb
import numpy as np
import pandas as pd
from scipy import stats
from statsmodels.stats.multitest import multipletests
from statsmodels.stats.proportion import (
    confint_proportions_2indep,
    proportion_confint,
    proportions_ztest,
)

from src.config import DB_PATH, RESULTS_DIR, SEED


def load_hillstrom() -> pd.DataFrame:
    """Load raw_hillstrom from DuckDB."""
    con = duckdb.connect(str(DB_PATH), read_only=True)
    try:
        return con.execute("SELECT * FROM raw_hillstrom").fetchdf()
    finally:
        con.close()


def verify_hillstrom_data(df: pd.DataFrame) -> pd.DataFrame:
    """Verify row count, arm sizes, nulls, and summary stats."""
    rows: list[dict[str, object]] = []
    for seg, grp in df.groupby("segment"):
        n = int(len(grp))
        rows.append(
            {
                "segment": str(seg),
                "n": n,
                "share_pct": round(n * 100.0 / len(df), 4),
                "visit_count": int(grp["visit"].sum()),
                "visit_rate_pct": round(float(grp["visit"].mean() * 100.0), 4),
                "conversion_count": int(grp["conversion"].sum()),
                "conversion_rate_pct": round(float(grp["conversion"].mean() * 100.0), 4),
                "total_spend": round(float(grp["spend"].sum()), 2),
                "mean_spend": round(float(grp["spend"].mean()), 4),
                "null_count_any_col": int(grp.isna().sum().sum()),
                "LOW_N": n < 100,
            }
        )
    return pd.DataFrame(rows).sort_values("segment").reset_index(drop=True)


def check_srm(df: pd.DataFrame) -> pd.DataFrame:
    """Run chi-square SRM test against equal 1:1:1 allocation."""
    counts = df["segment"].value_counts().sort_index()
    observed = counts.to_numpy(dtype=float)
    expected = np.full(len(observed), len(df) / len(observed), dtype=float)
    chi2, p_val = stats.chisquare(f_obs=observed, f_exp=expected)
    rows = []
    for seg, obs, exp in zip(counts.index, observed, expected):
        rows.append(
            {
                "segment": str(seg),
                "observed_n": int(obs),
                "expected_n": round(float(exp), 2),
                "observed_pct": round(float(obs * 100.0 / len(df)), 4),
                "expected_pct": round(float(100.0 / len(observed)), 4),
                "chi2_stat": round(float(chi2), 6),
                "srm_p_value": round(float(p_val), 6),
                "srm_flag_p_lt_001": bool(p_val < 0.001),
            }
        )
    return pd.DataFrame(rows)


def compute_smd_balance(df: pd.DataFrame, control_label: str = "No E-Mail") -> pd.DataFrame:
    """Compute standardized mean differences (SMD) for all pre-treatment covariates vs control."""
    cov_df = pd.DataFrame(
        {
            "recency": df["recency"].astype(float),
            "history": df["history"].astype(float),
            "mens": df["mens"].astype(float),
            "womens": df["womens"].astype(float),
            "newbie": df["newbie"].astype(float),
        }
    )
    for col in ["history_segment", "zip_code", "channel"]:
        dummies = pd.get_dummies(df[col], prefix=col, dtype=float)
        cov_df = pd.concat([cov_df, dummies], axis=1)

    ctrl_mask = df["segment"] == control_label
    rows: list[dict[str, object]] = []
    for arm in ["Mens E-Mail", "Womens E-Mail"]:
        arm_mask = df["segment"] == arm
        for col in cov_df.columns:
            x_t = cov_df.loc[arm_mask, col].to_numpy()
            x_c = cov_df.loc[ctrl_mask, col].to_numpy()
            m_t, m_c = float(np.mean(x_t)), float(np.mean(x_c))
            v_t, v_c = float(np.var(x_t, ddof=1)), float(np.var(x_c, ddof=1))
            pooled_sd = float(np.sqrt((v_t + v_c) / 2.0))
            smd = (m_t - m_c) / pooled_sd if pooled_sd > 0 else 0.0
            rows.append(
                {
                    "arm_vs_control": f"{arm} vs {control_label}",
                    "covariate": col,
                    "arm_mean": round(m_t, 5),
                    "control_mean": round(m_c, 5),
                    "smd": round(smd, 5),
                    "abs_smd": round(abs(smd), 5),
                    "imbalance_gt_0_1": bool(abs(smd) > 0.1),
                }
            )
    return pd.DataFrame(rows)


def bootstrap_mean_diff(
    x_treat: np.ndarray,
    x_ctrl: np.ndarray,
    n_resamples: int = 10000,
    seed: int = SEED,
) -> tuple[float, float, float]:
    """Fixed-seed bootstrap percentile 95% CI for difference in means (treat - ctrl)."""
    rng = np.random.default_rng(seed)
    n_t = len(x_treat)
    n_c = len(x_ctrl)
    obs_diff = float(np.mean(x_treat) - np.mean(x_ctrl))

    # Chunked vectorized bootstrap to keep memory bounded and execution fast
    diffs = np.empty(n_resamples, dtype=float)
    chunk = 1000
    for start in range(0, n_resamples, chunk):
        m = min(chunk, n_resamples - start)
        idx_t = rng.integers(0, n_t, size=(m, n_t))
        idx_c = rng.integers(0, n_c, size=(m, n_c))
        diffs[start : start + m] = x_treat[idx_t].mean(axis=1) - x_ctrl[idx_c].mean(axis=1)

    ci_low, ci_high = np.percentile(diffs, [2.5, 97.5])
    return obs_diff, float(ci_low), float(ci_high)


def analyze_primary_and_secondary(
    df: pd.DataFrame, n_boot: int = 10000, seed: int = SEED
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Run primary conversion (Holm-corrected), secondary visit & spend, and exploratory conditional spend."""
    ctrl = df[df["segment"] == "No E-Mail"]
    arms = ["Mens E-Mail", "Womens E-Mail"]

    # Primary & secondary proportion outcomes
    prop_rows: list[dict[str, object]] = []
    for metric, is_primary in [("conversion", True), ("visit", False)]:
        raw_pvals: list[float] = []
        temp_rows: list[dict[str, object]] = []
        k_c = int(ctrl[metric].sum())
        n_c = int(len(ctrl))
        p_c = k_c / n_c
        for arm in arms:
            tr = df[df["segment"] == arm]
            k_t = int(tr[metric].sum())
            n_t = int(len(tr))
            p_t = k_t / n_t
            diff = p_t - p_c
            rel_lift = (diff / p_c * 100.0) if p_c > 0 else float("nan")
            z_stat, p_val = proportions_ztest([k_t, k_c], [n_t, n_c], alternative="two-sided")
            ci_low, ci_high = confint_proportions_2indep(
                k_t, n_t, k_c, n_c, method="wald", compare="diff"
            )
            raw_pvals.append(float(p_val))
            temp_rows.append(
                {
                    "metric": metric,
                    "tier": "PRIMARY" if is_primary else "SECONDARY",
                    "comparison": f"{arm} vs No E-Mail",
                    "arm_n": n_t,
                    "arm_events": k_t,
                    "arm_rate_pct": round(p_t * 100.0, 4),
                    "control_n": n_c,
                    "control_events": k_c,
                    "control_rate_pct": round(p_c * 100.0, 4),
                    "abs_diff_pp": round(diff * 100.0, 4),
                    "ci_95_low_pp": round(float(ci_low) * 100.0, 4),
                    "ci_95_high_pp": round(float(ci_high) * 100.0, 4),
                    "relative_lift_pct": round(rel_lift, 2),
                    "z_stat": round(float(z_stat), 4),
                    "raw_p_value": float(p_val),
                    "incr_events_per_1000": round(diff * 1000.0, 2),
                    "incr_events_per_1000_ci_low": round(float(ci_low) * 1000.0, 2),
                    "incr_events_per_1000_ci_high": round(float(ci_high) * 1000.0, 2),
                }
            )
        if is_primary:
            _, adj_p, _, _ = multipletests(raw_pvals, alpha=0.05, method="holm")
        else:
            adj_p = [float("nan")] * len(raw_pvals)
        for row, ap in zip(temp_rows, adj_p):
            row["holm_p_value"] = float(ap) if not np.isnan(ap) else np.nan
            row["significant_alpha_05"] = (
                bool(ap < 0.05) if is_primary else bool(row["raw_p_value"] < 0.05)
            )
            prop_rows.append(row)

    # Spend per customer (unconditional = SECONDARY; conversion-conditional = EXPLORATORY)
    spend_rows: list[dict[str, object]] = []
    c_spend = ctrl["spend"].to_numpy(dtype=float)
    c_cond = ctrl.loc[ctrl["conversion"] == 1, "spend"].to_numpy(dtype=float)

    for idx, arm in enumerate(arms):
        tr = df[df["segment"] == arm]
        t_spend = tr["spend"].to_numpy(dtype=float)
        diff_s, ci_l, ci_h = bootstrap_mean_diff(
            t_spend, c_spend, n_resamples=n_boot, seed=seed + idx
        )
        t_stat, p_val_w = stats.ttest_ind(t_spend, c_spend, equal_var=False)
        spend_rows.append(
            {
                "metric": "spend_per_customer_unconditional",
                "tier": "SECONDARY",
                "comparison": f"{arm} vs No E-Mail",
                "arm_n": int(len(t_spend)),
                "arm_mean_spend": round(float(np.mean(t_spend)), 4),
                "control_n": int(len(c_spend)),
                "control_mean_spend": round(float(np.mean(c_spend)), 4),
                "diff_mean_spend": round(diff_s, 4),
                "boot_ci_95_low": round(ci_l, 4),
                "boot_ci_95_high": round(ci_h, 4),
                "welch_t_p_value": round(float(p_val_w), 6),
                "incr_revenue_per_1000": round(diff_s * 1000.0, 2),
                "incr_rev_per_1000_ci_low": round(ci_l * 1000.0, 2),
                "incr_rev_per_1000_ci_high": round(ci_h * 1000.0, 2),
                "break_even_cost_per_email": round(diff_s, 4),
                "notes": "Includes $0 for non-converters; bootstrap 10,000 resamples",
            }
        )

        # Exploratory conversion-conditional spend
        t_cond = tr.loc[tr["conversion"] == 1, "spend"].to_numpy(dtype=float)
        diff_c, ci_cl, ci_ch = bootstrap_mean_diff(
            t_cond, c_cond, n_resamples=n_boot, seed=seed + 100 + idx
        )
        spend_rows.append(
            {
                "metric": "spend_conditional_on_conversion",
                "tier": "EXPLORATORY_SELECTION_WARNING",
                "comparison": f"{arm} vs No E-Mail",
                "arm_n": int(len(t_cond)),
                "arm_mean_spend": round(float(np.mean(t_cond)), 4),
                "control_n": int(len(c_cond)),
                "control_mean_spend": round(float(np.mean(c_cond)), 4),
                "diff_mean_spend": round(diff_c, 4),
                "boot_ci_95_low": round(ci_cl, 4),
                "boot_ci_95_high": round(ci_ch, 4),
                "welch_t_p_value": np.nan,
                "incr_revenue_per_1000": np.nan,
                "incr_rev_per_1000_ci_low": np.nan,
                "incr_rev_per_1000_ci_high": np.nan,
                "break_even_cost_per_email": np.nan,
                "notes": "EXPLORATORY ONLY: conditioned on post-treatment conversion (subject to selection bias)",
            }
        )

    return pd.DataFrame(prop_rows), pd.DataFrame(spend_rows)


def analyze_exploratory_segments(df: pd.DataFrame) -> pd.DataFrame:
    """Run conversion comparison across all newbie, history_segment, and channel subgroups."""
    rows: list[dict[str, object]] = []
    seg_cols = ["newbie", "history_segment", "channel"]
    total_subgroups = sum(df[c].nunique() for c in seg_cols)
    total_tests = total_subgroups * 2

    for col in seg_cols:
        for val, sub in df.groupby(col):
            ctrl = sub[sub["segment"] == "No E-Mail"]
            k_c, n_c = int(ctrl["conversion"].sum()), int(len(ctrl))
            p_c = k_c / n_c if n_c > 0 else float("nan")
            for arm in ["Mens E-Mail", "Womens E-Mail"]:
                tr = sub[sub["segment"] == arm]
                k_t, n_t = int(tr["conversion"].sum()), int(len(tr))
                p_t = k_t / n_t if n_t > 0 else float("nan")
                diff = p_t - p_c
                _, p_val = proportions_ztest([k_t, k_c], [n_t, n_c], alternative="two-sided")
                ci_l, ci_h = confint_proportions_2indep(
                    k_t, n_t, k_c, n_c, method="wald", compare="diff"
                )
                rows.append(
                    {
                        "tier": "EXPLORATORY",
                        "subgroup_dimension": col,
                        "subgroup_value": str(val),
                        "comparison": f"{arm} vs No E-Mail",
                        "arm_n": n_t,
                        "arm_conv": k_t,
                        "arm_conv_pct": round(p_t * 100.0, 4),
                        "control_n": n_c,
                        "control_conv": k_c,
                        "control_conv_pct": round(p_c * 100.0, 4),
                        "abs_diff_pp": round(diff * 100.0, 4),
                        "ci_95_low_pp": round(float(ci_l) * 100.0, 4),
                        "ci_95_high_pp": round(float(ci_h) * 100.0, 4),
                        "unadjusted_p_value": round(float(p_val), 6),
                        "total_exploratory_tests_run": total_tests,
                        "LOW_N": (n_t < 100) or (n_c < 100),
                    }
                )
    return pd.DataFrame(rows)


def run_aa_simulation(
    ctrl_conv: np.ndarray, n_sims: int = 1000, seed: int = SEED
) -> tuple[pd.DataFrame, np.ndarray]:
    """SIMULATION: Random 50/50 splits of No E-Mail control arm 1,000 times."""
    rng = np.random.default_rng(seed)
    n_total = len(ctrl_conv)
    n_a = n_total // 2
    n_b = n_total - n_a

    p_vals = np.empty(n_sims, dtype=float)
    work = ctrl_conv.copy()
    for i in range(n_sims):
        rng.shuffle(work)
        k_a = int(work[:n_a].sum())
        k_b = int(work[n_a:].sum())
        _, p_val = proportions_ztest([k_a, k_b], [n_a, n_b], alternative="two-sided")
        p_vals[i] = float(p_val)

    fp_count = int(np.sum(p_vals < 0.05))
    fp_rate = fp_count / n_sims
    ci_l, ci_h = proportion_confint(fp_count, n_sims, alpha=0.05, method="wilson")

    summary = pd.DataFrame(
        [
            {
                "simulation": "SIMULATION_AA_control_split",
                "n_simulations": n_sims,
                "control_pool_n": n_total,
                "false_positives": fp_count,
                "false_positive_rate": round(fp_rate, 4),
                "false_positive_rate_pct": round(fp_rate * 100.0, 2),
                "mc_wilson_95_low_pct": round(float(ci_l) * 100.0, 2),
                "mc_wilson_95_high_pct": round(float(ci_h) * 100.0, 2),
                "nominal_alpha_pct": 5.0,
            }
        ]
    )
    return summary, p_vals


def run_peeking_simulation(
    p0: float, n_per_arm: int = 20000, n_looks: int = 10, n_sims: int = 1000, seed: int = SEED
) -> pd.DataFrame:
    """SIMULATION: Null A/B experiments with 10 equally spaced interim looks vs single final look."""
    rng = np.random.default_rng(seed)
    step = n_per_arm // n_looks
    look_ns = np.array([step * k for k in range(1, n_looks + 1)], dtype=float)

    # Simulate cumulative conversion counts at each of 10 chunks for 1,000 experiments
    inc_a = rng.binomial(step, p0, size=(n_sims, n_looks))
    inc_b = rng.binomial(step, p0, size=(n_sims, n_looks))
    cum_a = np.cumsum(inc_a, axis=1)
    cum_b = np.cumsum(inc_b, axis=1)

    p_a = cum_a / look_ns
    p_b = cum_b / look_ns
    p_pool = (cum_a + cum_b) / (2.0 * look_ns)
    se = np.sqrt(np.maximum(p_pool * (1.0 - p_pool) * (2.0 / look_ns), 1e-18))
    z_vals = np.abs(p_a - p_b) / se
    z_crit = stats.norm.ppf(0.975)

    sig_matrix = z_vals > z_crit
    peeking_fp = int(np.sum(np.any(sig_matrix, axis=1)))
    final_fp = int(np.sum(sig_matrix[:, -1]))

    rows = []
    for label, fp_cnt in [
        ("SIMULATION_peeking_10_looks_stop_first_p_lt_005", peeking_fp),
        ("SIMULATION_single_final_look_fixed_horizon", final_fp),
    ]:
        ci_l, ci_h = proportion_confint(fp_cnt, n_sims, alpha=0.05, method="wilson")
        rows.append(
            {
                "simulation_rule": label,
                "n_simulations": n_sims,
                "n_per_arm": int(step * n_looks),
                "n_looks": n_looks,
                "baseline_p0": round(p0, 6),
                "false_positives": fp_cnt,
                "false_positive_rate": round(fp_cnt / n_sims, 4),
                "false_positive_rate_pct": round(fp_cnt * 100.0 / n_sims, 2),
                "mc_wilson_95_low_pct": round(float(ci_l) * 100.0, 2),
                "mc_wilson_95_high_pct": round(float(ci_h) * 100.0, 2),
            }
        )
    return pd.DataFrame(rows)


def run() -> dict[str, pd.DataFrame]:
    """Execute full Phase 6 Hillstrom analysis and simulations."""
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    df = load_hillstrom()

    df_verify = verify_hillstrom_data(df)
    df_srm = check_srm(df)
    df_smd = compute_smd_balance(df)
    df_props, df_spend = analyze_primary_and_secondary(df, n_boot=10000, seed=SEED)
    df_segs = analyze_exploratory_segments(df)

    ctrl_conv = df.loc[df["segment"] == "No E-Mail", "conversion"].to_numpy(dtype=int)
    p0_ctrl = float(ctrl_conv.mean())
    df_aa, _ = run_aa_simulation(ctrl_conv, n_sims=1000, seed=SEED)
    df_peek = run_peeking_simulation(p0=p0_ctrl, n_per_arm=20000, n_looks=10, n_sims=1000, seed=SEED)

    df_verify.to_csv(RESULTS_DIR / "06_hillstrom_verify.csv", index=False)
    df_srm.to_csv(RESULTS_DIR / "06_hillstrom_srm.csv", index=False)
    df_smd.to_csv(RESULTS_DIR / "06_hillstrom_balance_smd.csv", index=False)
    df_props.to_csv(RESULTS_DIR / "06_hillstrom_primary_secondary.csv", index=False)
    df_spend.to_csv(RESULTS_DIR / "06_hillstrom_spend_bootstrap.csv", index=False)
    df_segs.to_csv(RESULTS_DIR / "06_hillstrom_segments.csv", index=False)
    df_aa.to_csv(RESULTS_DIR / "06_simulation_aa.csv", index=False)
    df_peek.to_csv(RESULTS_DIR / "06_simulation_peeking.csv", index=False)

    print("--- Hillstrom Arm Summary ---")
    print(df_verify.to_string(index=False))
    print("\n--- SRM Check ---")
    print(df_srm.to_string(index=False))
    print(f"\nMax |SMD| across all covariates: {df_smd['abs_smd'].max():.5f} (flags >0.1: {int(df_smd['imbalance_gt_0_1'].sum())})")
    print("\n--- Primary & Secondary Proportions ---")
    print(df_props.to_string(index=False))
    print("\n--- Spend Bootstrap & Break-Even ---")
    print(df_spend.to_string(index=False))
    print("\n--- SIMULATION: A/A Test ---")
    print(df_aa.to_string(index=False))
    print("\n--- SIMULATION: Peeking vs Fixed Horizon ---")
    print(df_peek.to_string(index=False))

    return {
        "verify": df_verify,
        "srm": df_srm,
        "smd": df_smd,
        "props": df_props,
        "spend": df_spend,
        "segments": df_segs,
        "aa": df_aa,
        "peek": df_peek,
    }


if __name__ == "__main__":
    run()
