# Executive Decision Memo: Customer Retention & Lifecycle Experimentation

**To:** Head of Marketplace Growth & Operations  
**From:** Data Analytics  
**Date:** 2026-12-06  
**Subject:** Why Olist Retention Is Low (1.0994%), Delivery Delay Risks, and How to Test Follow-Up Email Properly

---

## 1. Context & Question
Olist's marketplace relies heavily on first-time buyers: across `93,350` delivered first-time customers (`2016–2018`), `97.00%` (`90,549`) placed only one delivered order, while the `3.00%` (`2,801`) who placed two or more delivered orders generated `5.51%` (`R$728,408.75` of `R$13,220,248.93`) of delivered merchandise value. Management asked two practical questions:
1. What customer and order factors are associated with 90-day repeat purchasing and customer satisfaction on Olist?
2. If we launch a post-delivery follow-up email experiment to lift repeat purchases, how should we size, run, and evaluate it?

> **Scope & Method Note:** All Olist findings below are **observational associations** (`2016–2018` Brazilian marketplace data), not causal proof. Separately, to demonstrate end-to-end A/B test evaluation, we analyzed Kevin Hillstrom's MineThatData randomized email dataset (`n = 64,000`). **Hillstrom is a different company, country (US), and historical period**—it demonstrates our experimentation workflow and does **not** predict email lift on Olist.

---

## 2. Key Findings

### A. Olist 90-Day Repeat Buying Is Rare (1.0994%), With Wide Category & Satisfaction Gaps
- **Primary Baseline (`repeat_90d`):** Only **`1.0994%`** (`907 / 82,502`) of right-censored eligible customers placed a qualifying repeat order within 90 days after their first delivery (`0.5303%` within 30 days, `0.8548%` within 60 days, and `1.7442%` within 180 days). When anchored to first purchase instead of delivery, 90-day repeat is `1.9201%` (`1,620 / 84,371`), reflecting customers who reorder before their first package arrives.
- **Timing:** Among all post-delivery repeaters (`n = 1,799`), median time from first delivery to second order is **`81.08` days** (IQR `26.01–178.99` days); among 90-day repeaters (`n = 907`), median time is **`29.67` days**.
- **Category & Review Associations:** Among categories with `>= 300` eligible customers, `fashion_bags_accessories` (`1.9054%`, `29 / 1,522`), `furniture_living_room` (`1.8927%`), and `bed_bath_table` (`1.5721%`, `123 / 7,824`) had the highest 90-day repeat rates, compared to `0.5812%` for `cool_stuff` and `0.6917%` for `computers_accessories`. Customers giving 4–5 stars repeated at `1.1570%` (`743 / 64,218`) versus `0.8427%` (`91 / 10,799`) for 1–2 stars. In a multivariable logistic model (`n = 81,937`, `904` events), a +1 SD higher review score was associated with `1.1186x` repeat odds (`95% CI [1.0340, 1.2102]`, `p = 0.0052`), though overall predictive discrimination was modest (`5-fold CV AUC = 0.5659`).

### B. Late Deliveries Strongly Associate With Severe Review Drops
- **Late Rate:** `8.1124%` (`7,826 / 96,470`) of delivered orders arrived after the estimated timestamp (`3.4674%` arrived more than 7 days late), spiking during `2018-02` (`15.99%`) and `2018-03` (`21.36%`).
- **Review Deterioration:** Orders delivered early received 1–2 star reviews `9.22%` of the time (mean score `4.29`, `n = 88,163`), compared to `32.13%` at 1–3 days late (`n = 1,852`), `67.68%` at 4–7 days late (`n = 1,748`), and **`79.29%`** at 8+ days late (mean score `1.70`, `n = 2,781`). This pattern holds within all top 10 product categories (ruling out category-mix confounding), and a category-fixed-effects OLS estimates `-1.7247` review stars (`95% CI [-1.7627, -1.6868]`) for late orders.

### C. Why an Isolated Olist Email Test Needs Careful Sizing (and What Hillstrom Demonstrates)
- **Olist Runtime Reality:** At Olist's `2018-01..2018-08` steady-state acquisition rate (`1,467.89` new delivered customers/week), detecting even a `+0.5` percentage point lift (`+45.48%` relative lift over `1.0994%`) at 80% power requires **`16,574` total customers** (`11.29` weeks enrollment + `12.86` weeks 90-day follow-up = **`24.15` calendar weeks**, or `27.97` weeks at 90% power). Smaller, more typical single-email lifts would require even larger samples and longer timelines.
- **Hillstrom A/B Methodology Benchmark (`n = 64,000`):** Clean randomization passed SRM (`p = 0.9037`) and covariate balance (`max |SMD| = 0.0164`). Both `Mens E-Mail` (`1.2531%`, `+0.6805 pp`, `95% CI [+0.5000, +0.8610]`, Holm $p = 3.05 \times 10^{-13}$) and `Womens E-Mail` (`0.8837%`, `+0.3111 pp`, `95% CI [+0.1499, +0.4723]`, Holm $p = 1.57 \times 10^{-4}$) beat `No E-Mail` (`0.5726%`), generating `+$769.83` (`95% CI [$485.93, $1,053.86]`) and `+$424.41` (`95% CI [$165.95, $683.87]`) incremental revenue per 1,000 emails. Our `SIMULATION` also showed that peeking 10 times during an A/B test inflates false positives from `4.80%` to **`19.60%`**.

---

## 3. Recommendations
1. **Fix Delivery Reliability Before Scaling Retention Emails to Late Buyers:** Exclude or route recently late buyers (`delay_days > 0`) to a service-recovery flow rather than a generic promotional follow-up, given the `79.29%` low-star rate on orders 8+ days late.
2. **Do Not Run an Underpowered Single-Email Test on Olist `repeat_90d` Alone:** Either bundle a substantive incentive (targeting a `>= +0.5 pp` lift over `24.15` calendar weeks), pair `repeat_90d` with a fast leading proxy (`14-day visit` or `repeat_30d`), or pilot first in higher-repeat categories (`fashion_bags_accessories`, `bed_bath_table`, `sports_leisure`).
3. **Enforce Pre-Registered Fixed-Horizon A/B Governance:** Require SRM checks, covariate balance checks, Holm multiplicity correction when testing multiple email creatives, and **no interim peeking** before making a ship decision.

---

## 4. Risks & What Would Change This Recommendation
- **Risks:** (1) Customer-ID fragmentation in Olist—if returning shoppers create new accounts (`customer_unique_id` changes), true repeat rates are understated; (2) Olist lacks email opt-in and unsubscribe tracking, which must be instrumented before any live test; (3) Hillstrom's 2-week conversion lift may reflect short-term pull-forward rather than incremental annual LTV.
- **What Would Change the Recommendation:** If Olist's true weekly eligible traffic is significantly higher than `1,467.89/week` (e.g., after recent growth) or if a bundled voucher campaign can plausibly deliver `>= +1.0 pp` lift (`16.14` total calendar weeks at 80% power), a single-horizon `repeat_90d` experiment becomes operationally fast enough to run directly.
