# Experiment Design Plan: Post-Delivery Follow-Up Email on Olist Baseline (`docs/AB_TEST_PLAN.md`)

> **Hypothetical Design — No Effect Claimed:** This plan sizes and specifies a hypothetical A/B test on Olist's observed baseline (*"a follow-up email sent $N$ days after first-order delivery to first-time customers"*). All baseline rates and traffic volumes come directly from [results/02_q1_repeat_rates.csv](../results/02_q1_repeat_rates.csv), [results/02_q13_seasonality.csv](../results/02_q13_seasonality.csv), and [results/05_olist_power_sizing.csv](../results/05_olist_power_sizing.csv).

---

## 1. Objective, Primary Metric & Guardrails

- **Hypothesis (Hypothetical):** Sending a personalized post-delivery follow-up email $N$ days after first-order delivery (e.g., $N = 14$ days, ahead of the observed `81.08`-day all-repeater median time-to-second-order) increases 90-day repeat purchase compared to no follow-up email.
- **Primary Metric:** `repeat_90d` (qualifying repeat purchase within `(first_delivery_date, first_delivery_date + 90 days]`).
  - **Observed Baseline ($p_0$):** `1.0994%` (`0.010994`, `907 / 82,502` eligible customers from Q1).
- **Guardrail Metrics:**
  1. **Next-order review score** (mean `review_score` on repeat orders; ensure no drop from aggressive promo/experience mismatch).
  2. **Share of 1–2 star reviews** (on subsequent orders).
  3. **Email unsubscribe / spam complaint rate** *(Note: not observable in the Olist historical dataset, but mandatory instrumentation in a live email test).*

---

## 2. Sample Size & Runtime Sizing

- **Method:** Two-sided two-proportion z-test power calculation via `statsmodels.stats.power.NormalIndPower` and `proportion_effectsize`, $\alpha = 0.05$, 1:1 allocation.
- **Steady-State Traffic Calibration (from Q13):** We use the 8-month 2018 plateau (`2018-01` through `2018-08`), avoiding the 2017 ramp-up and Black Friday (`2017-11`) spike. Across `2018-01..2018-08`, Olist acquired `50,795` new delivered first-time customers over `34.60` weeks (`1,467.89` new customers/week).
- **Calendar Horizon Note:** Because `repeat_90d` requires a full 90-day (`12.86`-week) post-delivery observation window after the last enrolled customer receives their order, total calendar runtime equals `enrollment_weeks + 12.86 weeks`.

| MDE (abs pp) | Target $p_1$ | Relative Lift | Power | $n$ per arm | Total $n$ | Enrollment Weeks | Follow-up Tail (wks) | Total Calendar Weeks |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| +0.5 pp | 1.5994% | +45.48% | 0.80 | 8,287 | 16,574 | 11.29 | 12.86 | 24.15 |
| +0.5 pp | 1.5994% | +45.48% | 0.90 | 11,094 | 22,188 | 15.12 | 12.86 | 27.97 |
| +1.0 pp | 2.0994% | +90.96% | 0.80 | 2,410 | 4,820 | 3.28 | 12.86 | 16.14 |
| +1.0 pp | 2.0994% | +90.96% | 0.90 | 3,226 | 6,452 | 4.40 | 12.86 | 17.25 |
| +2.0 pp | 3.0994% | +181.92% | 0.80 | 759 | 1,518 | 1.03 | 12.86 | 13.89 |
| +2.0 pp | 3.0994% | +181.92% | 0.90 | 1,016 | 2,032 | 1.38 | 12.86 | 14.24 |

### Honest Feasibility Conclusion
At `1,467.89` new customers/week, **an isolated single-email test powered for a realistic lift is slow/impractical on `repeat_90d` alone**: even `+0.5 pp` requires a `+45.48%` relative lift (`24.15` calendar weeks at 80% power), whereas a modest `+0.2 pp` (`+18.2%` relative lift) would take more than a year of enrollment.
**Recommended Alternatives:**
1. **Increase expected MDE via stronger treatment:** Bundle a targeted incentive (e.g., free-shipping or first-repeat voucher) or multi-touch lifecycle sequence rather than a single plain-text reminder.
2. **Use a faster leading proxy metric alongside `repeat_90d`:** Track 14-day email click-through / site revisit or `repeat_30d` for rapid directional learning while holding out a cohort for 90-day readout.
3. **Target higher-propensity segments / pooled horizon:** Prioritize categories with higher baseline repeat (`fashion_bags_accessories`, `bed_bath_table`, `health_beauty`) or pool across a longer enrollment window if infrastructure permits.

---

## 3. Randomization, Integrity & Analysis Plan

- **Randomization Unit:** `customer_unique_id` (prevents cross-order contamination if a customer places multiple orders).
- **Allocation & Stratification:** 50/50 split between Treatment (post-delivery email) and Control (no email), stratified by **customer state group** (`SP`, `RJ`, `MG`, `RS/PR/SC`, `Other`) and **first-order value tertile** to guarantee balance across shipping-delay regions and spend tiers.
- **SRM Check:** Run a $\chi^2$ goodness-of-fit test on assigned arm counts vs. 50/50 before outcome readout; halt and investigate pipeline bugs if $p < 0.001$.
- **Stopping Rule:** Fixed horizon determined by the chosen pre-registered MDE/power row above. **No interim peeking** or early stopping for significance (see Hillstrom Phase 6 simulation for false-positive inflation under peeking).
- **Primary Analysis & Decision Rule:** Two-sided two-proportion z-test on `repeat_90d` at $\alpha = 0.05$ with 95% CI for the absolute difference; ship only if $p < 0.05$, incremental net revenue exceeds campaign/discount cost, and no guardrail metric degrades materially.
