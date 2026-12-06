# Final Project Report (`docs/FINAL_REPORT.md`)

**Project:** `olist-retention-experimentation`  
**Completion Date:** 2026-12-06  
**Random Seed:** `20260101`  

---

## 1. What Was Built
1. **Pre-Registered Analytical Framework (Phase 0):** Directory scaffold, pinned virtual environment (`requirements.txt`), MIT code license with non-redistribution dataset notice, and pre-registered [docs/ANALYSIS_PLAN.md](ANALYSIS_PLAN.md) committed prior to outcome inspection.
2. **Data Acquisition, Provenance & Profiling (Phase 1):** Official Kaggle Olist (`9` CSVs) and MineThatData Hillstrom (`1` CSV, `64,000` rows) acquired into gitignored `data/raw/`, hashed in [data/MANIFEST.md](../data/MANIFEST.md), loaded verbatim into DuckDB (`data/olist.duckdb`), and profiled into `results/00_profile_*.csv`.
3. **Anti-Fan-Out Analytical Layer & Quality Gate (Phase 2):** [sql/00_build_views.sql](../sql/00_build_views.sql) pre-aggregates `order_items`, `order_payments`, and `order_reviews` to 1 row per `order_id` before joining, defines `customer_unique_id` first-order retention with 90-day right-censoring, and runs 7 SQL quality checks ([sql/00_quality/](../sql/00_quality/)) documented in [docs/DATA_DECISIONS.md](DATA_DECISIONS.md).
4. **SQL Analysis Q1–Q13 (Phase 3):** 13 documented `.sql` files in `sql/` executed via [src/run_sql.py](../src/run_sql.py) producing `results/02_q*.csv` (all with `n` and `LOW_N` flags) and [results/03_headline_candidates.csv](../results/03_headline_candidates.csv).
5. **Statistical Modeling (Phase 4):** [src/modeling.py](../src/modeling.py) and executed [notebooks/02_models.ipynb](../notebooks/02_models.ipynb) — category-FE OLS with HC3 robust SEs, Wilson 95% intervals for delay buckets, and GLM Binomial (`repeat_90d`) with HC3 SEs, VIFs, separation checks, and 5-fold CV ROC-AUC.
6. **Olist Experiment Sizing (Phase 5):** [src/experiment_design.py](../src/experiment_design.py), executed [notebooks/03_design.ipynb](../notebooks/03_design.ipynb), and [docs/AB_TEST_PLAN.md](AB_TEST_PLAN.md).
7. **Hillstrom A/B Analysis & Simulations (Phase 6):** [src/hillstrom_ab.py](../src/hillstrom_ab.py) and executed [notebooks/04_ab_analysis.ipynb](../notebooks/04_ab_analysis.ipynb) — SRM & covariate SMD balance checks, Holm-corrected primary `conversion` tests, 10,000-resample spend bootstrap + break-even cost, 24 exploratory subgroup tests, and 1,000-run A/A & 10-look peeking `SIMULATION` experiments.
8. **Visualization, Tableau & Executive Docs (Phase 7):** 8 matplotlib PNGs under `figures/`, 4 clean CSV extracts + [tableau/BUILD_GUIDE.md](../tableau/BUILD_GUIDE.md), [docs/MEMO.md](MEMO.md), and findings-first [README.md](../README.md).
9. **Governed NL-to-SQL & Evaluation Harness (Phase 8):** `ai/` (`schema_context.py`, `metrics.yml`, `llm_client.py`, `sql_guard.py`, `ask.py`, `ai/eval/questions.jsonl`, `ai/eval/run_eval.py`, `ai/eval/GOLD_REVIEW.md`).
10. **Verification, Reproducibility & Ledger (Phase 9):** `tests/` (`23` pytest cases), [run_all.py](../run_all.py), [results/run_metadata.json](../results/run_metadata.json), independent pure-pandas recomputation ([results/09_independent_recomputation.csv](../results/09_independent_recomputation.csv)), and [docs/CLAIMS_LEDGER.md](CLAIMS_LEDGER.md).

---

## 2. Deviations From `docs/ANALYSIS_PLAN.md`
1. **Added `kagglehub` (`requirements.txt`):** Kaggle's unauthenticated REST endpoint returned HTTP 404 without a `kaggle.json`; `kagglehub` downloaded `olistbr/brazilian-ecommerce` directly from official Kaggle without using mirrors.
2. **Q4 RFM Segment Grouping:** Grouped `NTILE(5)` Recency and Monetary quintiles into 9 (`3x3`) segments (`n >= 3,409` per segment) instead of 25 sparse cells.
3. **Phase 8 Live Evaluation & Free Providers:** Added `$0` `OllamaClient` (local) and `OpenAICompatibleClient` (free-tier Gemini/Groq) to [ai/llm_client.py](../ai/llm_client.py) and made `.env.example` default to local `ollama` (`llama3:latest`) so the project is 100% free. Full 60-call live Condition A vs. Condition B evaluation remains `NOT RUN` (4-call local CPU smoke test with `llama3:latest` ran ~45s/call, ~45 min for 60 calls).

---

## 3. Checks That Failed or Were `NOT RUN`
- **Quality Check `07_orders_have_items.sql` — `FAIL` (`775 / 99,441` raw orders):** Reported openly in [results/01_quality_assertions.csv](../results/01_quality_assertions.csv). Investigation confirmed `772` of the `775` are `canceled`, `unavailable`, or `created` orders, and `0` delivered orders lack items.
- **Phase 8 Live NL-to-SQL Accuracy (Condition A vs Condition B) — `NOT RUN`:** Full 60-call benchmark was not run to completion (CPU-bound `llama3:latest` ran ~45s/call on a 4-query smoke check). Plumbing (`60` calls), gold SQL execution (`24` queries), SQL guard (`13` attack/injection tests), disk cache, HTTP client mocks (`OllamaClient` & `OpenAICompatibleClient`), and grounding checks all passed.

---

## 4. Data-Quality Issues Found
- `raw_geolocation`: `1,000,163` rows across `19,015` unique zip prefixes (`981,148` duplicate rows — excluded from order joins).
- `raw_order_reviews`: `814` duplicate `review_id` rows across orders, `547` orders with `>1` review, and `768` orders (`646` delivered) with `0` reviews.
- `raw_orders`: `8` orders with `order_status = 'delivered'` but `NULL` delivery date; `6` non-delivered orders with non-NULL delivery dates; `166` orders with `order_delivered_carrier_date < order_purchase_timestamp`; `order_estimated_delivery_date` stored at `00:00:00` midnight causing `1,292` same-calendar-day deliveries to have `delay_days > 0`.
- `raw_products`: `610` products with `NULL` category and `2` Portuguese categories absent from the translation table (`pc_gamer`, `portateis_cozinha_e_preparadores_de_alimentos`).
- `raw_order_payments`: `1` order with zero payment rows, `3` rows with `payment_type = 'not_defined'`, `2` rows with `payment_installments = 0`.

---

## 5. Key Limitations
1. **Observational Confounding (Olist):** All Olist regression and SQL comparisons are strictly associational.
2. **Account Fragmentation & Censoring:** Returning buyers using new accounts or purchasing outside `2016–2018` are unobserved; `10,848` customers were excluded from `repeat_90d` by right-censoring.
3. **Weak Predictive Signal:** Logistic regression on first-order metadata achieved `5-fold CV AUC = 0.5659`.
4. **External Validity (Hillstrom):** Hillstrom is a US multi-category retailer from an earlier period and does not test Olist customer behavior.
5. **AI Benchmark Scope:** `n = 30` questions is small and gold SQL was authored by the system builder (10 queries listed in `ai/eval/GOLD_REVIEW.md` for human verification).

---

## 6. Eight Open Questions for You
1. Would you like to run the full 60-call Phase 8 Condition A vs. Condition B evaluation for `$0` using your local `ollama` (`llama3:latest`, ~45 min on CPU) or a free-tier Google Gemini / Groq API key (~30s via `LLM_PROVIDER=openai_compatible`)?
2. Would you like to hand-review the 10 representative gold SQL queries in `ai/eval/GOLD_REVIEW.md` and confirm the ambiguous-question policy (Q23–Q26)?
3. For Olist's `1,292` same-calendar-day deliveries after `00:00:00`, do you prefer keeping `is_late = (delay_days > 0)` (current) or switching `is_late` to calendar-day `delay_calendar_days > 0`?
4. In Phase 5, we sized the hypothetical email test against the `2018-01..2018-08` plateau (`1,467.89` new customers/week); would you like an alternative sizing table restricted to high-repeat categories (`fashion_bags_accessories`, `bed_bath_table`, `sports_leisure`)?
5. Should we add a multi-touch lifecycle proxy metric (e.g., 14-day click or `repeat_30d`) simulation to `notebooks/03_design.ipynb`?
6. For Hillstrom exploratory segments (`newbie`, `history_segment`, `channel`), are there specific subgroups you would prioritize for a follow-up confirmatory test?
7. Do you plan to build and publish the 4 Tableau views from `tableau/*.csv` using `tableau/BUILD_GUIDE.md`?
8. Would you like to target a specific industry/role focus (e.g., marketplace ops vs. growth experimentation) when tailoring your resume bullets below?

---

## 7. Resume Bullets (Strictly Ledger-Verified Values)
- Built an anti-fan-out DuckDB SQL & Python retention pipeline over `99,441` Olist orders (`82,502` right-censored eligible buyers), establishing a `1.0994%` 90-day post-delivery repeat baseline and showing with category-fixed-effects OLS (`n = 95,824`) that late deliveries are associated with `-1.7247` review stars (`95% CI [-1.7627, -1.6868]`) and a `79.29%` 1–2 star share at 8+ days late; [PLACEHOLDER: impact on stakeholder roadmap if presented internally].
- Evaluated a `64,000`-customer randomized email A/B experiment (Hillstrom) with SRM ($\chi^2$ `p = 0.9037`), covariate balance (`max |SMD| = 0.0164`), Holm-adjusted conversion tests (`+0.6805 pp` Men's email, `+0.3111 pp` Women's email), and 10,000-resample bootstrap unit economics (`+$769.83` and `+$424.41` per 1,000 emails), plus Monte Carlo simulations demonstrating 10-look peeking inflates false positives to `19.60%`; [PLACEHOLDER: production experimentation platform/stack at employer].
- Engineered a read-only NL-to-SQL analytics prototype (`ai/`) with schema introspection, governed YAML metrics, injection/DDL SQL guards (`23/23` pytest checks passing), and a 30-question Condition A/B evaluation harness (`24` gold SQL queries verified; live LLM run `[PLACEHOLDER: live accuracy % pending API key]`).
