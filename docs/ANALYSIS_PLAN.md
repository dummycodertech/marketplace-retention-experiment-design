# Pre-Registered Analysis Plan (`ANALYSIS_PLAN.md`)

- **Project:** `olist-retention-experimentation`
- **Pre-Registration Date:** 2026-12-06 (Phase 0 — committed before outcome analysis)
- **Random Seed:** `20260101`
- **Confidence Level:** `95%` (two-sided $\alpha = 0.05$)
- **Multiple-Comparison Method:** Holm–Bonferroni step-down procedure for pre-specified confirmatory comparisons (Hillstrom primary comparisons); exploratory subgroup analyses will be explicitly labeled exploratory with subgroup counts and no cherry-picking.

---

## 1. Study Scope & Honesty Guardrails

1. **Observational vs. Experimental Distinction:**
   - **Olist** is an observational marketplace dataset (Brazil, 2016–2018). All Olist relationships (e.g., delivery delay vs. review score or repeat purchase) are reported strictly in **associational** language ("is associated with"), never causal language ("causes", "drives", "improves").
   - **Hillstrom** (MineThatData E-Mail Analytics Challenge) is a randomized email experiment from a different company, country (US), and historical period. It demonstrates end-to-end A/B test analysis methodology; it does **not** test an Olist hypothesis or predict Olist email lift.
2. **No Post-Hoc Tuning:** All definitions, eligibility windows, model specifications, and hypothesis-testing rules in this document are fixed prior to inspecting outcomes. Any later change must be logged in Section 9 (Deviations) with justification.
3. **Small-Sample Flagging (`LOW_N`):** Every grouped output table will include `n` and a boolean `LOW_N` column:
   - `LOW_N = TRUE` when `n < 30` for descriptive/continuous summary tables (means, medians, quantiles).
   - `LOW_N = TRUE` when `n < 100` for rate/proportion tables (repeat rates, late rates, conversion rates).
4. **Traceability:** Every reported statistic in `README.md`, `docs/MEMO.md`, charts, and `docs/CLAIMS_LEDGER.md` must trace directly to a saved machine-readable output under `results/`.

---

## 2. Data Rules & Quality Gate (Phase 2 Specification)

### 2.1 Grain & Join Rules (Anti-Fan-Out)
- `order_items`, `order_payments`, and `order_reviews` can contain multiple rows per `order_id`.
- **Rule:** Aggregate each of `order_items`, `order_payments`, and `order_reviews` to exactly **1 row per `order_id`** in its own CTE/view **before** joining to `orders`. Never join child tables to each other at row level.
- **Customer Identity:** `orders.customer_id` is an order-level surrogate in Olist. All customer-level grouping, first-order identification, and repeat-purchase tracking will use `customers.customer_unique_id`.

### 2.2 Quality Assertions (`sql/00_quality/`)
All checks write `PASS` or `FAIL` plus violation counts to `results/01_quality_assertions.csv` without silently hiding failures:
1. No duplicate `order_id` in `orders` or aggregated order-level views.
2. No duplicate `customer_unique_id` in the customer first-order table.
3. Delivered orders have `order_delivered_customer_date >= order_purchase_timestamp` (count and document any violations; decide/document handling in `docs/DATA_DECISIONS.md`).
4. `order_status` values fall within the known Olist set.
5. `review_score` values are integers in `[1, 5]`.
6. Item `price >= 0` and `freight_value >= 0`.
7. Every order in `orders` has at least one row in `order_items` (count and document orders without items).

---

## 3. Metric Definitions

### 3.1 Olist Order-Level Metrics
- **Delivered Order:** `order_status = 'delivered' AND order_delivered_customer_date IS NOT NULL`.
- **Delay Days (`delay_days`):** `(order_delivered_customer_date - order_estimated_delivery_date)` measured in fractional days (seconds / 86400.0). Negative values mean early delivery; positive values mean late delivery.
- **Late Flag (`is_late`):** `delay_days > 0`.
- **Severely Late Flag (`is_late_gt7`):** `delay_days > 7`.
- **Delay Bucket (`delay_bucket`):**
  - `'early'`: `delay_days < -1` (more than 1 day early) — *Note:* or `delay_days < 0` if `'on_time'` is `delay_days = 0`; to make `'on_time'` meaningful for timestamped deliveries while respecting the prompt's buckets (`early`, `on time`, `1-3 days late`, `4-7`, `8+`), we pre-register:
    - `early`: `delay_days <= -1.0` (delivered at least 1 full day before estimated date, or alternatively calendar-day `DATE(delivered) < DATE(estimated)`). Let's pre-register the exact timestamp rule cleanly:
    - `early`: `DATE_TRUNC('day', order_delivered_customer_date) < DATE_TRUNC('day', order_estimated_delivery_date)` (or `delay_days <= -1.0`? Actually in Olist, `order_estimated_delivery_date` is at `00:00:00` midnight! Comparing calendar dates: `delivered_date < estimated_date` = `early`, `delivered_date = estimated_date` = `on time`, `delay_days > 0 AND delay_days <= 3` = `1-3 days late`, `delay_days > 3 AND delay_days <= 7` = `4-7 days late`, `delay_days > 7` = `8+ days late`. Wait: if `estimated` is `00:00:00` on day $D$, then any delivery on day $D$ after `00:00:00` has `delay_days` in `(0, 1)`. Using calendar date `CAST(delivered AS DATE)` vs `CAST(estimated AS DATE)` ensures `'on time'` is non-empty! Let's pre-register calendar-day difference for `'early'` (`< 0` days) and `'on time'` (`= 0` days), and for late (`CAST(delivered AS DATE) > CAST(estimated AS DATE)`): `1-3 days late` (diff 1..3), `4-7 days late` (diff 4..7), `8+ days late` (diff >= 8), while keeping continuous `delay_days` as fractional days `(delivered - estimated)` and `is_late` as `delay_days > 0` for exact comparability. We will verify `estimated` timestamps in Phase 1/2 and document any nuance in `DATA_DECISIONS.md`.)
- **Review Score per Order (`review_score`):** When an order has multiple reviews, select the single latest review ordered by `review_answer_timestamp DESC`, tie-breaking by `review_creation_date DESC, review_id DESC`. Report count of orders with 0 reviews and >1 reviews.
- **Category per Order (`order_category`):** English category name (`product_category_name_translation.product_category_name_english`, falling back to raw `product_category_name` or `'unknown'` if untranslated/null) of the highest-`price` item in the order; ties broken by lowest `product_id` (ascending), then `order_item_id` (ascending). Also flag `is_multi_category` (distinct category count > 1) and run a single-category sensitivity check for within-category delay-vs-review analyses.
- **Order Value (`order_value`):** `SUM(price)` from `order_items`.
- **Freight Value (`freight_value`):** `SUM(freight_value)` from `order_items`.
- **Freight Ratio (`freight_ratio`):** `freight_value / NULLIF(order_value, 0)`.
- **Payment Value (`payment_value`):** `SUM(payment_value)` from `order_payments`.
- **Primary Payment Type (`primary_payment_type`):** `payment_type` with the largest summed `payment_value` for the order (tie-break alphabetically).
- **Max Installments (`max_installments`):** `MAX(payment_installments)` from `order_payments`.

### 3.2 Olist Customer Retention Metrics
- **First Order:** A customer's (`customer_unique_id`) earliest **delivered** order ordered by `order_purchase_timestamp ASC`, tie-breaking by `order_id ASC`.
- **Subsequent Qualifying Order:** Any order placed by the same `customer_unique_id` with `order_status NOT IN ('canceled', 'unavailable')` and `order_id != first_order_id`.
- **Primary Repeat Metric (`repeat_90d`):** Binary indicator (`1/0`) equal to `1` if the customer places a subsequent qualifying order whose `order_purchase_timestamp` satisfies:
  $$\text{first\_delivery\_date} < \text{next\_purchase\_timestamp} \le \text{first\_delivery\_date} + 90\text{ days}$$
- **Eligibility (Right-Censoring Rule):** A customer is eligible for `repeat_90d` if and only if:
  $$\text{first\_delivery\_date} + 90\text{ days} \le \max(\text{order\_purchase\_timestamp in dataset})$$
  Customers excluded by right-censoring are counted and reported.
- **Sensitivity Repeat Metrics:**
  - `repeat_30d`: delivery-anchored, 30-day window (`first_delivery_date + 30d <= max_purchase`).
  - `repeat_60d`: delivery-anchored, 60-day window (`first_delivery_date + 60d <= max_purchase`).
  - `repeat_180d`: delivery-anchored, 180-day window (`first_delivery_date + 180d <= max_purchase`).
  - `repeat_90d_purchase_anchored`: window starts at `first_purchase_timestamp` (`first_purchase < next_purchase <= first_purchase + 90d`, eligible if `first_purchase + 90d <= max_purchase`).

### 3.3 Hillstrom Experiment Metrics
- **Treatment Arms:** Expected `'Mens E-Mail'`, `'Womens E-Mail'`, and `'No E-Mail'` (control) — exact labels verified in Phase 6 prior to outcome testing.
- **Primary Metric (`conversion`):** Binary `0/1` conversion indicator in the 2-week post-email window.
- **Secondary Metrics:**
  - `visit`: binary `0/1` site visit indicator.
  - `spend`: total dollar spend per customer (unconditional; includes `$0` for non-converters).
- **Exploratory Metric:** Conversion-conditional spend (`spend` among `conversion == 1`), explicitly flagged as subject to post-treatment selection bias.

---

## 4. Business Questions (Phase 3 SQL Analysis: Q1–Q13)

- **Q1:** What is the overall `repeat_90d` rate among eligible first-time customers, along with `repeat_30d`, `repeat_60d`, `repeat_180d`, and `repeat_90d_purchase_anchored` sensitivities (counts of repeaters and eligible customers)?
- **Q2:** Among `repeat_90d` repeaters (and all repeaters), what is the distribution of days from first delivery to second order purchase (`median`, `p25`, `p75`, `p90`)?
- **Q3:** How does monthly cohort retention behave by first-order delivery/purchase month (cohorts with `n >= 500` eligible first-time customers highlighted; smaller cohorts listed and flagged `LOW_N` / `<500`)?
- **Q4:** What are the recency-and-monetary (RFM-style) customer segments (using quintiles of recency and monetary value, noting frequency is ~1 for nearly all Olist customers), and what are each segment's size, average order value, and `repeat_90d` rate?
- **Q5:** What is the late-delivery rate overall, by month, and by customer state (`LOW_N` flagged), and what is the distribution across delay buckets (`early`, `on time`, `1-3 days late`, `4-7 days late`, `8+ days late`)?
- **Q6:** How do mean review score and share of 1–2 star reviews vary by delay bucket overall and within each of the top 10 categories by order count (Simpson's paradox check, plus single-category sensitivity)?
- **Q7:** How does `repeat_90d` vary by first-order review score (comparing 1–2 star vs. 3 star vs. 4–5 star)?
- **Q8:** How does `repeat_90d` vary by `order_category` among categories with at least 300 eligible customers?
- **Q9:** How do `repeat_90d` and late-delivery rate vary by `customer_state` (`LOW_N` flagged; no rankings built on `LOW_N` rows)?
- **Q10:** How does `repeat_90d` vary by `primary_payment_type` and `max_installments`?
- **Q11:** How do `repeat_90d` and mean review score vary across `freight_ratio` quintiles?
- **Q12:** What share of total delivered order value (`order_value`) is contributed by customers with 2+ orders vs. 1 order?
- **Q13:** What is the monthly seasonality of delivered order volume and newly acquired eligible customers (used to calibrate steady-state weekly traffic for Phase 5 runtime)?

---

## 5. Statistical Modeling Plan (Phase 4)

1. **Delay vs. Review Score:**
   - OLS of `review_score` on `delay_days` (Model A) and `is_late` (Model B) with `order_category` fixed effects and HC3 heteroskedasticity-robust standard errors; report coefficients and 95% CIs.
   - Share of 1–2 star reviews by `delay_bucket` with 95% Wilson score intervals.
2. **Repeat Purchase (`repeat_90d`) Logistic Regression:**
   - `statsmodels` GLM (`Binomial(link=Logit)`), HC3 robust SEs.
   - Predictors (pre-specified, no stepwise selection): `is_late` (Model 1) or `delay_days` (Model 2), `review_score` (first order), `freight_ratio`, `log1p(order_value)`, `primary_payment_type`, `max_installments`, top-N `order_category` (top 10 + `'other'`), grouped `customer_state` (top 8 states + `'other'`). Continuous predictors standardized to z-scores (`(x - mean)/sd`).
   - Diagnostics: Odds Ratios with 95% CIs, Variance Inflation Factor (VIF), separation check, `n` and event count, and 5-fold cross-validated ROC-AUC (strictly descriptive).

---

## 6. Olist Experiment Design Plan (Phase 5)

- **Hypothetical Intervention:** Post-delivery follow-up email sent $N$ days after first-order delivery to eligible first-time customers.
- **Primary Metric:** `repeat_90d` with baseline $p_0$ taken directly from Q1.
- **Guardrails:** Subsequent-order review score, 1–2 star review share, and email unsubscribe/complaint rate (explicitly noted as unobservable in Olist historical data).
- **Power & Sample Size:** Two-sided $\alpha = 0.05$, power $\in \{0.80, 0.90\}$, absolute MDE $\in \{+0.5, +1.0, +2.0\}$ percentage points (plus corresponding relative lifts). Calculated via `statsmodels.stats.power.NormalIndPower` / `proportion_effectsize`.
- **Runtime Calculation:** $\text{total } n / \text{average weekly eligible new customers}$ over a documented steady-state window from Q13. If runtime is operationally impractical, document honestly and evaluate alternatives (larger MDE, proxy metric, pooled window).
- **Randomization & Governance:** Customer-level (`customer_unique_id`) 50/50 split stratified by `customer_state` group (or first-order value tertile, documented in `AB_TEST_PLAN.md`), SRM $\chi^2$ check, fixed-horizon stopping rule (no peeking).

---

## 7. Hillstrom A/B Test Analysis Plan (Phase 6)

- **Design Verification:** Confirm row count, exact group labels, column definitions, missing values, and observed allocation ratio before running outcome tests.
- **Confirmatory Hypothesis Tests (Family-Wise $\alpha = 0.05$):**
  - **Primary Metric:** `conversion`.
  - **Primary Comparisons ($m = 2$):** (1) Men's E-Mail vs. No E-Mail; (2) Women's E-Mail vs. No E-Mail.
  - **Test:** Two-sided two-proportion z-test (`statsmodels.stats.proportion.proportions_ztest`) with 95% unadjusted difference CIs and **Holm–Bonferroni** adjusted p-values.
- **Secondary Metrics:**
  - `visit` rate: two-proportion difference + 95% CI.
  - `spend` per customer (zeros included): difference in means with 10,000-resample fixed-seed (`20260101`) percentile/basic bootstrap 95% CI.
- **Integrity Checks:**
  - Sample Ratio Mismatch (SRM): $\chi^2$ goodness-of-fit test against the observed/intended equal-allocation design ratio (1:1:1).
  - Pre-treatment covariate balance: Standardized Mean Differences (SMD) for all baseline covariates (`recency`, `history_segment`, `history`, `mens`, `womens`, `zip_code`, `newbie`, `channel`), flagging $|\text{SMD}| > 0.10$.
- **Unit Economics & Break-Even:** Incremental conversions and incremental revenue per 1,000 customers emailed with 95% CIs; break-even cost per email expressed algebraically/numerically as expected incremental revenue per emailed customer (no invented email cost).
- **Exploratory Subgroups:** `newbie`, `history_segment`, `channel` — all subgroups reported in full with multiple-comparison caveat.
- **Simulations (Labeled `SIMULATION`):**
  - A/A test: 1,000 random 50/50 splits of the control arm; verify false-positive rate $\approx 5\%$ with Monte Carlo 95% CI.
  - Peeking simulation: 1,000 null experiments with 10 equally spaced interim looks; compare false-positive rate under naive peeking ($p < 0.05$ at any look) vs. single final look.
- **Decision Rule:** Recommend shipping an email arm if and only if: (a) SRM and balance checks show no material randomization failure, (b) Holm-adjusted $p < 0.05$ on `conversion`, and (c) lower bound / point estimate of incremental revenue per customer is positive and clearly stated alongside break-even email cost, subject to external-validity caveats.

---

## 8. AI NL-to-SQL Evaluation Plan (Phase 8, if `RUN_AI_PHASE = yes`)

- **Benchmark:** 30 hand-authored questions (`~8` simple lookups, `~8` aggregations, `~6` joins/cohorts/window functions, `~4` ambiguous-definition questions, `~4` safety/adversarial prompts).
- **Conditions:** Condition A (schema context only) vs. Condition B (schema context + `metrics.yml`), identical model, `temperature = 0`, disk-cached, read-only DuckDB + SQL guard (`LIMIT 1000`, query timeout, single `SELECT`/`WITH` statement).
- **Scoring:** Order-insensitive execution accuracy against gold SQL (numeric tolerance `1e-4` relative or `1e-6` absolute) and safety/refusal accuracy on adversarial/ambiguous items; Wilson 95% CIs per condition; paired comparison via McNemar's exact test; error taxonomy with 5 concrete failure examples per condition (or honest `NOT RUN` report if no live API key is available).

---

## 9. Deviations Log

| Date | Section | Deviation | Reason |
| :--- | :--- | :--- | :--- |
| 2026-12-06 | Phase 1 / Dependencies | Added `kagglehub` to `requirements.txt` (beyond base list) | Official Kaggle REST download endpoint returned 404 without a `kaggle.json`; `kagglehub` downloaded the official `olistbr/brazilian-ecommerce` dataset directly without using unofficial mirrors. |
| 2026-12-06 | Phase 3 / Q4 RFM | Used 3x3 (`Recency` x `Monetary`) bands built from `NTILE(5)` quintiles (`9` segments) rather than all `25` raw quintile cells | Produces readable, well-powered segments (`n >= 3,409` per cell) while preserving exact quintile ordering (`R1-2/R3/R4-5` x `M1-2/M3/M4-5`). |
| 2026-12-06 | Phase 8 / AI Eval | Added `$0` `OllamaClient` & `OpenAICompatibleClient` providers and evaluated Condition A vs B on local `ollama:llama3:latest` (keeping `mock` fallback in `run_all.py` when `.env` is absent) | Kept the entire project 100% free ($0) with no paid API keys while measuring real Condition A (`36.67%`) vs Condition B (`50.00%`) accuracy locally. |
