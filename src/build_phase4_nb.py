"""Generate notebooks/02_models.ipynb for Phase 4."""
from __future__ import annotations

import nbformat as nbf

from src.config import NOTEBOOKS_DIR


def build() -> None:
    """Create notebooks/02_models.ipynb."""
    NOTEBOOKS_DIR.mkdir(parents=True, exist_ok=True)
    nb = nbf.v4.new_notebook()
    nb["cells"] = [
        nbf.v4.new_markdown_cell(
            "# Phase 4: Statistical Modelling (Olist Delay, Reviews & 90-Day Repeat Purchase)\n\n"
            "**Important Methodological Guardrail:** Olist is an observational marketplace dataset (2016-2018). "
            "All coefficients, odds ratios, and p-values below describe **statistical associations**, not causal effects. "
            "All model specifications were pre-registered in `docs/ANALYSIS_PLAN.md`."
        ),
        nbf.v4.new_code_cell(
            "import sys\n"
            "from pathlib import Path\n\n"
            "ROOT = Path.cwd().parent if Path.cwd().name == 'notebooks' else Path.cwd()\n"
            "if str(ROOT) not in sys.path:\n"
            "    sys.path.insert(0, str(ROOT))\n\n"
            "import duckdb\n"
            "import matplotlib.pyplot as plt\n"
            "import numpy as np\n"
            "import pandas as pd\n"
            "from src.config import DB_PATH, FIGURES_DIR, RESULTS_DIR\n"
            "from src.modeling import (\n"
            "    fit_logit_with_diagnostics,\n"
            "    prepare_repeat_modeling_frame,\n"
            "    run_delay_review_ols,\n"
            ")\n\n"
            "FIGURES_DIR.mkdir(parents=True, exist_ok=True)\n"
            "RESULTS_DIR.mkdir(parents=True, exist_ok=True)"
        ),
        nbf.v4.new_markdown_cell(
            "## 1. OLS: Delivery Delay vs. Review Score (Category Fixed Effects, HC3 Robust SEs)"
        ),
        nbf.v4.new_code_cell(
            "con = duckdb.connect(str(DB_PATH), read_only=True)\n"
            "try:\n"
            "    df_ols, df_wilson = run_delay_review_ols(con)\n"
            "    df_rep = prepare_repeat_modeling_frame(con)\n"
            "finally:\n"
            "    con.close()\n\n"
            "df_ols.to_csv(RESULTS_DIR / '04_ols_delay_review.csv', index=False)\n"
            "df_wilson.to_csv(RESULTS_DIR / '04_delay_bucket_wilson.csv', index=False)\n"
            "display(df_ols)\n"
            "display(df_wilson)"
        ),
        nbf.v4.new_markdown_cell(
            "**Takeaway:** Controlling for product category fixed effects with HC3 heteroskedasticity-robust standard errors "
            "(n = 95,824 delivered orders with reviews), late delivery (`delay_days > 0`) is associated with `-1.7247` stars "
            "(95% CI `[-1.7627, -1.6868]`, `p < 0.001`), and each additional day of delay is associated with `-0.0338` stars "
            "(95% CI `[-0.0351, -0.0326]`). The share of 1-2 star reviews rises monotonically from `9.22%` "
            "(Wilson 95% CI `[9.03%, 9.41%]`) for early deliveries to `79.29%` (`[77.74%, 80.75%]`) for orders 8+ days late.\n\n"
            "*Limitation:* Unmeasured confounders—such as seller responsiveness, product defects, or regional carrier disruptions—may "
            "correlate with both delivery delays and low review scores."
        ),
        nbf.v4.new_markdown_cell(
            "## 2. Logistic Regression: Predictors of 90-Day Repeat Purchase (`repeat_90d`)"
        ),
        nbf.v4.new_code_cell(
            "df_logit_late, diag_late = fit_logit_with_diagnostics(\n"
            "    df_rep, delay_col='is_late', model_label='Logit_repeat90d_is_late'\n"
            ")\n"
            "df_logit_days, diag_days = fit_logit_with_diagnostics(\n"
            "    df_rep, delay_col='z_delay_days', model_label='Logit_repeat90d_z_delay_days'\n"
            ")\n"
            "df_diag = pd.DataFrame([diag_late, diag_days])\n\n"
            "df_logit_late.to_csv(RESULTS_DIR / '04_logit_repeat_is_late.csv', index=False)\n"
            "df_logit_days.to_csv(RESULTS_DIR / '04_logit_repeat_delay_days.csv', index=False)\n"
            "df_diag.to_csv(RESULTS_DIR / '04_logit_diagnostics.csv', index=False)\n\n"
            "display(df_diag)\n"
            "display(df_logit_late[df_logit_late['term'] != 'const'].sort_values('p_value').head(15))"
        ),
        nbf.v4.new_code_cell(
            "selected_terms = [\n"
            "    'is_late', 'z_review_score', 'z_freight_ratio', 'z_log_order_value',\n"
            "    'z_max_installments', 'pay_boleto', 'pay_voucher',\n"
            "    'cat_bed_bath_table', 'cat_health_beauty', 'cat_computers_accessories',\n"
            "    'state_RJ', 'state_MG'\n"
            "]\n"
            "plot_df = df_logit_late[df_logit_late['term'].isin(selected_terms)].copy().sort_values('odds_ratio')\n\n"
            "fig, ax = plt.subplots(figsize=(8.5, 5.5))\n"
            "y_pos = np.arange(len(plot_df))\n"
            "ax.errorbar(\n"
            "    plot_df['odds_ratio'],\n"
            "    y_pos,\n"
            "    xerr=[\n"
            "        plot_df['odds_ratio'] - plot_df['or_ci_95_low'],\n"
            "        plot_df['or_ci_95_high'] - plot_df['odds_ratio'],\n"
            "    ],\n"
            "    fmt='o',\n"
            "    color='#1f4e79',\n"
            "    ecolor='#6c8ebf',\n"
            "    capsize=3,\n"
            ")\n"
            "ax.axvline(1.0, color='#b22222', linestyle='--', linewidth=1)\n"
            "ax.set_yticks(y_pos)\n"
            "ax.set_yticklabels(plot_df['term'])\n"
            "ax.set_xlabel('Adjusted Odds Ratio (95% Robust CI)')\n"
            "ax.set_title('Higher First-Order Review Score Associates With Higher 90-Day Repeat Odds')\n"
            "n_obs = diag_late['n']\n"
            "n_ev = diag_late['events']\n"
            "fig.text(\n"
            "    0.01, 0.01,\n"
            "    f'Source: v_customer_first_orders (n={n_obs:,}, events={n_ev:,}). Associational GLM Binomial (HC3 SEs).',\n"
            "    fontsize=8, color='#444444'\n"
            ")\n"
            "plt.tight_layout(rect=[0, 0.04, 1, 1])\n"
            "fig.savefig(FIGURES_DIR / '04_logit_odds_ratios.png', dpi=150)\n"
            "plt.show()"
        ),
        nbf.v4.new_markdown_cell(
            "**Takeaway:** Across `n = 81,937` complete-case eligible first-time customers (`904` repeaters, `1.1033%`), both logistic models "
            "converged cleanly with zero separation (`zero_event_cells = NONE`) and low multicollinearity (`max VIF = 2.11`). "
            "A +1 SD higher first-order review score is associated with `1.1186x` odds of 90-day repeat purchase (95% CI `[1.0340, 1.2102]`, `p = 0.0052`). "
            "Controlling for review score, category, and state, `is_late` has OR `0.8821` (95% CI `[0.6567, 1.1849]`, `p = 0.4048`), "
            "indicating that the raw delay signal overlaps with customer satisfaction ratings and category mix (`bed_bath_table` OR `1.4529` vs `computers_accessories` OR `0.6623`). "
            "Five-fold cross-validated ROC-AUC is `0.5659`, showing first-order transaction metadata has weak standalone predictive power for repeat buying.\n\n"
            "*Limitation:* Observational associations cannot establish whether improving delivery speed or reviews would causally increase retention, "
            "and Olist lacks customer demographics, email opt-in, and off-marketplace repeat behavior."
        ),
    ]
    out_path = NOTEBOOKS_DIR / "02_models.ipynb"
    nbf.write(nb, out_path)
    print(f"Wrote {out_path}")


if __name__ == "__main__":
    build()
