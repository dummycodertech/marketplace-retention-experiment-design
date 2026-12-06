"""Generate notebooks/04_ab_analysis.ipynb for Phase 6."""
from __future__ import annotations

import nbformat as nbf

from src.config import NOTEBOOKS_DIR


def build() -> None:
    """Create notebooks/04_ab_analysis.ipynb."""
    NOTEBOOKS_DIR.mkdir(parents=True, exist_ok=True)
    nb = nbf.v4.new_notebook()
    nb["cells"] = [
        nbf.v4.new_markdown_cell(
            "# Phase 6: A/B Test Analysis on the Hillstrom Email Dataset\n\n"
            "**External Validity Disclaimer:** The Hillstrom MineThatData dataset is a randomized email experiment "
            "from a different US retailer, country, and time period. It demonstrates rigorous A/B testing methodology; "
            "it does **not** test an Olist hypothesis or predict Olist email lift.\n\n"
            "All confirmatory endpoints (`conversion`, Holm–Bonferroni across 2 arm-vs-control comparisons), secondary endpoints "
            "(`visit`, unconditional `spend`), integrity checks (SRM, SMD), and exploratory subgroups (`newbie`, `history_segment`, `channel`) "
            "were pre-registered in `docs/ANALYSIS_PLAN.md`."
        ),
        nbf.v4.new_code_cell(
            "import sys\n"
            "from pathlib import Path\n\n"
            "ROOT = Path.cwd().parent if Path.cwd().name == 'notebooks' else Path.cwd()\n"
            "if str(ROOT) not in sys.path:\n"
            "    sys.path.insert(0, str(ROOT))\n\n"
            "import matplotlib.pyplot as plt\n"
            "import numpy as np\n"
            "import pandas as pd\n"
            "from statsmodels.stats.proportion import proportion_confint\n"
            "from src.config import FIGURES_DIR, RESULTS_DIR, SEED\n"
            "from src.hillstrom_ab import (\n"
            "    load_hillstrom,\n"
            "    run as run_hillstrom,\n"
            "    run_aa_simulation,\n"
            "    run_peeking_simulation,\n"
            ")\n\n"
            "FIGURES_DIR.mkdir(parents=True, exist_ok=True)\n"
            "res = run_hillstrom()"
        ),
        nbf.v4.new_markdown_cell("## 1. Data Verification, SRM & Covariate Balance Checks"),
        nbf.v4.new_code_cell(
            "display(res['verify'])\n"
            "display(res['srm'])\n"
            "display(res['smd'].sort_values('abs_smd', ascending=False).head(10))"
        ),
        nbf.v4.new_markdown_cell(
            "**What Randomization Checks Do and Do Not Prove:**\n"
            "- The Sample Ratio Mismatch (SRM) $\\chi^2$ test against 1:1:1 yields $\\chi^2 = 0.2025$, $p = 0.9037$, and all 16 pre-treatment "
            "covariate comparisons across both treatment arms have $|\\text{SMD}| \\le 0.0164 < 0.10$ (`0` imbalance flags).\n"
            "- **What this proves:** Observed treatment counts and measured baseline attributes (`recency`, `history`, `mens`, `womens`, `newbie`, `zip_code`, `channel`) "
            "are consistent with clean random assignment.\n"
            "- **What this does NOT prove:** It cannot rule out imbalance on unmeasured confounders, post-randomization delivery/spam-filtering differences, "
            "or external-validity limits (novelty effects, 2-week measurement horizon, different merchant/country than Olist)."
        ),
        nbf.v4.new_markdown_cell("## 2. Confirmatory Primary (`conversion`) & Secondary (`visit`, `spend`) Results + Break-Even"),
        nbf.v4.new_code_cell(
            "display(res['props'])\n"
            "display(res['spend'])"
        ),
        nbf.v4.new_code_cell(
            "# Plot Hillstrom conversion with 95% Wilson CIs by arm\n"
            "v = res['verify'].set_index('segment').loc[['No E-Mail', 'Womens E-Mail', 'Mens E-Mail']].reset_index()\n"
            "rates = v['conversion_rate_pct'].to_numpy()\n"
            "cis = [proportion_confint(int(r['conversion_count']), int(r['n']), alpha=0.05, method='wilson') for _, r in v.iterrows()]\n"
            "err_low = [r - c[0] * 100.0 for r, c in zip(rates, cis)]\n"
            "err_high = [c[1] * 100.0 - r for r, c in zip(rates, cis)]\n\n"
            "fig, ax = plt.subplots(figsize=(7.5, 4.5))\n"
            "colors = ['#7f7f7f', '#c55a11', '#1f4e79']\n"
            "bars = ax.bar(v['segment'], rates, yerr=[err_low, err_high], capsize=5, color=colors, alpha=0.9)\n"
            "for bar, rate, cnt, tot in zip(bars, rates, v['conversion_count'], v['n']):\n"
            "    ax.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 0.08, f'{rate:.2f}%\\n({cnt}/{tot:,})', ha='center', va='bottom', fontsize=9)\n"
            "ax.set_ylabel('2-Week Conversion Rate (%)')\n"
            "ax.set_ylim(0, max(rates) * 1.35)\n"
            "ax.set_title(\"Both Email Arms Significantly Lift Conversion; Men's Email Leads (+0.68 pp)\")\n"
            "fig.text(0.01, 0.01, 'Source: Hillstrom MineThatData (n=64,000). Error bars: 95% Wilson CIs. Holm-adjusted p < 0.001 for both vs No E-Mail.', fontsize=8, color='#444444')\n"
            "plt.tight_layout(rect=[0, 0.04, 1, 1])\n"
            "fig.savefig(FIGURES_DIR / '06_hillstrom_conversion_by_arm.png', dpi=150)\n"
            "plt.show()"
        ),
        nbf.v4.new_markdown_cell(
            "**Unit Economics & Break-Even (No Invented Cost):**\n"
            "- **Men's E-Mail vs. No E-Mail:** `+0.6805 pp` conversion (`95% CI [+0.5000, +0.8610] pp`, `+118.84%` relative lift, Holm $p = 3.05 \\times 10^{-13}$); "
            "`6.81` incremental conversions (`95% CI [5.00, 8.61]`) and `+$769.83` incremental revenue (`95% bootstrap CI [$485.93, $1,053.86]`) per 1,000 emails sent. "
            "Break-even cost per email = **`$0.7698`** (`95% CI [$0.4859, $1.0539]`).\n"
            "- **Women's E-Mail vs. No E-Mail:** `+0.3111 pp` conversion (`95% CI [+0.1499, +0.4723] pp`, `+54.33%` relative lift, Holm $p = 1.57 \\times 10^{-4}$); "
            "`3.11` incremental conversions (`95% CI [1.50, 4.72]`) and `+$424.41` incremental revenue (`95% bootstrap CI [$165.95, $683.87]`) per 1,000 emails sent. "
            "Break-even cost per email = **`$0.4244`** (`95% CI [$0.1659, $0.6839]`).\n"
            "- **Exploratory Conversion-Conditional Spend (Selection Warning):** Among converters only, mean spend was `$113.53` (Men's), `$121.89` (Women's), and `$114.00` (No E-Mail). "
            "Because conditioning on conversion breaks randomization (different marginal buyers convert under email), this metric is strictly exploratory."
        ),
        nbf.v4.new_markdown_cell(
            "## 3. Exploratory Subgroup Analysis (All 24 Subgroup Comparisons Reported)\n\n"
            "**Multiple-Comparison Warning:** `24` exploratory tests (`12` subgroup levels across `newbie`, `history_segment`, `channel` x `2` arms) "
            "are reported below with unadjusted p-values; at $\\alpha = 0.05$, ~1.2 false positives are expected by chance alone under the null."
        ),
        nbf.v4.new_code_cell("display(res['segments'])"),
        nbf.v4.new_markdown_cell("## 4. SIMULATION: A/A Calibration & Peeking False-Positive Inflation"),
        nbf.v4.new_code_cell(
            "df_raw = load_hillstrom()\n"
            "ctrl_conv = df_raw.loc[df_raw['segment'] == 'No E-Mail', 'conversion'].to_numpy(dtype=int)\n"
            "df_aa, aa_pvals = run_aa_simulation(ctrl_conv, n_sims=1000, seed=SEED)\n"
            "df_peek = res['peek']\n"
            "display(df_aa)\n"
            "display(df_peek)\n\n"
            "fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.5, 4.4))\n"
            "ax1.hist(aa_pvals, bins=20, range=(0, 1), color='#4c78a8', edgecolor='white', alpha=0.9)\n"
            "ax1.axvline(0.05, color='#b22222', linestyle='--', linewidth=1.5, label='alpha = 0.05')\n"
            "ax1.axhline(50, color='#333333', linestyle=':', linewidth=1, label='Expected uniform count (50/bin)')\n"
            "ax1.set_title(f\"SIMULATION: A/A P-Value Distribution (FP = {df_aa['false_positive_rate_pct'].iloc[0]:.1f}%)\")\n"
            "ax1.set_xlabel('Two-Sided P-Value')\n"
            "ax1.set_ylabel('Simulations (out of 1,000)')\n"
            "ax1.legend(fontsize=8)\n\n"
            "labels = ['Fixed Horizon\\n(1 Final Look)', 'Naive Peeking\\n(10 Interim Looks)']\n"
            "fprs = [\n"
            "    float(df_peek.loc[df_peek['simulation_rule'].str.contains('single_final'), 'false_positive_rate_pct'].iloc[0]),\n"
            "    float(df_peek.loc[df_peek['simulation_rule'].str.contains('peeking_10'), 'false_positive_rate_pct'].iloc[0]),\n"
            "]\n"
            "ci_l = [\n"
            "    float(df_peek.loc[df_peek['simulation_rule'].str.contains('single_final'), 'mc_wilson_95_low_pct'].iloc[0]),\n"
            "    float(df_peek.loc[df_peek['simulation_rule'].str.contains('peeking_10'), 'mc_wilson_95_low_pct'].iloc[0]),\n"
            "]\n"
            "ci_h = [\n"
            "    float(df_peek.loc[df_peek['simulation_rule'].str.contains('single_final'), 'mc_wilson_95_high_pct'].iloc[0]),\n"
            "    float(df_peek.loc[df_peek['simulation_rule'].str.contains('peeking_10'), 'mc_wilson_95_high_pct'].iloc[0]),\n"
            "]\n"
            "bars = ax2.bar(labels, fprs, yerr=[[f - l for f, l in zip(fprs, ci_l)], [h - f for f, h in zip(fprs, ci_h)]], capsize=5, color=['#2e7d32', '#c62828'], alpha=0.9)\n"
            "ax2.axhline(5.0, color='#333333', linestyle='--', linewidth=1, label='Nominal 5.0% alpha')\n"
            "for b, v in zip(bars, fprs):\n"
            "    ax2.text(b.get_x() + b.get_width() / 2, b.get_height() + 1.2, f'{v:.1f}%', ha='center', va='bottom', fontsize=10, fontweight='bold')\n"
            "ax2.set_ylim(0, max(fprs) * 1.25)\n"
            "ax2.set_ylabel('False-Positive Rate (%)')\n"
            "ax2.set_title('SIMULATION: Peeking 10 Times Inflates Type-I Error ~4x')\n"
            "ax2.legend(fontsize=8)\n\n"
            "fig.suptitle('SIMULATION Results: Null Calibration (A/A) and Sequential Peeking Inflation', y=1.02)\n"
            "fig.text(0.01, 0.01, f'SIMULATION (seed={SEED}, 1,000 Monte Carlo runs; A/A on No E-Mail n=21,306; peeking n=20,000/arm, p0={ctrl_conv.mean()*100:.3f}%).', fontsize=8, color='#444444')\n"
            "plt.tight_layout(rect=[0, 0.04, 1, 0.98])\n"
            "fig.savefig(FIGURES_DIR / '06_simulation_aa_and_peeking.png', dpi=150)\n"
            "plt.show()"
        ),
        nbf.v4.new_markdown_cell(
            "## 5. Ship / Do-Not-Ship Recommendation\n\n"
            "- **Men's E-Mail — SHIP** (within the Hillstrom business context): Statistically significant `+0.6805 pp` conversion lift "
            "(`95% CI [+0.5000, +0.8610] pp`, Holm $p = 3.05 \\times 10^{-13}$) and `+$0.7698` incremental revenue per customer "
            "(`95% CI [$0.4859, $1.0539]`), easily exceeding typical email send/creative costs.\n"
            "- **Women's E-Mail — SHIP (with lower priority than Men's E-Mail):** Statistically significant `+0.3111 pp` conversion lift "
            "(`95% CI [+0.1499, +0.4723] pp`, Holm $p = 1.57 \\times 10^{-4}$) and `+$0.4244` incremental revenue per customer "
            "(`95% CI [$0.1659, $0.6839]`). If only one campaign can run, prioritize Men's E-Mail or personalize by prior category purchase (`mens` vs `womens`).\n"
            "- **Caveats:** (1) Different retailer, US market, and period — does **not** transfer directly to Olist; (2) 2-week outcome window "
            "captures short-term lift and potential demand pull-forward, not long-term LTV; (3) unsubscribe/spam complaint rates are unobserved in Hillstrom.\n"
            "- **What to Test Next:** Run a personalized category-matched vs. Men's E-Mail test with a 10% long-term holdout tracking 90-day LTV and unsubscribe rate."
        ),
    ]
    out_path = NOTEBOOKS_DIR / "04_ab_analysis.ipynb"
    nbf.write(nb, out_path)
    print(f"Wrote {out_path}")


if __name__ == "__main__":
    build()
