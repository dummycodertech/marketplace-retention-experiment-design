"""Phase 7: Generate remaining publication-grade matplotlib figures from saved results/ CSVs."""
from __future__ import annotations

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from src.config import FIGURES_DIR, RESULTS_DIR


def plot_repeat_sensitivity() -> None:
    """Plot repeat rate across 30/60/90/180-day and purchase-anchored windows."""
    df = pd.read_csv(RESULTS_DIR / "02_q1_repeat_rates.csv")
    order = [
        "repeat_30d",
        "repeat_60d",
        "repeat_90d",
        "repeat_180d",
        "repeat_90d_purchase_anchored",
    ]
    labels = {
        "repeat_30d": "30d\n(post-delivery)",
        "repeat_60d": "60d\n(post-delivery)",
        "repeat_90d": "90d PRIMARY\n(post-delivery)",
        "repeat_180d": "180d\n(post-delivery)",
        "repeat_90d_purchase_anchored": "90d\n(post-purchase)",
    }
    df = df.set_index("metric").loc[order].reset_index()
    colors = ["#6c8ebf", "#6c8ebf", "#c55a11", "#6c8ebf", "#4f81bd"]

    fig, ax = plt.subplots(figsize=(8.5, 4.6))
    bars = ax.bar([labels[m] for m in df["metric"]], df["repeat_rate_pct"], color=colors, alpha=0.92)
    for bar, (_, row) in zip(bars, df.iterrows()):
        ax.text(
            bar.get_x() + bar.get_width() / 2,
            bar.get_height() + 0.04,
            f"{row['repeat_rate_pct']:.2f}%\n({int(row['repeaters']):,}/{int(row['n']):,})",
            ha="center",
            va="bottom",
            fontsize=8.5,
        )
    ax.set_ylabel("Repeat Purchase Rate (%)")
    ax.set_ylim(0, df["repeat_rate_pct"].max() * 1.25)
    ax.set_title("Olist 90-Day Post-Delivery Repeat Rate Is 1.10% (Higher If Purchase-Anchored)")
    fig.text(
        0.01,
        0.01,
        "Source: results/02_q1_repeat_rates.csv (eligible customers subject to right-censoring; n=63,753 to 93,339).",
        fontsize=8,
        color="#444444",
    )
    plt.tight_layout(rect=[0, 0.04, 1, 1])
    fig.savefig(FIGURES_DIR / "01_repeat_rate_sensitivity.png", dpi=150)
    plt.close(fig)


def plot_cohort_heatmap() -> None:
    """Plot monthly cohort retention heatmap for cohorts with >= 500 first-time customers."""
    df = pd.read_csv(RESULTS_DIR / "02_q3_cohort_retention.csv")
    sub = df[df["is_cohort_ge_500"] == True].copy()  # noqa: E712
    piv = sub.pivot(index="cohort_month", columns="horizon_days", values="repeat_rate_pct")
    piv = piv.reindex(columns=[30, 60, 90, 180])

    fig, ax = plt.subplots(figsize=(7.5, 7.2))
    data = piv.to_numpy(dtype=float)
    masked = np.ma.masked_invalid(data)
    cmap = plt.cm.YlGnBu.copy()
    cmap.set_bad(color="#efefef")
    im = ax.imshow(masked, aspect="auto", cmap=cmap, vmin=0, vmax=np.nanmax(data) * 1.05)

    ax.set_xticks(np.arange(len(piv.columns)))
    ax.set_xticklabels([f"{c}d" for c in piv.columns])
    ax.set_yticks(np.arange(len(piv.index)))
    ax.set_yticklabels(piv.index)
    ax.set_xlabel("Post-Delivery Horizon (days)")
    ax.set_ylabel("First-Order Purchase Month Cohort")
    ax.set_title("Monthly Cohort Retention Remains Low (0.21%–2.37%) Across Cohorts >= 500")

    for i in range(data.shape[0]):
        for j in range(data.shape[1]):
            val = data[i, j]
            if not np.isnan(val):
                txt_color = "white" if val > np.nanmax(data) * 0.6 else "#111111"
                ax.text(j, i, f"{val:.2f}%", ha="center", va="center", fontsize=8, color=txt_color)
            else:
                ax.text(j, i, "censored", ha="center", va="center", fontsize=7, color="#777777")

    cbar = fig.colorbar(im, ax=ax, fraction=0.04, pad=0.03)
    cbar.set_label("Repeat Rate (%)")
    n_cohorts = len(piv.index)
    fig.text(
        0.01,
        0.01,
        f"Source: results/02_q3_cohort_retention.csv ({n_cohorts} cohorts with >=500 customers; 2016 partial cohorts <500 excluded from heatmap).",
        fontsize=8,
        color="#444444",
    )
    plt.tight_layout(rect=[0, 0.03, 1, 1])
    fig.savefig(FIGURES_DIR / "02_cohort_retention_heatmap.png", dpi=150)
    plt.close(fig)


def plot_delay_vs_review() -> None:
    """Plot delay bucket vs 1-2 star share (Wilson CI) overall and across top 10 categories."""
    wilson = pd.read_csv(RESULTS_DIR / "04_delay_bucket_wilson.csv")
    q6 = pd.read_csv(RESULTS_DIR / "02_q6_delay_vs_review.csv")
    bucket_order = ["early", "on time", "1-3 days late", "4-7 days late", "8+ days late"]
    wilson = wilson.set_index("delay_bucket").loc[bucket_order].reset_index()

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12.2, 4.8))

    # Left: Overall 1-2 star share with Wilson 95% CI
    shares = wilson["share_1_2_star"] * 100.0
    err_l = (wilson["share_1_2_star"] - wilson["wilson_ci_low"]) * 100.0
    err_h = (wilson["wilson_ci_high"] - wilson["share_1_2_star"]) * 100.0
    bars = ax1.bar(
        wilson["delay_bucket"],
        shares,
        yerr=[err_l, err_h],
        capsize=4,
        color=["#2e7d32", "#66bb6a", "#fbc02d", "#ef6c00", "#c62828"],
        alpha=0.9,
    )
    for bar, (_, r) in zip(bars, wilson.iterrows()):
        ax1.text(
            bar.get_x() + bar.get_width() / 2,
            bar.get_height() + 2.0,
            f"{r['share_1_2_star']*100:.1f}%\n(n={int(r['n']):,})",
            ha="center",
            va="bottom",
            fontsize=8,
        )
    ax1.set_ylabel("1-2 Star Review Share (%)")
    ax1.set_ylim(0, 95)
    ax1.set_title("Overall: 1-2 Star Share Jumps From 9.2% to 79.3%")
    ax1.tick_params(axis="x", rotation=18)

    # Right: Top 10 categories (Simpson's paradox check)
    top10 = q6[q6["scope"] == "top10_category_all_orders"].copy()
    x_pos = np.arange(len(bucket_order))
    for cat, grp in top10.groupby("category"):
        g = grp.set_index("delay_bucket").reindex(bucket_order)
        ax2.plot(x_pos, g["mean_review_score"], marker="o", linewidth=1.4, alpha=0.8, label=cat)
    ax2.set_xticks(x_pos)
    ax2.set_xticklabels(bucket_order, rotation=18)
    ax2.set_ylim(1.0, 4.8)
    ax2.set_ylabel("Mean Review Score (1-5 stars)")
    ax2.set_title("Within Top 10 Categories: Same Steep Drop (No Simpson's Paradox)")
    ax2.legend(fontsize=7, ncol=2, loc="lower left")

    total_n = int(wilson["n"].sum())
    fig.suptitle("Late Delivery Is Strongly Associated With Sharp Review Deterioration Across Categories", y=1.02)
    fig.text(
        0.01,
        0.01,
        f"Source: results/04_delay_bucket_wilson.csv & 02_q6_delay_vs_review.csv (n={total_n:,} delivered reviewed orders). Associational only.",
        fontsize=8,
        color="#444444",
    )
    plt.tight_layout(rect=[0, 0.04, 1, 0.98])
    fig.savefig(FIGURES_DIR / "03_delay_vs_review.png", dpi=150)
    plt.close(fig)


def plot_rfm_segments() -> None:
    """Plot RFM segment sizes and 90-day repeat rates."""
    df = pd.read_csv(RESULTS_DIR / "02_q4_rfm_segments.csv").sort_values("repeat_90d_rate_pct", ascending=True)
    y = np.arange(len(df))

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.5, 4.8), sharey=True)
    ax1.barh(y, df["n"], color="#5b84b1", alpha=0.9)
    for yi, n_val in zip(y, df["n"]):
        ax1.text(n_val + 200, yi, f"{int(n_val):,}", va="center", fontsize=8)
    ax1.set_yticks(y)
    ax1.set_yticklabels(df["rfm_segment"], fontsize=8.5)
    ax1.set_xlabel("Eligible Customers (n)")
    ax1.set_xlim(0, df["n"].max() * 1.18)
    ax1.set_title("Segment Sizes")

    ax2.barh(y, df["repeat_90d_rate_pct"], color="#c55a11", alpha=0.9)
    for yi, r_val in zip(y, df["repeat_90d_rate_pct"]):
        ax2.text(r_val + 0.02, yi, f"{r_val:.2f}%", va="center", fontsize=8)
    ax2.set_xlabel("90-Day Repeat Rate (%)")
    ax2.set_xlim(0, df["repeat_90d_rate_pct"].max() * 1.2)
    ax2.set_title("repeat_90d Rate by Segment")

    total_n = int(df["n"].sum())
    fig.suptitle("Olist Recency x Monetary Segments (Frequency ~1 Across Baseline Customers)", y=1.02)
    fig.text(
        0.01,
        0.01,
        f"Source: results/02_q4_rfm_segments.csv (eligible_90d n={total_n:,}). Frequency is ~1 by first-order baseline construction.",
        fontsize=8,
        color="#444444",
    )
    plt.tight_layout(rect=[0, 0.04, 1, 0.98])
    fig.savefig(FIGURES_DIR / "04_rfm_segments.png", dpi=150)
    plt.close(fig)


def run() -> None:
    """Build all Phase 7 matplotlib charts."""
    FIGURES_DIR.mkdir(parents=True, exist_ok=True)
    plot_repeat_sensitivity()
    plot_cohort_heatmap()
    plot_delay_vs_review()
    plot_rfm_segments()
    print("Generated Phase 7 figures in", FIGURES_DIR)


if __name__ == "__main__":
    run()
