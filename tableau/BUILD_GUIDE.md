# Tableau Build Guide (`tableau/BUILD_GUIDE.md`)

> **100% Free Tooling & Privacy Note:**
> - **Zero Cost:** You do **not** need a paid Tableau Creator license. Download **Tableau Desktop Public Edition** (100% free) to open and build dashboards from these 4 CSV extracts, or load the same CSVs into free alternatives such as **Google Looker Studio**, **Microsoft Power BI Desktop**, or **Apache Superset** (and all 8 charts are already pre-rendered as static PNGs in [figures/](../figures/) using free Matplotlib).
> - **Public Sharing Warning:** If you publish to **Tableau Public**, your workbook and underlying extract CSVs become publicly viewable on the web. Never upload private or unmasked PII. Here, the 4 CSV extracts contain only aggregated summary metrics from public datasets (`Olist` and `Hillstrom`), with zero customer IDs or raw records.

---

## 1. Extract Files & Data Dictionary

1. **`tableau/01_cohort_retention_extract.csv`** (Source: `results/02_q3_cohort_retention.csv`)
   - `cohort_month` (string `YYYY-MM`): Month of customer's first delivered order purchase.
   - `horizon_days` (int): Follow-up window (`30`, `60`, `90`, `180`).
   - `cohort_total_n` (int): Total delivered first-time customers in cohort.
   - `is_cohort_ge_500` (bool): `TRUE` when `cohort_total_n >= 500`.
   - `n` (int): Right-censored eligible customers for that `(cohort_month, horizon_days)` cell.
   - `repeaters` (int): Count of repeating customers in window.
   - `repeat_rate` (float) / `repeat_rate_pct` (float): Repeat purchase proportion / percentage.
   - `LOW_N` (bool): `TRUE` when `n < 100`.

2. **`tableau/02_delay_vs_review_extract.csv`** (Source: `results/02_q6_delay_vs_review.csv` + `04_delay_bucket_wilson.csv`)
   - `scope` (string): `'overall_all_orders'` or `'top10_category_all_orders'`.
   - `category` (string): `'ALL'` or one of the top 10 categories.
   - `delay_bucket` (string): `'early'`, `'on time'`, `'1-3 days late'`, `'4-7 days late'`, `'8+ days late'`.
   - `n` (int), `mean_review_score` (float), `low_star_count` (int), `share_1_2_star` (float), `share_1_2_star_pct` (float), `LOW_N` (bool), `wilson_ci_low` / `wilson_ci_high` (overall only).

3. **`tableau/03_rfm_segments_extract.csv`** (Source: `results/02_q4_rfm_segments.csv`)
   - `rfm_segment` (string), `recency_band`, `monetary_band`, `n` (int), `pct_of_eligible` (float), `avg_order_value` (float), `avg_recency_days` (float), `avg_total_orders` (float), `repeaters` (int), `repeat_90d_rate_pct` (float), `LOW_N` (bool).

4. **`tableau/04_hillstrom_ab_extract.csv`** (Source: `results/06_hillstrom_*.csv`)
   - `segment` (`No E-Mail`, `Mens E-Mail`, `Womens E-Mail`), `n`, `visit_rate_pct`, `conversion_rate_pct`, `mean_spend`, `abs_diff_pp`, `ci_95_low_pp`, `ci_95_high_pp`, `relative_lift_pct`, `holm_p_value`, `incr_events_per_1000`, `diff_mean_spend`, `boot_ci_95_low`, `boot_ci_95_high`, `incr_revenue_per_1000`, `break_even_cost_per_email`.

---

## 2. Step-by-Step Build Instructions (4 Views + Executive Dashboard)

### Sheet 1: Olist Cohort Retention Heatmap
1. Connect to `01_cohort_retention_extract.csv`.
2. Drag `is_cohort_ge_500` to **Filters** -> select `True`.
3. Drag `horizon_days` (discrete) to **Columns** and `cohort_month` to **Rows**.
4. Change Mark type to **Square**; drag `AVG(repeat_rate_pct)` to **Color** (Blue-Teal sequential palette) and **Label** (`0.00%`).
5. Add `n` and `repeaters` to **Tooltip**; title: *"Cohort Retention Remains 0.4%–2.1% Across Cohorts (n >= 500)"*.

### Sheet 2: Delivery Delay vs. Review Deterioration (Simpson's Paradox Check)
1. Connect to `02_delay_vs_review_extract.csv`.
2. Drag `scope` to **Filters** (create a user parameter/filter so viewers can toggle `overall_all_orders` vs `top10_category_all_orders`).
3. Drag `delay_bucket` to **Columns** (manual sort: `early`, `on time`, `1-3 days late`, `4-7 days late`, `8+ days late`).
4. Drag `AVG(share_1_2_star_pct)` to **Rows** (or `AVG(mean_review_score)`) and `category` to **Color** / **Detail**.
5. Drag `LOW_N` to **Shape** or **Tooltip** to flag small category cells (`n < 100`).

### Sheet 3: RFM Recency x Monetary Segments
1. Connect to `03_rfm_segments_extract.csv`.
2. Drag `rfm_segment` to **Rows** (sorted descending by `repeat_90d_rate_pct`).
3. Drag `SUM(n)` and `AVG(repeat_90d_rate_pct)` side-by-side to **Columns** as two horizontal bar panels.
4. Add `avg_order_value` and `avg_total_orders` to **Tooltip** with a subtitle noting frequency is ~1 at baseline.

### Sheet 4: Hillstrom A/B Test Results (Separate Context Card!)
1. Connect to `04_hillstrom_ab_extract.csv`.
2. Drag `segment` to **Columns** (`No E-Mail`, `Womens E-Mail`, `Mens E-Mail`).
3. Drag `AVG(conversion_rate_pct)` to **Rows** (Bar chart) and add `abs_diff_pp`, `holm_p_value`, `incr_revenue_per_1000`, and `break_even_cost_per_email` to **Tooltip**.
4. Include a prominent subtitle banner: *"Hillstrom US Email Experiment (n=64,000) — Method Demonstration Only, Not Olist Data"*.

### Dashboard Assembly
- Place Sheets 1–3 on the top/left under **"Olist Observational Retention & Delivery Diagnostics"** and Sheet 4 in a visually separated panel **"Hillstrom Randomized A/B Reference"**.
- Add a global footer noting associational vs. randomized interpretation and `LOW_N` rules.
