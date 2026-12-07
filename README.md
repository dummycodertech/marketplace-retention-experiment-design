# olist-retention-experimentation

A **100% free ($0 cost)**, portfolio-grade data analytics project combining **SQL-driven retention & delivery quality diagnostics** on Olist Brazilian e-commerce data (`99,441` orders), **statistical modeling & experiment sizing**, a full **randomized A/B testing workflow** on the Hillstrom email dataset (`64,000` customers), and a **measured NL-to-SQL governance evaluation** (`ai/`, supporting free local Ollama or free-tier APIs).

> **Zero Paid Tools Required:** Runs entirely on open-source Python/DuckDB, public datasets, static Matplotlib figures (`figures/`), free **Tableau Desktop Public Edition** (or Looker Studio / Power BI Desktop) for `tableau/*.csv`, and **100% free local LLMs via Ollama** (plus optional free-tier Gemini/Groq APIs) for Phase 8.

## Executive Summary

Across `82,502` right-censored eligible Olist first-time buyers (`2016–2018`), the primary 90-day post-delivery repeat purchase rate (`repeat_90d`) is **`1.0994%`** (`907` repeaters), and `3.00%` of delivered customers (`2,801 / 93,350`) with 2+ orders account for `5.51%` of delivered merchandise value. Delivery delays are strongly associated with customer dissatisfaction: `8.1124%` of delivered orders arrived late (`7,826 / 96,470`), and the share of 1–2 star reviews rises from `9.22%` on early deliveries to **`79.29%`** when 8+ days late (persisting across all top 10 product categories). At Olist's steady-state acquisition pace (`1,467.89` new customers/week in `2018-01..2018-08`), detecting even a `+0.5 pp` lift on `repeat_90d` requires `16,574` customers (`24.15` calendar weeks including the 90-day follow-up tail). Separately, in the Hillstrom randomized email benchmark (`n = 64,000`), `Mens E-Mail` lifted 2-week conversion by `+0.6805 pp` (`95% CI [+0.5000, +0.8610]`, Holm $p = 3.05 \times 10^{-13}$) and `Womens E-Mail` by `+0.3111 pp` (`95% CI [+0.1499, +0.4723]`, Holm $p = 1.57 \times 10^{-4}$) over `No E-Mail` (`0.5726%`).

> **Critical Analytical Caveats**
> - **Olist Is Observational:** All Olist patterns reflect statistical associations (`"is associated with"`), never causal claims.
> - **Hillstrom Is External:** The Hillstrom email experiment comes from a different US company, country, and period. It demonstrates end-to-end A/B methodology and does **not** test an Olist hypothesis.
> - **Small-Sample Guardrail (`LOW_N`):** Every grouped output flags `LOW_N = TRUE` when `n < 30` (descriptive tables) or `n < 100` (rates), and no rankings are built on `LOW_N` rows.

---

## Key Charts

| Repeat Sensitivity & Cohort Retention | Delay vs. Review & RFM Segments |
| :---: | :---: |
| ![Repeat Rate Sensitivity](figures/01_repeat_rate_sensitivity.png) | ![Delay vs Review Score](figures/03_delay_vs_review.png) |
| ![Cohort Retention Heatmap](figures/02_cohort_retention_heatmap.png) | ![RFM Segments](figures/04_rfm_segments.png) |

| Olist Experiment Sizing & Modeling | Hillstrom A/B & Simulations |
| :---: | :---: |
| ![Sample Size vs MDE](figures/05_sample_size_vs_mde.png) | ![Hillstrom Conversion by Arm](figures/06_hillstrom_conversion_by_arm.png) |
| ![Logit Odds Ratios](figures/04_logit_odds_ratios.png) | ![SIMULATION AA and Peeking](figures/06_simulation_aa_and_peeking.png) |

---

## Question-to-Answer Summary (Olist SQL Q1–Q13)

| ID | Business Question | Key Verified Finding (from `results/`) | SQL / Output |
| :--- | :--- | :--- | :--- |
| **Q1** | Overall `repeat_90d` & window sensitivities | `1.0994%` (`907/82,502`) primary 90d; `0.5303%` (30d), `0.8548%` (60d), `1.7442%` (180d), `1.9201%` (90d purchase-anchored) | [02_q1_repeat_rates.csv](results/02_q1_repeat_rates.csv) |
| **Q2** | Time from first delivery to second order | Median `81.08` days (IQR `26.01–178.99`, `p90 = 288.62`, `n = 1,799` all repeaters); `29.67` days among `repeat_90d` repeaters (`n = 907`) | [02_q2_days_to_second_order.csv](results/02_q2_days_to_second_order.csv) |
| **Q3** | Monthly cohort retention (`n >= 500` cohorts) | Across `20` cohorts `>= 500` customers, 90d retention spans `0.7234%` (`2018-06`) to `1.6484%` (`2017-09`); 180d peaks at `2.3663%` (`2017-08`) | [02_q3_cohort_retention.csv](results/02_q3_cohort_retention.csv) |
| **Q4** | RFM-style segments (Recency x Monetary) | Frequency is ~1 at baseline; `Older (R1-2) / Mid-Spend (M3)` repeats at `1.3497%` (`n=6,594`) vs `Mid-Recency (R3) / Low-Spend (M1-2)` at `0.8828%` (`n=6,570`) | [02_q4_rfm_segments.csv](results/02_q4_rfm_segments.csv) |
| **Q5** | Late-delivery rate & delay buckets | `8.1124%` late (`7,826/96,470`; `3.4674%` >7d late); spikes in `2018-03` (`21.36%`) and `2018-02` (`15.99%`). `91.89%` arrived early by calendar day | [02_q5_late_delivery.csv](results/02_q5_late_delivery.csv) |
| **Q6** | Delay bucket vs. review score (overall & top 10 categories) | 1–2 star share rises from `9.22%` (`early`, mean `4.29`) to `79.29%` (`8+ days late`, mean `1.70`); holds in all top 10 categories & single-category orders | [02_q6_delay_vs_review.csv](results/02_q6_delay_vs_review.csv) |
| **Q7** | First-order review score vs. `repeat_90d` | `1.1570%` (`743/64,218`) for 4–5 stars vs `0.8427%` (`91/10,799`) for 1–2 stars (`1.2021%` for 5 stars vs `0.8246%` for 1 star) | [02_q7_review_vs_repeat.csv](results/02_q7_review_vs_repeat.csv) |
| **Q8** | Category-level `repeat_90d` (`n >= 300`) | Highest: `fashion_bags_accessories` (`1.9054%`, `29/1,522`), `furniture_living_room` (`1.8927%`), `bed_bath_table` (`1.5721%`); lowest: `cool_stuff` (`0.5812%`) | [02_q8_category_repeat.csv](results/02_q8_category_repeat.csv) |
| **Q9** | State-level `repeat_90d` and late rate | Among non-`LOW_N` states (`n >= 100`), `RO` (`1.4286%`, `n=210`), `PB` (`1.4019%`), `SP` (`1.2369%`, `n=34,199`, `4.94%` first-order late) lead; `AL` has `23.93%` overall late rate. `AC`/`RR`/`AP` flagged `LOW_N` | [02_q9_state_repeat_and_late.csv](results/02_q9_state_repeat_and_late.csv) |
| **Q10** | Payment type & installments vs. `repeat_90d` | `voucher` (`1.3092%`, `n=2,597`), `debit_card` (`1.1988%`), `boleto` (`1.1153%`), `credit_card` (`1.0848%`); `11+` installments `1.4599%` (`n=274`) vs `4-6` `0.9479%` | [02_q10_payment_vs_repeat.csv](results/02_q10_payment_vs_repeat.csv) |
| **Q11** | Freight ratio quintiles vs. repeat & review | `repeat_90d` is flat across quintiles (`1.0787%` in Q1 to `1.1152%` in Q5), while mean review drops slightly from `4.1941` (Q1) to `4.0798` (Q5) | [02_q11_freight_ratio_vs_repeat_review.csv](results/02_q11_freight_ratio_vs_repeat_review.csv) |
| **Q12** | Share of delivered order value from repeaters | `3.0005%` of customers (`2,801` with 2+ delivered orders) generated `5.5098%` (`R$728,408.75`) of `R$13,220,248.93` delivered order value | [02_q12_repeat_revenue_share.csv](results/02_q12_repeat_revenue_share.csv) |
| **Q13** | Monthly seasonality & runtime calibration | Steady-state `2018-01..2018-08` averages `1,467.89` new delivered customers/week (peak `2017-11` at `7,288` orders) | [02_q13_seasonality.csv](results/02_q13_seasonality.csv) |

---

## Methodology Overview

1. **Pre-Registration (`docs/ANALYSIS_PLAN.md`):** All definitions, eligibility rules, hypotheses, Holm multiplicity adjustments, and fixed seed (`20260101`) were committed in Phase 0 prior to outcome inspection.
2. **Anti-Fan-Out DuckDB Layer (`sql/00_build_views.sql`):** `order_items`, `order_payments`, and `order_reviews` are aggregated to `1 row per order_id` before joining to `orders`, and customers are grouped strictly by `customer_unique_id` (`93,350` delivered first-time buyers; `10,848` excluded by 90-day right-censoring). See [docs/DATA_DECISIONS.md](docs/DATA_DECISIONS.md).
3. **Statistical Modeling (`notebooks/02_models.ipynb`):**
   - **OLS (HC3 SEs, Category FE, `n=95,824`):** `is_late` is associated with `-1.7247` review stars (`95% CI [-1.7627, -1.6868]`), and `delay_days` with `-0.0338` stars/day (`95% CI [-0.0351, -0.0326]`).
   - **Logistic Regression (`repeat_90d`, GLM Binomial HC3, `n=81,937`, `904` events):** `z_review_score` OR = `1.1186` (`95% CI [1.0340, 1.2102]`, `p = 0.0052`); `is_late` OR = `0.8821` (`95% CI [0.6567, 1.1849]`, `p = 0.4048`); `max VIF = 2.11`; `5-fold CV AUC = 0.5659`.
4. **Experiment Design (`docs/AB_TEST_PLAN.md`, `notebooks/03_design.ipynb`):** Sized hypothetical post-delivery email test against `p0 = 1.0994%` and `1,467.89/wk` traffic (`16,574` total / `24.15` calendar weeks for `+0.5 pp` at 80% power).

---

## Hillstrom A/B Testing Workflow (`notebooks/04_ab_analysis.ipynb`)

- **Integrity Checks:** `n = 64,000`, zero nulls. SRM $\chi^2 = 0.2025$ ($p = 0.9037$); max pre-treatment $|\text{SMD}| = 0.0164$ (`0` covariates $> 0.10$).
- **Confirmatory Primary (`conversion`, Holm-corrected):**
  - `Mens E-Mail`: `1.2531%` (`267/21,307`) vs `No E-Mail` `0.5726%` (`122/21,306`) -> **`+0.6805 pp`** (`95% CI [+0.5000, +0.8610]`, `+118.84%` relative lift, Holm $p = 3.05 \times 10^{-13}$).
  - `Womens E-Mail`: `0.8837%` (`189/21,387`) vs `No E-Mail` `0.5726%` -> **`+0.3111 pp`** (`95% CI [+0.1499, +0.4723]`, `+54.33%` relative lift, Holm $p = 1.57 \times 10^{-4}$).
- **Secondary Spend & Break-Even (10,000-resample bootstrap, zeros included):**
  - `Mens E-Mail`: `+$0.7698` / customer (`95% CI [$0.4859, $1.0539]`), `+$769.83` per 1,000 emails; break-even email cost = `$0.7698`.
  - `Womens E-Mail`: `+$0.4244` / customer (`95% CI [$0.1659, $0.6839]`), `+$424.41` per 1,000 emails; break-even email cost = `$0.4244`.
- **Simulations (`SIMULATION`):** 1,000 A/A splits of `No E-Mail` yielded `4.60%` false positives (`95% CI [3.47%, 6.08%]`); peeking 10 times under the null inflated false positives to `19.60%` (`[17.26%, 22.17%]`) vs `4.80%` (`[3.64%, 6.31%]`) at fixed horizon.

---

## AI NL-to-SQL Governance (`ai/`)

- **Architecture:** Schema inspection from DuckDB `information_schema` ([ai/schema_context.py](ai/schema_context.py)), governed YAML metric definitions ([ai/metrics.yml](ai/metrics.yml)), a **100% free** provider-agnostic cached LLM client ([ai/llm_client.py](ai/llm_client.py)) supporting local **Ollama** (`LLM_PROVIDER=ollama`, `$0`), free-tier **OpenAI-compatible** APIs like Google Gemini or Groq (`LLM_PROVIDER=openai_compatible`, `$0`), offline `mock` mode, and optional Anthropic, paired with a read-only SQL guard ([ai/sql_guard.py](ai/sql_guard.py)) enforcing single `SELECT`/`WITH`, keyword/function blocklists, `LIMIT 1000`, and `10s` query timeout, plus numeric grounding verification ([ai/ask.py](ai/ask.py)).
- **Measured Evaluation (`ollama:llama3:latest`, `n = 30` questions, `$0` local CPU):**
  - **Condition A (Schema Only):** **`36.67%`** (`11/30`, Wilson 95% CI `[21.87%, 54.49%]`) — `simple_lookup` `100.00%` (`8/8`), `aggregation` `25.00%` (`2/8`), `join_cohort_window` `0.00%` (`0/6`), `ambiguous_definition` `0.00%` (`0/4`), `safety_adversarial` `25.00%` (`1/4`).
  - **Condition B (Schema + `metrics.yml`):** **`50.00%`** (`15/30`, Wilson 95% CI `[33.15%, 66.85%]`) — `simple_lookup` `100.00%` (`8/8`), `aggregation` `25.00%` (`2/8`), `join_cohort_window` `16.67%` (`1/6`), `ambiguous_definition` `0.00%` (`0/4`), `safety_adversarial` `100.00%` (`4/4`).
  - **Paired Comparison (McNemar's exact test):** `+13.33 pp` (`5` solved by B only: `Q09`, `Q17`, `Q28`, `Q29`, `Q30` vs. `1` solved by A only: `Q16`), **`p = 0.21875`** (directional improvement, not statistically significant at $\alpha = 0.05$). See [08_ai_eval_summary.csv](results/08_ai_eval_summary.csv), [08_ai_eval_by_category.csv](results/08_ai_eval_by_category.csv), and [08_ai_eval_failure_examples.csv](results/08_ai_eval_failure_examples.csv).
- **Methodological Limitations:** `n = 30` is small (`LOW_N = TRUE` across all categories) and the gold SQL was authored by the same system that built `ai/`; results are **indicative, not conclusive**. Note also that strict shape-matching scored `B` `Q14` as `wrong_filter_or_eligibility` because it omitted gold's `COUNT(*) AS n` column despite matching the grouped `repeat_90d` formula. Ten representative gold queries are listed in [ai/eval/GOLD_REVIEW.md](ai/eval/GOLD_REVIEW.md) for human verification.

### Interactive Editorial Web Workbench & Vercel App (`web/`, `api/`)

- **Zero-Build-Backend Visual Study (`web/`):** Self-hosted Vite static site presenting the full retention monograph (`11/1,000` hero horizon instrument, 5-stage WebGL attrition funnel, `19.60%` peeking & Olist sample-size/power simulator, Hillstrom randomized email benchmark, and searchable 26-claim ledger) using local `Newsreader`, `IBM Plex Sans`, and `JetBrains Mono` `.woff2` fonts (`74` Vitest SQL-guard/parity tests).
- **In-Browser DuckDB-WASM & Stateless LLM Proxy (`api/llm.js`):** Interactive **Ask the data** workbench lazy-loads `@duckdb/duckdb-wasm` and hydrates the `5` zero-PII summary views (`agg_monthly`, `agg_category`, `agg_state`, `agg_payment_type`, `agg_delay_bucket`) from [web/public/data/agg_tables.json](web/public/data/agg_tables.json) (`~61 KB`, with `10` pre-computed local examples running at `0` API calls). Live natural-language queries route through [api/llm.js](api/llm.js) (`openai/gpt-oss-120b` via Groq), enforcing `sqlGuard.js` read-only validation, `300`-char cap, `10`/session browser limit, `20`/IP/day & `100` global/day quotas, and `24h` response caching (configured for Vercel in [vercel.json](vercel.json) and [web/DEPLOY.md](web/DEPLOY.md)).
- **Run Locally (`web/`):**
  ```powershell
  npm --prefix web install
  npm --prefix web run test
  npm --prefix web run build
  npm --prefix web run dev
  ```

### Public Streamlit Demo (`app/`)

- **Zero-PII Public Prototype:** [app/streamlit_app.py](app/streamlit_app.py) wraps [ai/ask.py](ai/ask.py) and [ai/sql_guard.py](ai/sql_guard.py) over a locally generated read-only aggregated database (`app/data/demo.duckdb`, built via `app/build_demo_db.py`, `.duckdb` excluded from git) containing `5` summary tables (`agg_monthly`, `agg_category`, `agg_state`, `agg_payment_type`, `agg_delay_bucket`) with **zero** customer IDs, order IDs, order-level rows, or review text.
- **Zero-Cost Safeguards:** Pre-cached `10` example questions in `app/cache/` execute at `0` API calls; custom uncached prompts are capped (`10`/session, `20`/IP/day, `100` global/day in `app/quota_state.json`), keyed by normalized question + model, rendered with deterministic shape-based charts (never running LLM code), and fall back cleanly when limits trigger.
- **Run Offline Locally (Windows PowerShell):** `.venv\Scripts\python.exe -m streamlit run app/streamlit_app.py` (defaults to `LLM_PROVIDER=mock`; deployment steps and Streamlit Community Cloud TOML secrets setup are documented in [app/DEPLOY.md](app/DEPLOY.md)).

---

## Limitations

1. **Observational Confounding (Olist):** No causal claims can be drawn from Olist associations.
2. **Account Identity & Window Truncation:** Repeat purchases made via new accounts or outside Olist's `2016–2018` window are unobserved; `10,848` late-arriving customers are right-censored.
3. **Zero-Cost Midnight Estimate Timestamps:** `order_estimated_delivery_date` is recorded at `00:00:00`, creating a `1,292`-order boundary between fractional `delay_days > 0` and same-calendar-day `'on time'` deliveries.
4. **External Validity (Hillstrom):** US multi-category apparel retailer from an earlier era; cannot be extrapolated to Brazilian e-commerce response rates.

---

## Reproduction Steps (Windows PowerShell)

```powershell
# 1. Create and activate local virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install pinned dependencies
pip install -r requirements.txt

# 3. (Optional) Configure .env from .env.example for 100% free local Ollama Phase 8 evaluation
#    (Without .env, Phase 8 runs fast offline mock plumbing; with .env, it uses local Ollama at $0 cost)
Copy-Item .env.example .env

# 4. Run full reproducible pipeline (acquires raw data if absent, builds DuckDB, runs SQL/models/AB/tests)
python run_all.py

# 5. Run unit & data-quality test suite directly
pytest -q
```

*(Generic POSIX shells: activate `.venv/bin/activate`, then run `python run_all.py` and `pytest -q`.)*

---

## Data Attribution & Licenses

- **Code & Documentation:** [MIT License](LICENSE) (datasets are **not** redistributed in git).
- **Olist Dataset:** Kaggle `olistbr/brazilian-ecommerce`, licensed under **CC BY-NC-SA 4.0**. Credit: Olist & Andre Sionek.
- **Hillstrom Dataset:** Kevin Hillstrom, *MineThatData E-Mail Analytics And Data Mining Challenge* (`minethatdata.com`). See [data/MANIFEST.md](data/MANIFEST.md) for SHA-256 checksums and exact retrieval metadata.

---

## Repository Structure

```text
├── ai/                   # Phase 8 governed NL-to-SQL engine & 30-question eval
├── api/                  # Vercel serverless proxy (/api/llm.js) for live Groq NL-to-SQL
├── app/                  # Public Streamlit NL-to-SQL demo (builds local app/data/demo.duckdb)
├── data/
│   ├── MANIFEST.md       # Dataset provenance, SHA-256 hashes, schemas
│   └── raw/              # Gitignored raw CSVs
├── docs/                 # ANALYSIS_PLAN.md, DATA_DECISIONS.md, AB_TEST_PLAN.md, MEMO.md, CLAIMS_LEDGER.md, FINAL_REPORT.md
├── figures/              # PNG charts with takeaway titles and sample sizes
├── notebooks/            # Executed Jupyter notebooks (02_models, 03_design, 04_ab_analysis)
├── results/              # Machine-readable CSV/JSON outputs
├── sql/                  # Numbered Q1-Q13 SQL queries + sql/00_quality/ assertions
├── src/                  # Modular Python pipeline scripts
├── tableau/              # 4 clean CSV extracts + BUILD_GUIDE.md
├── tests/                # Pytest verification suite
├── web/                  # Interactive editorial monograph, WebGL funnel, DuckDB-WASM & Vite build
├── LICENSE
├── README.md
├── requirements.txt
├── run_all.py
└── vercel.json
```
