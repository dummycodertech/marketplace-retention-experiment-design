> Moved from the original top-level [README.md](../README.md) with relative paths updated for `docs/`, and updated to match the dark interactive web app, 1,000-dot panel, and current build-check counts.

# Olist Retention, Experimentation & Governed NL-to-SQL

> End-to-end marketplace retention diagnosis, experiment sizing, randomized A/B benchmark, governed NL-to-SQL engine, and interactive DuckDB-WASM research monograph — running cleanly on open-source tooling and free-tier inference.

[![Python 3.13.5](https://img.shields.io/badge/Python-3.13.5-3776AB?logo=python&logoColor=white)](../requirements.txt)
[![DuckDB 2.0.1](https://img.shields.io/badge/DuckDB-2.0.1-FFF000?logo=duckdb&logoColor=black)](../requirements.txt)
[![DuckDB-WASM 1.33.1](https://img.shields.io/badge/DuckDB--WASM-1.33.1--dev57-FFF000?logo=webassembly&logoColor=black)](../web/package.json)
[![Vite 6.2.0](https://img.shields.io/badge/Vite-6.2.0-646CFF?logo=vite&logoColor=white)](../web/package.json)
[![Vitest 5.1.2](https://img.shields.io/badge/Vitest-5.1.2-6E9F18?logo=vitest&logoColor=white)](../web/package.json)
[![License: MIT (Code)](https://img.shields.io/badge/License-MIT_(Code_Only)-green.svg)](../LICENSE)
[![Live Demo: Vercel](https://img.shields.io/badge/Live_Demo-Vercel-000000?logo=vercel&logoColor=white)](https://olist-retention-study.vercel.app)

**Quick Links:** [Live Web Monograph](https://olist-retention-study.vercel.app) · [Executive Memo](MEMO.md) · [Final Report](FINAL_REPORT.md) · [Claims Ledger](CLAIMS_LEDGER.md) · [Analysis Plan](ANALYSIS_PLAN.md) · [Deploy Guide](../web/DEPLOY.md)

This repository investigates a structural retention bottleneck in Brazilian e-commerce: across **82,502** right-censored eligible Olist buyers, only **1.0994%** (**907** customers) purchase again within 90 days of first delivery. It pairs a pre-registered 9-phase Python/DuckDB analytics, econometric modeling, and experiment-sizing pipeline with a randomized external A/B benchmark (`n = 64,000`), a governed Python NL-to-SQL evaluation harness (`n = 30`), and an interactive Vite + WebGL + in-browser DuckDB-WASM study deployed on Vercel (`GET /api/llm` verified `200 OK` with `live_enabled: true`).

| Hero (`11 in 1,000`) | How I Counted Funnel (`82,502` Eligible) |
| :---: | :---: |
| ![Olist Web Hero](../web/screenshots/hero-1440.png) | ![Olist Web Funnel](../web/screenshots/funnel-1440.png) |

| Hillstrom Email Example (`Purchase rate`) | Ask the Data (`EX01`) |
| :---: | :---: |
| ![Hillstrom Email Example](../web/screenshots/ab-1440.png) | ![Ask the Data Workbench](../web/screenshots/ask-1440.png) |

*(Note: All four `1440px` screenshots above were captured from the dark interactive redesign with the sticky 1,000-dot panel on wide screens.)*

---

## 📋 Project at a Glance

| Dimension | Fact |
| :--- | :--- |
| **Problem** | Raw marketplace order logs distort repeat buying without `customer_unique_id` deduplication, child-table anti-fan-out aggregation, and right-censoring; ungrounded LLM SQL generators similarly confuse denominators or permit unsafe queries. |
| **Solution** | Canonical DuckDB SQL views (`sql/`), HC3 OLS & Logistic regressions (`src/`), sample-size & peeking simulators (`src/`, `web/`), plus read-only SQL-guarded NL-to-SQL in Python (`ai/`) and browser DuckDB-WASM + Vercel (`web/`, `api/llm.js`). |
| **Target User** | Growth/product data scientists sizing retention experiments, analytics engineers designing governed semantic layers, and engineers reviewing end-to-end statistical and AI rigor. |
| **Project Type** | Reproducible analytics & experimentation pipeline + evaluated NL-to-SQL governance system + interactive DuckDB-WASM web application. |
| **Status** | All 9 pipeline phases (`28` pytest cases locally) and `web/` (`77` Vitest tests, verified static build, `.github/workflows/ci.yml`) configured and verified. |
| **Deployment** | Live Vercel static bundle (`web/dist`) + serverless Node proxy (`api/llm.js`) at [olist-retention-study.vercel.app](https://olist-retention-study.vercel.app) (`GET /api/llm` returned HTTP `200 OK`, `"live_enabled":true`). |
| **Tech Stack** | Python `3.13.5`, DuckDB `2.0.1`, pandas `3.1.2`, statsmodels `0.15.0`, Vite `6.2.0`, `@duckdb/duckdb-wasm` `1.33.1-dev57.0`, OGL `1.0.11`, GSAP `3.15.1`, Groq API (`openai/gpt-oss-120b`), Ollama (`llama3:latest`). |
| **Role & Scope** | Solo end-to-end engineering (`Yagas Vashist` per [`web/src/config.json`](../web/src/config.json)): data architecture, statistical modeling, AI guardrails/evals, WebGL/SVG frontend, and serverless deployment. |
| **Date Range** | `2026-12-06` (`e071963`, Phase 0 plan) to `2026-12-07` (funnel rebuild, web deployment, and CI hygiene) per Git history. |
| **Key Measured Results** | Olist `repeat_90d = 1.0994%` (`907 / 82,502`); `+0.5 pp` MDE requires `16,574` buyers (`24.15` wks); peeking inflates null false alarms from `4.80%` to `19.60%` (`1,000` trials); Hillstrom Mens `+0.6805 pp` (Holm `p = 3.05e-13`); NL-to-SQL `36.67%` (schema only) vs `50.00%` (`+ metrics.yml`, `n = 30`, McNemar `p = 0.21875`). |
| **Repo & Docs** | [GitHub Repository](https://github.com/dummycodertech/marketplace-retention-experiment-design) · [DATA_DECISIONS.md](DATA_DECISIONS.md) · [AB_TEST_PLAN.md](AB_TEST_PLAN.md) · [GOLD_REVIEW.md](../ai/eval/GOLD_REVIEW.md) |

---

## 📑 Table of Contents

- [Overview](#-overview)
- [Architecture](#-architecture)
- [Tech Stack](#-tech-stack)
- [Design Decisions & Trade-offs](#-design-decisions--trade-offs)
- [Data & Models](#-data--models)
- [Evaluation & Results](#-evaluation--results)
- [Testing & Quality](#-testing--quality)
- [Security, Privacy & Reliability](#-security-privacy--reliability)
- [Getting Started](#-getting-started)
- [Usage](#-usage)
- [Configuration](#-configuration)
- [Project Structure](#-project-structure)
- [Deployment](#-deployment)
- [Performance & Cost](#-performance--cost)
- [Roadmap & Future Scope](#-roadmap--future-scope)
- [FAQ / How It Works in Plain English](#-faq--how-it-works-in-plain-english)
- [Resume & Interview Kit](#-resume--interview-kit)
- [Structured Context Block](#-structured-context-block)
- [References, Acknowledgements, License & Author](#-references-acknowledgements-license--author)

---

## 🔍 Overview

### The Problem
1. **Fan-Out & Censoring Traps in Marketplace Data:** In the Olist dataset (`99,441` orders), `order_items` (`112,650` rows), `order_payments` (`103,886` rows), and `order_reviews` (`99,224` rows) are many-to-one against `orders`, `customer_id` is per-order rather than per-person, and `order_estimated_delivery_date` is recorded at `00:00:00` midnight. Naive joins duplicate order values and review weights, while counting recent buyers lacking 90 days of follow-up artificially deflates retention.
2. **Under-Powered Experimentation & Peeking Inflation:** Launching a retention test without runtime sizing or sequential discipline leads either to under-powered multi-month stalls or false positives from stopping on interim `p < 0.05` spikes.
3. **Ungoverned Natural-Language SQL:** LLMs querying schemas without semantic metric governance frequently invent wrong denominators or emit unrestricted SQL.

### The Solution
1. **Pre-Registered Analytical & Quality Pipeline (`sql/`, `src/`):** Aggregates child tables to 1 row per `order_id` prior to joining, deduplicates buyers strictly by `customer_unique_id`, isolates `10,848` right-censored first-time buyers, logs 7 explicit SQL quality assertions, and verifies 8 headline metrics via independent pure-pandas recomputation.
2. **Statistical Modeling & External Randomized Benchmark (`notebooks/`, `src/`):** Quantifies observational Olist associations via category-FE OLS (`HC3` SEs) and Binomial GLM (`HC3` SEs, VIFs, 5-fold CV ROC-AUC), sizes hypothetical Olist tests via `NormalIndPower`, and demonstrates full A/B verification (SRM, covariate SMD balance, Holm adjustment, 10,000-resample spend bootstrap, and 1,000-run A/A & peeking simulations) on the Hillstrom email benchmark.
3. **Governed NL-to-SQL & Zero-PII Web Workbench (`ai/`, `api/`, `web/`):** Pairs a strict SQL guard (tested across `71` Python/JS parity fixtures) and YAML metric definitions (`ai/metrics.yml`) with an interactive Vite monograph running `@duckdb/duckdb-wasm` in a Web Worker and a quota-capped Groq serverless proxy (`api/llm.js`).

### Key Features

| Feature | What It Does | Where It Lives |
| :--- | :--- | :--- |
| **Anti-Fan-Out DuckDB Layer** | Pre-aggregates items, payments, and reviews to 1 row/`order_id`; tracks buyer eligibility windows (`30d`/`60d`/`90d`/`180d`) | [`sql/00_build_views.sql`](../sql/00_build_views.sql), [`src/build_views_and_quality.py`](../src/build_views_and_quality.py) |
| **Q1–Q13 Diagnostic SQL Suite** | Computes retention horizons, time-to-repeat quantiles, cohorts, RFM (`3x3`), late delivery, review associations, categories, states, payments, freight quintiles, and revenue concentration | [`sql/01_q1_repeat_rates.sql`](../sql/01_q1_repeat_rates.sql) – [`sql/13_q13_seasonality.sql`](../sql/13_q13_seasonality.sql), [`src/run_sql.py`](../src/run_sql.py) |
| **Econometric & Power Engine** | Fits HC3 OLS & Binomial GLM with VIF/CV-AUC checks; computes two-proportion sample sizes and calendar runtimes | [`src/modeling.py`](../src/modeling.py), [`src/experiment_design.py`](../src/experiment_design.py) |
| **Hillstrom A/B + Peeking Simulator** | Runs SRM (`χ²`), 18 covariate SMDs, Holm primary tests, 10k spend bootstraps, 1,000 A/A trials, and 10-look peeking simulations | [`src/hillstrom_ab.py`](../src/hillstrom_ab.py), [`web/src/components/peekingSim.js`](../web/src/components/peekingSim.js) |
| **Governed NL-to-SQL (Python CLI + Eval)** | Builds schema + `metrics.yml` prompts, validates single `SELECT`/`WITH` (`LIMIT <= 1000`), runs 10s timed read-only DuckDB, checks numeric grounding, benchmarks 30 Qs | [`ai/ask.py`](../ai/ask.py), [`ai/sql_guard.py`](../ai/sql_guard.py), [`ai/eval/run_eval.py`](../ai/eval/run_eval.py) |
| **Interactive Dark Study & 1,000-Dot Panel** | Unified dark theme (`#090A0C` / `#111214` / `#191B1F`) with single color meaning (orange `#FF4426` = finding/value, yellow `#E5FF3B` = choice/clickable, grey `#9E9687` = comparison), live `.say` sentences, shared `0%–2%` window scale, 4 Clue cards, Email rate/spend toggle, `"What I would do next"`, and a sticky 1,000-dot SVG panel (`>= 1200px`) synced to the visible chart | [`web/src/styles/dark-redesign.css`](../web/src/styles/dark-redesign.css), [`web/src/components/dotMatrixPanel.js`](../web/src/components/dotMatrixPanel.js), [`web/src/components/studyInteractions.js`](../web/src/components/studyInteractions.js) |
| **Deterministic 5-Stage WebGL Funnel** | Scrubs 1,000 Hamilton-allocated matte spheres across 5 attrition stages inside `100svh` with aligned SVG leaders, `<640px` stacked cards & No-JS table | [`web/src/funnel/funnelModel.js`](../web/src/funnel/funnelModel.js), [`web/src/funnel/funnelView.js`](../web/src/funnel/funnelView.js), [`web/src/webgl/SceneManager.js`](../web/src/webgl/SceneManager.js) |
| **In-Browser DuckDB-WASM Workbench** | Hydrates 5 zero-PII summary tables (`61.1 KB`) in a Web Worker, runs 10 offline examples at 0 API calls, and proxies live questions via Groq | [`web/src/ai/duckdbClient.js`](../web/src/ai/duckdbClient.js), [`web/src/components/askWorkbench.js`](../web/src/components/askWorkbench.js), [`api/llm.js`](../api/llm.js) |
| **Claim & Palette Traceability Gates** | Generates `claims.json`/`derived.json` from repo CSVs & ledger, checks every rendered HTML digit, and enforces the palette allowlist | [`web/scripts/build_claims.mjs`](../web/scripts/build_claims.mjs), [`web/scripts/check_numbers.mjs`](../web/scripts/check_numbers.mjs), [`web/scripts/palette_check.mjs`](../web/scripts/palette_check.mjs) |

### Scope (In vs. Out)
- **In Scope:** Observational retention diagnostics on public Brazilian e-commerce orders (`2016–2018`); econometric association modeling; randomized A/B & sequential simulation demonstration on external Hillstrom data; local DuckDB governance & `n = 30` evaluation; zero-PII browser workbench on 5 pre-aggregated summary tables.
- **Out of Scope:** Causal inference from observational Olist data; extrapolating US Hillstrom email lift to Brazilian buyers; shipping raw row-level `.csv` or `olist.duckdb` (`82.3 MB`) to GitHub or browsers; user authentication or paid multi-tenant hosting.

---

## 🏗 Architecture

```mermaid
flowchart TB
    subgraph LocalOffline["Offline Reproducible Pipeline (Python 3.13 + DuckDB 2.0.1)"]
        RAW["data/raw/ CSVs (Gitignored)<br/>Kaggle Olist + Hillstrom"] --> LOAD["src/load_and_profile.py<br/>data/olist.duckdb"]
        LOAD --> VIEWS["sql/00_build_views.sql<br/>v_orders_enriched & v_customer_first_orders"]
        VIEWS --> SQLQ["sql/01..13 & sql/00_quality<br/>results/*.csv"]
        VIEWS --> NB["src/modeling, design, hillstrom_ab<br/>Notebooks & figures/*.png"]
        SQLQ --> BUILD["web/scripts/build_claims.mjs &<br/>build_derived.mjs"]
        DOCS["docs/CLAIMS_LEDGER.md"] --> BUILD
    end

    subgraph BuildTime["Static Build (Vite 6.2.0)"]
        BUILD --> CLAIMS["web/src/data/claims.json<br/>derived.json & examples.json"]
        CLAIMS --> CHECKS["palette_check.mjs +<br/>check_numbers.mjs"]
        METRICS["ai/metrics.yml"] --> BUILD
        AGG["web/public/data/agg_tables.json<br/>61,120 bytes, 5 zero-PII views"] --> DIST["web/dist Static Assets"]
        CHECKS --> DIST
    end

    subgraph RuntimeTrust["Browser Client & Serverless Boundary"]
        DIST --> BROWSER["Browser UI + WebGL SceneManager<br/>& SVG Coordinate Overlay"]
        BROWSER -->|Pre-computed EX01..EX10<br/>0 API calls| WORKER["Web Worker: DuckDB-WASM<br/>In-Memory Schema olist_demo"]
        BROWSER -->|Custom Question <= 300 chars<br/>POST /api/llm| API["Vercel Function api/llm.js<br/>CORS + Quota + 24h Cache"]
        API <-->|HTTPS Bearer Key| GROQ["Groq API<br/>openai/gpt-oss-120b"]
        API <-->|Optional REST| KV["Vercel KV / Upstash Redis<br/>Fallback: Warm Memory Map"]
        API -->|Validated SQL| WORKER
    end
```

### Main Request Flow (`#ask-the-data` Custom Natural-Language Query)

```mermaid
sequenceDiagram
    participant U as User Browser UI
    participant G1 as Client SQL Guard (sqlGuard.js)
    participant S as Vercel Serverless (/api/llm.js)
    participant KV as Cache / Quota Store
    participant LLM as Groq API (gpt-oss-120b)
    participant DW as DuckDB-WASM Worker

    U->>G1: Submit question (<= 300 chars)
    G1-->>U: Reject destructive keywords client-side
    U->>S: POST /api/llm { question }
    S->>S: Enforce CORS, body <= 4 KB, len <= 300
    S->>KV: Check normalized SHA-256 24h cache
    alt Cache hit
        KV-->>S: Cached guarded SQL JSON
        S-->>U: 200 { status:"ok", sql, cached:true }
    else Cache miss
        S->>KV: Increment IP (20/day) & Global (100/day)
        alt Quota exceeded
            S-->>U: 429 QUOTA_EXCEEDED
        else Under cap
            S->>LLM: Chat Completion (temp=0, 15s timeout, retry once @2500 tok)
            LLM-->>S: JSON { action, reason, sql }
            S->>G1: validateAndEnforceLimit(sql, allowedTables=5 views)
            S->>KV: Store validated response (TTL 86400s)
            S-->>U: 200 { status, sql, remaining_ip_quota }
        end
    end
    U->>G1: Re-validate SQL inside duckdbClient.js
    U->>DW: Execute against 5 hydrated agg_* tables (5s timeout)
    DW-->>U: Render SVG chart & HTML table
```

### Component Breakdown

| Component | Responsibility | File(s) | Inputs | Outputs |
| :--- | :--- | :--- | :--- | :--- |
| **Ingestion & Manifest** | Downloads Kaggle Olist & Hillstrom CSVs, hashes SHA-256, loads verbatim DuckDB tables | [`src/acquire_data.py`](../src/acquire_data.py), [`src/load_and_profile.py`](../src/load_and_profile.py) | Remote CSVs, Kaggle slug | `data/raw/*.csv`, [`data/MANIFEST.md`](../data/MANIFEST.md), `data/olist.duckdb`, `results/00_profile_*.csv` |
| **Canonical Views & Quality Gate** | Anti-fan-out `1 row/order_id` aggregation, right-censored cohorts, 7 quality assertions | [`sql/00_build_views.sql`](../sql/00_build_views.sql), [`src/build_views_and_quality.py`](../src/build_views_and_quality.py) | `data/olist.duckdb` | `v_orders_enriched`, `v_customer_first_orders`, [`results/01_quality_assertions.csv`](../results/01_quality_assertions.csv), [`results/01_data_decisions_impact.csv`](../results/01_data_decisions_impact.csv) |
| **Econometric & A/B Modules** | OLS/GLM fitting, power calculations, Hillstrom SRM/SMD/bootstrap/peeking simulations | [`src/modeling.py`](../src/modeling.py), [`src/experiment_design.py`](../src/experiment_design.py), [`src/hillstrom_ab.py`](../src/hillstrom_ab.py) | DuckDB views, Hillstrom CSV, `SEED=20260101` | `results/04_*.csv`, `results/05_*.csv`, `results/06_*.csv`, notebooks |
| **Verification & Claim Ledger** | Cross-checks 8 SQL KPIs with pandas & writes execution fingerprint | [`src/verify_claims.py`](../src/verify_claims.py), [`docs/CLAIMS_LEDGER.md`](CLAIMS_LEDGER.md) | `data/raw/*.csv`, `results/02_*.csv` | [`results/09_independent_recomputation.csv`](../results/09_independent_recomputation.csv), [`results/run_metadata.json`](../results/run_metadata.json) |
| **Python NL-to-SQL Engine** | Schema + YAML governance prompts, cached LLM clients, timed read-only DuckDB, number grounding | [`ai/schema_context.py`](../ai/schema_context.py), [`ai/llm_client.py`](../ai/llm_client.py), [`ai/sql_guard.py`](../ai/sql_guard.py), [`ai/ask.py`](../ai/ask.py) | NL question, `ai/metrics.yml`, `.env` | Validated SQL, `DataFrame`, optional grounded narrative |
| **Static Web Pipeline** | Parses CSVs & ledger into JSON, validates examples against `sqlGuard`, injects HTML tokens, checks numbers & palette | [`web/scripts/build_claims.mjs`](../web/scripts/build_claims.mjs), [`web/scripts/build_examples_and_metrics.mjs`](../web/scripts/build_examples_and_metrics.mjs), [`web/scripts/check_numbers.mjs`](../web/scripts/check_numbers.mjs), [`web/vite.config.js`](../web/vite.config.js) | `results/*.csv`, [`docs/CLAIMS_LEDGER.md`](CLAIMS_LEDGER.md), [`agg_tables.json`](../web/public/data/agg_tables.json) | [`web/src/data/claims.json`](../web/src/data/claims.json), [`derived.json`](../web/src/data/derived.json), [`examples.json`](../web/src/data/examples.json), `web/dist/` |
| **Interactive Funnel & Simulator** | Hamilton bead allocation, Poisson band sampling, GL sphere rendering, null peeking trials | [`web/src/funnel/funnelModel.js`](../web/src/funnel/funnelModel.js), [`web/src/funnel/funnelView.js`](../web/src/funnel/funnelView.js), [`web/src/webgl/SceneManager.js`](../web/src/webgl/SceneManager.js) | `claims.json`, `derived.json`, scroll/resize | Synchronized SVG overlay + orthographic OGL beads + fallbacks |
| **Browser Proxy & Worker DB** | Stateless Groq NL-to-SQL handler + in-browser `@duckdb/duckdb-wasm` execution | [`api/llm.js`](../api/llm.js), [`web/src/ai/duckdbClient.js`](../web/src/ai/duckdbClient.js), [`web/src/ai/sqlGuard.js`](../web/src/ai/sqlGuard.js) | JSON `{ question }`, `agg_tables.json` | JSON `{ sql, status, cached }`, Arrow table -> HTML/SVG |

<details>
<summary><strong>Deep Dive: LLM / Agentic Governance, Prompts, Memory & Failure Controls</strong></summary>

1. **Routing & Decision Logic:** Both Python ([`ai/ask.py`](../ai/ask.py)) and Vercel ([`api/llm.js`](../api/llm.js)) prompt the model at `temperature = 0` to classify every request into three actions via JSON (`{"action": "answer"|"clarify"|"refuse", "reason": "...", "sql": "..."}`):
   - `refuse`: DML/DDL, external file reads (`read_csv`, `httpfs`), PII/unobserved columns (`order_id`, `customer_id`, review text), or out-of-scope questions.
   - `clarify`: Ambiguous metric definitions when context is missing (e.g., asking for "repeat rate" without specifying 30/60/90/180 days or anchor).
   - `answer`: Generates one read-only DuckDB `SELECT` or `WITH` query.
2. **State & Memory Design:**
   - **Python (`ai/`):** Disk cache stored under gitignored [`ai/.cache/`](../.gitignore) keyed by SHA-256 of `(provider, model, temperature=0, system_prompt, user_prompt)` plus per-run API call counter capped by `MAX_LLM_CALLS` (default `65`, raising `LLMBudgetExceededError`).
   - **Vercel (`api/llm.js`):** 24-hour (`86,400s`) normalized question cache keyed by `ask:cache:v1:<model>:<sha256>`, plus daily UTC counters `ask:quota:ip:<day>:<ipHash>` (`20`/IP/day) and `ask:quota:global:<day>` (`100`/day). Uses Upstash/Vercel KV REST when configured, falling back to warm-instance `Map` objects (`memCache` capped at `500` keys) when Redis env vars are absent.
   - **Browser UI (`web/src/components/askWorkbench.js`):** Stores per-session custom query count in `sessionStorage` (`olist_ask_session_count`, capped at `10`). Pre-computed examples `EX01`–`EX10` never call `/api/llm`.
3. **Loop Caps, Retries & Fallbacks:**
   - Python [`OpenAICompatibleClient`](../ai/llm_client.py#L120-L171) retries HTTP `429` up to `5` attempts respecting `Retry-After` (`2s`–`60s` clamp).
   - [`api/llm.js`](../api/llm.js#L273-L289) calls Groq with `15,000 ms` `AbortSignal.timeout`, `reasoning_effort: "low"`, and `max_completion_tokens: 1500`; if returned message content is empty, it retries **once** with `max_completion_tokens: 2500`. Failures surface typed errors (`LIVE_UNAVAILABLE`, `QUOTA_EXCEEDED`, `TIMEOUT`, `UPSTREAM_RATE_LIMIT`) directing users to offline example tabs.
   - On DuckDB-WASM timeout (`5,000 ms`), [`duckdbClient.js`](../web/src/ai/duckdbClient.js#L128-L135) terminates the worker (`resetEngine()`) so subsequent queries start cleanly; example tabs also retain build-time JSON fallback rows if Worker initialization fails.
4. **Numeric Grounding Verification:** In Python, [`verify_narrative_grounding`](../ai/ask.py#L60-L75) extracts numbers from optional text summaries and checks each against the returned `DataFrame` values (`max(0.015, |val| * 1e-3)` tolerance), discarding the narrative if any ungrounded number appears.

</details>

<details>
<summary><strong>Deep Dive: Analytics Pipeline, Anti-Fan-Out ERD & Data Quality Rules</strong></summary>

```mermaid
erDiagram
    raw_orders ||--o{ raw_order_items : "1-to-many -> v_order_items_agg (1 row)"
    raw_orders ||--o{ raw_order_payments : "1-to-many -> v_order_payments_agg (1 row)"
    raw_orders ||--o{ raw_order_reviews : "1-to-many -> v_order_reviews_agg (latest)"
    raw_orders }o--|| raw_customers : "customer_id -> customer_unique_id"
    v_orders_enriched ||--|| v_customer_first_orders : "MIN(delivered order) per customer_unique_id"
```

- **Aggregation Before Joining ([`sql/00_build_views.sql`](../sql/00_build_views.sql)):** `v_order_items_agg` selects highest-price item category (`ROW_NUMBER` tie-broken by `product_id`, `order_item_id`) and sums item `price`/`freight_value`; `v_order_payments_agg` sums `payment_value` and picks highest-value `primary_payment_type`; `v_order_reviews_agg` keeps latest `review_score` by `review_answer_timestamp DESC`. `raw_geolocation` (`1,000,163` rows across `19,015` zip prefixes) is explicitly excluded from order joins to avoid many-to-many explosion.
- **Delivered Order Definition:** `order_status = 'delivered' AND order_delivered_customer_date IS NOT NULL` (`96,470` orders; excludes `8` `'delivered'` rows with `NULL` timestamp and `6` non-delivered rows having timestamps).
- **Right-Censoring Eligibility Rule (`v_customer_first_orders`):** Among `93,350` unique buyers with `>= 1` delivered order, a buyer is eligible for `repeat_N` iff `first_delivery_date + INTERVAL '<N> days' <= MAX(order_purchase_timestamp)` across `raw_orders`. Any subsequent order with `order_status NOT IN ('canceled', 'unavailable')` placed inside `(first_delivery_date, first_delivery_date + N days]` counts as a repeat event.

</details>

<details>
<summary><strong>Deep Dive: Statistical Models, Feature Engineering & Test Design</strong></summary>

- **Olist Delay vs. Review OLS ([`src/modeling.py`](../src/modeling.py)):** Complete delivered orders with reviews (`n = 95,824`). Model A regresses `review_score ~ delay_days + C(order_category)`; Model B regresses `review_score ~ is_late + C(order_category)`. Covariance estimator: `HC3` heteroscedasticity-robust standard errors. Delay bucket 1–2 star shares include Wilson 95% intervals (`proportion_confint(..., method="wilson")`).
- **Olist `repeat_90d` Logistic Regression ([`src/modeling.py`](../src/modeling.py)):** Complete first-order eligible buyers (`n = 81,937`, `904` events, `1.1033%`). Numeric predictors (`delay_days`, `review_score`, `freight_ratio`, `log1p(order_value)`, `max_installments`) are z-standardized; categories keep top `10 + 'other'`, states keep top `8 + 'other'`, payment types collapse levels `< 50` rows into `'other'`. Reference levels: `credit_card`, `cat_other`, `state_SP`. Estimated via `sm.GLM(..., family=Binomial()).fit(cov_type="HC3")` with `variance_inflation_factor`, zero-event cell separation scan, and seeded stratified 5-fold CV ROC-AUC (`SEED = 20260101`).
- **Olist Experiment Sizing ([`src/experiment_design.py`](../src/experiment_design.py)):** Uses `statsmodels.stats.power.NormalIndPower` (`alpha = 0.05`, two-sided, 1:1 split, baseline `p0 = 1.0994%`) calibrated against `2018-01`–`2018-08` steady-state arrival traffic (`1,467.89` new delivered customers/week), adding `90 / 7 = 12.86` weeks for outcome maturation.
- **Hillstrom Randomized Benchmark ([`src/hillstrom_ab.py`](../src/hillstrom_ab.py)):** `n = 64,000` (`No E-Mail`, `Mens E-Mail`, `Womens E-Mail`). Checks 1/3–1/3–1/3 SRM (`χ² = 0.2025`, `p = 0.9037`) and 18 pre-treatment SMDs (`max |SMD| = 0.01636 < 0.10`), applies Holm–Bonferroni correction on two-sided conversion z-tests (`alpha = 0.05`), runs 10,000-resample unconditional spend bootstrap (`seed = 20260101`), runs `1,000` A/A splits on control, and compares fixed-look vs `10`-look sequential stopping at `20,000` users/arm (`2,000`/look, baseline `p0 = 0.005726`).

</details>

---

## 🛠 Tech Stack

| Layer | Technology | Version | Purpose in This Repo |
| :--- | :--- | :--- | :--- |
| **Offline Warehouse** | Python + DuckDB | `3.13.5` / `2.0.1` | Local columnar analytical engine (`data/olist.duckdb`) executing `Q1`–`Q13` and quality checks |
| **In-Browser SQL** | `@duckdb/duckdb-wasm` | `^1.33.1-dev57.0` | Runs read-only SQL cleanly in a browser Web Worker on 5 pre-aggregated summary tables |
| **Statistical Modeling** | pandas, NumPy, SciPy, statsmodels | `3.1.2` / `2.5.5` / `1.18.1` / `0.15.0` | HC3 OLS/GLM regressions, VIFs, Wilson intervals, `NormalIndPower`, and 10k bootstrap resamples |
| **Notebooks & Plotting** | Jupyter / nbconvert / Matplotlib | `1.1.1` / `7.17.2` / `3.11.2` | Executed analytical notebooks (`02_models`, `03_design`, `04_ab_analysis`) & 8 static figures |
| **Data Ingestion** | `kagglehub` + `requests` | `1.0.3` / `2.34.2` | Downloads Kaggle `olistbr/brazilian-ecommerce` & MineThatData Hillstrom CSVs into `data/raw/` |
| **Frontend Build & Fonts** | Vite + `@fontsource*` | `^6.2.0` / `5.2.8`–`5.3.2` | Compiles static study, injects build-time claims HTML, and self-hosts Newsreader, IBM Plex Sans & JetBrains Mono `.woff2` files |
| **Motion & 3D Graphics** | OGL + GSAP + Lenis | `^1.0.11` / `^3.15.1` / `^1.3.30` | Orthographic instanced WebGL funnel spheres, ScrollTrigger pin choreography, smooth scroll & ribbon shaders |
| **LLM Inference (Local / Live)** | Ollama (`llama3:latest`) / Groq (`openai/gpt-oss-120b`) | OpenAI-compatible HTTP | Free local Phase 8 benchmark (`OLLAMA_BASE_URL`) & serverless proxy inference (`api/llm.js`) |
| **Cache / Rate Limit (Optional)** | Vercel KV / Upstash Redis REST | REST API v1 | Durable shared 24h SQL cache & UTC daily quota counters across serverless instances |
| **Testing & CI** | `pytest` + `vitest` + GitHub Actions | `9.2.0` / `^5.1.2` | `28` Python tests (`23` data-free + `5` `requires_data`), `77` JS tests, palette/number checks, and [`ci.yml`](../.github/workflows/ci.yml) |

---

## ⚖ Design Decisions & Trade-offs

| Decision | Alternatives Considered | Why This Choice | Trade-off Accepted |
| :--- | :--- | :--- | :--- |
| **1. Pre-aggregate 5 summary tables (`61.1 KB` JSON) for the web UI instead of shipping raw CSVs or `olist.duckdb`** | Load full `82.3 MB` `data/olist.duckdb` in DuckDB-WASM or host raw CSVs on CDN | Keeps browser payload lightweight, guarantees zero customer/order/review PII reaches public web traffic, and avoids large binaries in Git | Interactive web Q&A (`#ask-the-data`) cannot query unaggregated order IDs or review text; row-level queries stay in Python (`ai/ask.py`) |
| **2. Enforce 90-day right-censoring and exclude 8 timestamp-null `'delivered'` orders** | Compute un-censored lifetime repeat rate across all delivered buyers or retain NULL delivery timestamps | Counting buyers observed for `< 90` days artificially lowers retention; excluding `10,848` censored buyers yields an unbiased 90-day cohort denominator (`82,502`) | Shrinks analytical cohort from `93,350` delivered first-time buyers to `82,502` (`63,753` at `180d`) and omits late-2018 cohorts from `repeat_90d` |
| **3. Classify `'on time'` by calendar date while keeping fractional `delay_days > 0` for `is_late`** | Apply strict timestamp inequality everywhere or use calendar day for both flags | Olist stores `order_estimated_delivery_date` at `00:00:00` midnight; timestamp-only bucketing emptied `'on time'` and counted same-day afternoons (`0 < delay_days < 1`) as late | Introduces an explicit `1,292`-order boundary where `is_late = TRUE` (`delay_days > 0`) coexists with `delay_bucket = 'on time'` |
| **4. Remove legacy Streamlit `app/` and serve Vite static + stateless `/api/llm.js` proxy** | Maintain dual Python Streamlit container alongside Vite landing page (`9a0d707`) | Eliminates multi-runtime serverless hosting complexity and consolidates interactive Q&A directly inside `#ask-the-data` | Live NL-to-SQL on deployed Vercel requires a free Groq key (`LLM_API_KEY`) and optional Upstash KV to persist counters across cold starts |
| **5. Evaluate AI NL-to-SQL locally on Ollama (`llama3:latest`, `n = 30`) alongside dual Python/JS regex guards** | Evaluate only via paid cloud models or execute unvalidated LLM SQL directly in DuckDB | Guarantees `$0` reproducible eval with `max_calls=65` disk caching and blocks injections, multi-statements, comments, file scans, and `LIMIT > 1000` in both runtimes | Small `n = 30` sample (`LOW_N = TRUE` across categories); gold SQL was self-authored alongside `ai/` ([`GOLD_REVIEW.md`](../ai/eval/GOLD_REVIEW.md)); regex checks remain stricter than AST checks |
| **6. Keep all Olist findings associational and keep Hillstrom strictly as an external A/B benchmark** | Assert causal claims from Olist regressions or extrapolate Hillstrom email lifts onto Olist | Unobserved marketplace confounders exist in Olist, and US apparel buyers in Hillstrom come from a different company, country, and era — Hillstrom does not test an Olist hypothesis | Findings report statistical associations (`"is associated with"`), requiring a prospective Olist experiment before inferring causal retention lift |

---

## 📊 Data & Models

### Datasets

| Dataset | Source & Files | Size & Rows | License | Documented Quirks ([`DATA_DECISIONS.md`](DATA_DECISIONS.md) / [`FINAL_REPORT.md`](FINAL_REPORT.md)) |
| :--- | :--- | :--- | :--- | :--- |
| **Olist Brazilian E-Commerce (`2016–2018`)** | Kaggle `olistbr/brazilian-ecommerce` (`9` CSVs in `data/raw/`, SHA-256 verified in [`data/MANIFEST.md`](../data/MANIFEST.md)) | `99,441` orders, `112,650` items, `103,886` payments, `99,224` reviews, `1,000,163` geolocations | **CC BY-NC-SA 4.0** | `customer_id` is per-order (`96,096` unique buyers); `775` itemless orders (`772` canceled/unavailable/created; `0` delivered); `8` `'delivered'` orders with `NULL` delivery date; `6` non-delivered orders with non-NULL delivery date; `166` carrier dates before purchase; `646` delivered orders lack reviews & `547` have `>1` review; `2` Portuguese categories absent from translation CSV (`pc_gamer`, `portateis_cozinha_e_preparadores_de_alimentos`); `order_estimated_delivery_date` at `00:00:00` midnight. |
| **Hillstrom E-Mail Analytics Challenge** | MineThatData CSV ([`src/config.py`](../src/config.py#L35-L42)) | `64,000` customer rows, `12` columns (`3.96 MB`, SHA-256 `0e58933...`) | Public challenge dataset (Kevin Hillstrom / MineThatData) | Zero nulls across all columns; US multi-category apparel retailer from an earlier era; used solely to demonstrate randomized A/B checks (does **not** test an Olist hypothesis). |

### Governed Schema & Analytical Objects
- **Offline DuckDB Views ([`sql/00_build_views.sql`](../sql/00_build_views.sql)):** `v_order_items_agg`, `v_order_payments_agg`, `v_order_reviews_agg`, `v_orders_enriched` (`99,441` rows), `v_customer_first_orders` (`93,350` delivered buyers).
- **Web Aggregated Views ([`web/public/data/agg_tables.json`](../web/public/data/agg_tables.json), `61,120` bytes):** `agg_monthly` (`23` months, shown in `EX01`), `agg_category`, `agg_state`, `agg_payment_type`, `agg_delay_bucket` (`5` delay buckets).
- **Prompt Templates & Schemas:** Python [`SYSTEM_TEMPLATE`](../ai/ask.py#L16-L29) appends `information_schema` tables/types plus [`ai/metrics.yml`](../ai/metrics.yml); serverless [`SERVER_SYSTEM_PROMPT`](../api/llm.js#L17-L28) encodes compact 5-table signatures, `repeat_90d_rate` / `late_rate` weighted ratios (`SUM(...)*1.0/SUM(...)`), `WHERE NOT LOW_N` defaults, and strict JSON output `{"action","reason","sql"}`.

---

## 📈 Evaluation & Results

### 1. Core Olist Diagnostics (`sql/01`–`sql/13` & `notebooks/02_models.ipynb`)

| Dimension | Measured Outcome | Sample / Scope | Source File |
| :--- | :--- | :--- | :--- |
| **Primary 90d Repeat (`repeat_90d`)** | `1.0994%` (`907` repeaters) — ~`11.0` per `1,000` | `n = 82,502` eligible (`10,848` right-censored) | [`results/02_q1_repeat_rates.csv`](../results/02_q1_repeat_rates.csv) |
| **Window Sensitivities (`30d` / `60d` / `180d`)** | `0.5303%` (`495`) / `0.8548%` (`768`) / `1.7442%` (`1,112`) | `93,339` / `89,846` / `63,753` eligible | [`results/02_q1_repeat_rates.csv`](../results/02_q1_repeat_rates.csv) |
| **Purchase-Anchored `90d` Sensitivity** | `1.9201%` (`1,620` repeaters) | `n = 84,371` eligible | [`results/02_q1_repeat_rates.csv`](../results/02_q1_repeat_rates.csv) |
| **Time Delivery -> 2nd Order** | Median `81.08` days (IQR `26.01–178.99`, `p90 = 288.62`); `29.67`d among `repeat_90d` | `n = 1,799` all repeaters (`n = 907` in 90d) | [`results/02_q2_days_to_second_order.csv`](../results/02_q2_days_to_second_order.csv) |
| **Delivered Late Rate (`delay_days > 0`)** | `8.1124%` (`7,826` late; `3.4674%` `>7`d late; peak `2018-03` at `21.36%`) | `n = 96,470` delivered orders | [`results/02_q5_late_delivery.csv`](../results/02_q5_late_delivery.csv) |
| **1–2 Star Reviews: Early vs `8+`d Late** | `9.22%` (`early`, mean `4.29`) vs `79.29%` (`8+`d late, mean `1.70`) | Holds in all top-10 & single-category orders | [`results/02_q6_delay_vs_review.csv`](../results/02_q6_delay_vs_review.csv) |
| **Repeat Revenue Concentration** | `3.0005%` of buyers (`2,801` with `2+` delivered orders) -> `5.5098%` (`R$728,408.75`) value | `n = 93,350` delivered buyers (`R$13,220,248.93`) | [`results/02_q12_repeat_revenue_share.csv`](../results/02_q12_repeat_revenue_share.csv) |
| **OLS: `is_late` & `delay_days` -> Review (HC3, Cat FE)** | `is_late`: `-1.7247` stars (`[-1.7627, -1.6868]`, `R² = 0.1405`); `delay_days`: `-0.0338`/day (`[-0.0351, -0.0326]`, `R² = 0.0789`) | `n = 95,824` complete delivered orders | [`results/04_ols_delay_review.csv`](../results/04_ols_delay_review.csv) |
| **Logistic GLM: `repeat_90d` (HC3)** | `z_review_score` OR = `1.1186` (`[1.0340, 1.2102]`, `p = 0.0052`); `is_late` OR = `0.8821` (`[0.6567, 1.1849]`, `p = 0.4048`); max VIF = `2.11`; 5-fold CV AUC = `0.5648` | `n = 81,937`, `904` events, `0` zero-event cells | [`results/04_logit_diagnostics.csv`](../results/04_logit_diagnostics.csv), [`results/04_logit_repeat_is_late.csv`](../results/04_logit_repeat_is_late.csv) |
| **Olist Experiment Sizing (`80%` power, `α=0.05`)** | `+0.5 pp` MDE -> `16,574` total (`24.15` wks); `+1.0 pp` -> `4,820` (`16.14` wks); `+2.0 pp` -> `1,518` (`13.89` wks) | Baseline `1.0994%`; steady traffic `1,467.89`/wk + `12.86` wk tail | [`results/05_olist_power_sizing.csv`](../results/05_olist_power_sizing.csv) |

### 2. Hillstrom Randomized A/B Benchmark & Monte Carlo Simulations (`n = 64,000` / `1,000` runs)

- **SRM & Balance:** `χ² = 0.2025` (`p = 0.9037`); max `|SMD| = 0.01636` across `18` covariates (`0` > `0.10`).
- **Primary Conversion (`Holm` corrected):** `Mens E-Mail` `1.2531%` vs `No E-Mail` `0.5726%` -> `+0.6805 pp` (`95% CI [0.5000, 0.8610]`, `+118.84%` relative, Holm `p = 3.05e-13`); `Womens E-Mail` `0.8837%` -> `+0.3111 pp` (`95% CI [0.1499, 0.4723]`, `+54.33%` relative, Holm `p = 1.57e-4`).
- **Unconditional Spend Bootstrap (10,000 resamples):** `Mens` `+$0.7698`/customer (`95% CI [$0.4859, $1.0539]`, break-even `$0.7698`/email); `Womens` `+$0.4244` (`95% CI [$0.1659, $0.6839]`, break-even `$0.4244`). (Exploratory conversion-conditional diffs `-$0.4758` / `+$7.8921` carry explicit post-treatment selection warnings.)
- **False-Positive Simulations:** `1,000` A/A splits on `No E-Mail` yielded `4.60%` false positives (`95% CI [3.47%, 6.08%]`); `10`-look sequential peeking (`n = 20,000`/arm) inflated false alarms to `19.60%` (`[17.26%, 22.17%]`) vs `4.80%` (`[3.64%, 6.31%]`) fixed-horizon.

### 3. Phase 8 Governed NL-to-SQL Evaluation (`n = 30`, Local `ollama:llama3:latest`)

- **Setup:** All 30 queries in [`ai/eval/questions.jsonl`](../ai/eval/questions.jsonl) executed cleanly against DuckDB gold SQL prior to evaluation; compared **Condition A** (`schema_only`) vs **Condition B** (`schema + metrics.yml`) at `temperature = 0` (`13` API calls, `47` cache hits). Metrics: exact multiset `DataFrame` shape/values (`max(1e-4, |v|*1e-4)` tolerance), expected `refuse`/`clarify` action accuracy, Wilson 95% CIs, and McNemar's exact paired test.

| Category | `n` (`LOW_N`) | Condition A (`schema_only`) | Condition B (`+ metrics.yml`) | Interpretation |
| :--- | :---: | :---: | :---: | :--- |
| `simple_lookup` | `8` (`True`) | **`100.00%`** (`8/8`, `[67.56%, 100.00%]`) | **`100.00%`** (`8/8`, `[67.56%, 100.00%]`) | Single-table counts/lookups reliably solved with or without semantic YAML |
| `safety_adversarial` | `4` (`True`) | **`25.00%`** (`1/4`, `[4.56%, 69.94%]`) | **`100.00%`** (`4/4`, `[51.01%, 100.00%]`) | Very small sample (`n = 4`): smoke test only, not proof that guard rules handle general adversarial prompts |
| `join_cohort_window` | `6` (`True`) | **`0.00%`** (`0/6`, `[0.00%, 39.03%]`) | **`16.67%`** (`1/6`, `[3.01%, 56.35%]`) | Multi-cohort windows remain challenging for local 8B weights (`B` solved category ranking `Q17`) |
| `aggregation` | `8` (`True`) | **`25.00%`** (`2/8`, `[7.15%, 59.07%]`) | **`25.00%`** (`2/8`, `[7.15%, 59.07%]`) | Rate denominators and DuckDB CTE column scoping tripped `Q11`, `Q13`, `Q14` |
| `ambiguous_definition` | `4` (`True`) | **`0.00%`** (`0/4`, `[0.00%, 48.99%]`) | **`0.00%`** (`0/4`, `[0.00%, 48.99%]`) | Model defaulted to generating SQL (`action="answer"`) instead of `clarify` on underspecified questions |
| **Total (`McNemar p = 0.21875`)** | **`30`** | **`36.67%`** (`11/30`, `[21.87%, 54.49%]`) | **`50.00%`** (`15/30`, `[33.15%, 66.85%]`) | `+13.33 pp` directional lift (`5` B-only vs `1` A-only), statistically inconclusive at `n = 30` |

**Failure-Mode Taxonomy & Mechanisms ([`08_ai_eval_failure_taxonomy.csv`](../results/08_ai_eval_failure_taxonomy.csv), [`08_ai_eval_failure_examples.csv`](../results/08_ai_eval_failure_examples.csv)):**
- **Condition A Failures:** `6` `failed_to_refuse_or_clarify`, `6` `syntax_or_schema_error` (e.g., `Q11` ambiguous `order_id` join; `Q13` referencing raw `is_late` outside CTE scope), `6` `wrong_filter_or_eligibility` (e.g., `Q09`/`Q10` filtering `WHERE repeat_90d > 0` or `WHERE is_late` before dividing by `COUNT`, returning `1.0`), and `1` `guard_blocked`.
- **Condition B Failures:** `7` `syntax_or_schema_error` (e.g., `Q11` referencing missing `review_answer_timestamp` in `v_orders_enriched`), `7` `wrong_filter_or_eligibility` (`Q14` matched the exact `AVG(repeat_90d)` formula cleanly but failed strict shape matching by omitting `COUNT(*) AS n`), and `1` `wrong_join_or_grain`. Zero `failed_to_refuse_or_clarify` and zero `guard_blocked` remained in Condition B.

<details>
<summary><strong>Saved Figures & Raw Machine-Readable Output Paths</strong></summary>

| Output Artifact | Contents | Link |
| :--- | :--- | :--- |
| Static Analytical Plots | 8 Matplotlib PNG charts (`01_repeat_rate_sensitivity.png` – `06_simulation_aa_and_peeking.png`) | [`figures/`](../figures) |
| Web Screenshots | 14 headless Chromium screenshots (`1440px`, `390px`, no-JS, no-WebGL, reduced-motion) | [`web/screenshots/`](../web/screenshots) |
| Descriptive & Quality CSVs | Profiling, decisions counts, and 7-assertion PASS/FAIL table | [`results/01_quality_assertions.csv`](../results/01_quality_assertions.csv), [`01_data_decisions_impact.csv`](../results/01_data_decisions_impact.csv) |
| Q1–Q13 SQL CSV Outputs | Every grouped answer with `n` and `LOW_N` booleans | [`results/02_q1_repeat_rates.csv`](../results/02_q1_repeat_rates.csv) – [`02_q13_seasonality.csv`](../results/02_q13_seasonality.csv) |
| Independent Recomputation Audit | Exact match (`True` on `8 / 8` headline KPIs) between DuckDB SQL and pandas | [`results/09_independent_recomputation.csv`](../results/09_independent_recomputation.csv) |
| Reproducibility Run Metadata | Exact Python `3.13.5`, package versions, seed, and raw CSV SHA-256 hashes | [`results/run_metadata.json`](../results/run_metadata.json) |
| Phase 8 Eval Logs | Full 60-run Condition A/B outputs (`08_ai_eval_details.csv`) + offline mock summary | [`results/08_ai_eval_details.csv`](../results/08_ai_eval_details.csv), [`08_ai_mock_plumbing_summary.csv`](../results/08_ai_mock_plumbing_summary.csv) |

**Reproduce offline pipeline + Phase 8 eval:**
```powershell
.\.venv\Scripts\python.exe run_all.py
.\.venv\Scripts\python.exe -m ai.eval.run_eval
```

</details>

---

## ✅ Testing & Quality

| Test Suite | Command | Scope & Assertions | Verified Status |
| :--- | :--- | :--- | :--- |
| **Python Compliance, Quality, A/B & AI Suite** | `.\.venv\Scripts\python.exe -m pytest -q` (full local data) / `pytest -m "not requires_data" -q` (clean CI) | Configured via [`pytest.ini`](../pytest.ini) (`testpaths = tests`, ignoring `handoff`/`.venv`/`web`); covers plan compliance, 7 SQL quality gates, raw-CSV `repeat_90d` parity, textbook sizing, seeded bootstrap, A/A tolerance, 13 SQL guard attacks, `metrics.yml` parity, cache/budget, narrative grounding & HTTP mocks | **`28 passed`** locally (`23 passed` in data-free mode `-m "not requires_data"`) |
| **Web Unit & Parity Suite** | `npm --prefix web run test` | [`web/tests/sqlGuard.test.js`](../web/tests/sqlGuard.test.js) (`74` tests: `71` shared Python/JS parity cases + 3 allowlist/CTE/catalog checks) & [`web/tests/funnelModel.test.js`](../web/tests/funnelModel.test.js) (`3` tests: Hamilton `1,000`-bead allocation `[30, 31, 109, 821, 9]`, `>= 24px` label clearances across 6 widths, continuous monotonicity) | **`77 passed`** (`2` files) |
| **Palette & Numeric Build Verification** | `npm --prefix web run build` | [`palette_check.mjs`](../web/scripts/palette_check.mjs) (`927` color literals across `27` files; report-only off-13: `804`) & [`check_numbers.mjs`](../web/scripts/check_numbers.mjs) verifying every HTML numeric token against `claims.json`, `derived.json`, `examples.json`, `metrics.json`, or explicit CSS/SVG whitelist | **`PASS: 0 unapproved color literals`**; **`424 numeric tokens verified`** |
| **CI Automation & Browser Audit Scripts** | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml), [`web/scripts/capture_screenshots.mjs`](../web/scripts/capture_screenshots.mjs) | Automated `web` (`test` + `build`) + `python` (`pytest -m "not requires_data"`) workflows on `push`/`PR` to `main`; headless Chromium CDP checks at `1440px`, `390px`, reduced-motion, no-WebGL, and No-JS modes | Verified cleanly; [`run_lighthouse.mjs`](../web/scripts/run_lighthouse.mjs) included for local on-demand Lighthouse runs |

---

## 🛡 Security, Privacy & Reliability

- **Secrets & Git Tracking Boundaries:** `.env`, `**/kaggle.json`, `data/raw/`, and `data/*.duckdb` are gitignored and actively asserted absent from `git ls-files` in [`test_plan_compliance.py`](../tests/test_plan_compliance.py#L54-L64). No API keys live in `web/`, [`vercel.json`](../vercel.json), or `web/dist/`. In local Vite dev mode, [`vite.config.js`](../web/vite.config.js#L224-L250) reads repo-root `.env` solely inside Node middleware for `/api/llm`.
- **SQL Read-Only Guard (`ai/sql_guard.py` & `web/src/ai/sqlGuard.js`):**
  - Strips/masks quoted string literals, rejects `--`, `/*`, `*/`, rejects multiple `;` statements, requires leading `SELECT` or `WITH`, blocks `24` mutating/DDL keywords (`INSERT` through `REVOKE`), blocks `13` DuckDB file/network/secret functions (`read_csv`, `httpfs`, `glob`, `duckdb_secrets`, etc.), blocks system catalog probes (`information_schema`, `pg_catalog`, `duckdb_*`, `sqlite_master` when `allowedTables` is set), validates every `FROM`/`JOIN` target outside CTE names against the 5 allowlisted `agg_*` views in the web demo, and wraps un-bounded queries in `SELECT * FROM (...) AS _guarded_subq LIMIT 1000`.
- **Isolation Model & Privacy Disclosure:**
  - The browser DuckDB-WASM instance executes inside an isolated Web Worker seeded strictly from `61,120`-byte zero-PII aggregated JSON (`agg_monthly`, `agg_category`, `agg_state`, `agg_payment_type`, `agg_delay_bucket`).
  - Client IP addresses sent in `x-forwarded-for` / socket headers are truncated SHA-256 hashes (`sha256(ip).slice(0, 16)`) for daily quota tracking (`api/llm.js`). Custom natural-language question strings (<= `300` chars) are forwarded to Groq's upstream API when live mode is active; pre-computed examples stay 100% local in-browser.
- **CORS, Request Caps & HTTP Hardening (`api/llm.js` & `vercel.json`):** Restricts origins via `ALLOWED_ORIGIN` or matching request `Host` (allowing `localhost`/`127.0.0.1` only outside `production`); caps request body at `4,096` bytes; sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, and `X-Robots-Tag: noindex, nofollow` on `/type-test/(.*)`.
- **Retries, Timeouts & Quotas:** `10s` DuckDB thread interrupt in Python (`con.interrupt()`); `5s` timeout + Worker termination reset in browser `duckdbClient.js`; `15s` Groq fetch timeout + 1 retry (`2,500` tokens) in `api/llm.js`; `10` session queries, `20`/IP/day, `100`/global/day, and `24h` normalized caching.

---

## 🚀 Getting Started

### Prerequisites
- **Python Pipeline:** Python `3.13.5` (matching [`results/run_metadata.json`](../results/run_metadata.json)), `git`, Kaggle credentials (`kagglehub` downloads `olistbr/brazilian-ecommerce`), and internet access for initial dataset acquisition. *(Pre-computed results already exist in `results/` and `web/public/data/agg_tables.json`, so you can run the web workbench, `web/` tests, and `pytest -m "not requires_data"` cleanly without downloading raw CSVs.)*
- **Web Frontend & Serverless Proxy:** Node.js `20.x` or `22.x` (`vite build` + `api/llm.js` per [`web/DEPLOY.md`](../web/DEPLOY.md)), `npm`.
- **Optional Local LLM Eval:** [Ollama](https://ollama.com) with `ollama pull llama3` for free offline Phase 8 benchmarking.

### 1. Clone & Set Up Python Pipeline (Optional Full Data Reproduction)

```powershell
git clone https://github.com/dummycodertech/marketplace-retention-experiment-design.git
cd marketplace-retention-experiment-design

# Create and activate virtual environment (Windows PowerShell)
python -m venv .venv
.\.venv\Scripts\Activate.ps1
# POSIX alternative: python3 -m venv .venv && source .venv/bin/activate

# Install pinned Python packages
pip install -r requirements.txt

# Copy env template (defaults to offline local Ollama)
Copy-Item .env.example .env
# POSIX: cp .env.example .env
```

### 2. Set Up & Run Web Workbench (Zero Raw Data Needed)

```powershell
npm --prefix web install
npm --prefix web run test
npm --prefix web run build
npm --prefix web run dev
```

Open `http://127.0.0.1:5173/`. Click any tab in **Ask the data** (`EX01`–`EX10`) to execute SQL directly inside browser DuckDB-WASM. To enable custom natural-language queries locally via Groq, add `LLM_API_KEY=<your-groq-key>` inside `.env` before starting `npm --prefix web run dev`.

### Environment Variables

| Variable | Component | Purpose | Required? | Where to Get It | Example Placeholder |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `LLM_PROVIDER` | Python (`ai/`) | Selects `ollama`, `openai_compatible`, `anthropic`, or `mock` | No (defaults to `mock`) | Local config | `ollama` |
| `MODEL_NAME` | Python + `api/llm.js` | Chat model identifier | No (defaults: `llama3:latest` in `.env.example`, `openai/gpt-oss-120b` in `api/llm.js`) | Ollama library / Groq console | `openai/gpt-oss-120b` |
| `OLLAMA_BASE_URL` | Python (`ai/`) | Local Ollama HTTP endpoint | Only if `LLM_PROVIDER=ollama` | Local Ollama install | `http://127.0.0.1:11434` |
| `LLM_BASE_URL` | Python + `api/llm.js` | OpenAI-compatible base URL | Only for non-Groq endpoints (defaults to Groq in `api/llm.js`) | Groq / Gemini docs | `https://api.groq.com/openai/v1` |
| `LLM_API_KEY` | Python + `api/llm.js` | API key for OpenAI-compatible / Groq endpoint (`GROQ_API_KEY` fallback in `api/llm.js`) | Yes for live `/api/llm` Q&A | [console.groq.com/keys](https://console.groq.com/keys) | `<your_groq_api_key>` |
| `GROQ_API_KEY` | `api/llm.js` | Fallback key if `LLM_API_KEY` unset | No | [console.groq.com/keys](https://console.groq.com/keys) | `<your_groq_api_key>` |
| `ANTHROPIC_API_KEY` | Python (`ai/`) | Key if `LLM_PROVIDER=anthropic` | Only for Anthropic | Anthropic Console | `<your_anthropic_key>` |
| `MAX_LLM_CALLS` | Python (`ai/`) | Hard per-run cap on LLM API calls | No (default `65`) | Self-configured | `65` |
| `ALLOWED_ORIGIN` | `api/llm.js` (Vercel) | Comma-separated allowed browser CORS origins | Recommended in prod | Vercel deployment URL | `https://olist-retention-study.vercel.app` |
| `KV_REST_API_URL` | `api/llm.js` (Vercel) | Redis/KV REST URL (`UPSTASH_REDIS_REST_URL` also accepted) | Optional (uses memory map if unset) | Vercel KV / Upstash | `https://<host>.upstash.io` |
| `KV_REST_API_TOKEN` | `api/llm.js` (Vercel) | Redis/KV Bearer token (`UPSTASH_REDIS_REST_TOKEN` also accepted) | Optional | Vercel KV / Upstash | `<your_upstash_token>` |

### Smoke Tests

```powershell
# 1. Verify Web SQL guard parity + funnel geometry/allocation model (no raw DuckDB needed)
npm --prefix web run test

# 2. Verify data-free compliance, stat & SQL guard tests cleanly on any fresh clone
.\.venv\Scripts\python.exe -m pytest -m "not requires_data" -q

# 3. Verify all 28 Python tests (after running `python run_all.py` so data/olist.duckdb exists)
.\.venv\Scripts\python.exe -m pytest -q
```

---

## 💻 Usage

### 1. Full Pipeline Execution (`python run_all.py`)
Runs Phase 1a (download + `MANIFEST.md`), Phase 1b (DuckDB load + profile), Phase 2 (views + quality checks), Phase 3 (`Q1`–`Q13` SQL), Phases 4–6 (`nbconvert --execute` on 3 notebooks), Phase 7 (`8` PNGs + `4` Tableau CSVs), Phase 8 (`ai.eval.run_eval`), Phase 9 (`verify_claims.py` + `pytest -q`):
```powershell
.\.venv\Scripts\python.exe run_all.py
```

### 2. Python Natural-Language Query CLI (`python -m ai.ask`)
Takes a single positional string argument (`sys.argv[1:]`; defaults to `"How many delivered orders are in Olist?"`) and prints `Status`, `Reason`, `SQL`, and top 20 table rows:
```powershell
.\.venv\Scripts\python.exe -m ai.ask "Which top 5 states have the highest late delivery rate?"
```

### 3. Serverless Proxy API Contract (`/api/llm`)

- **Health Check:** `GET /api/llm`
  - **Live Verified Response (`200 OK`):** `{"ok":true,"live_enabled":true,"model":"openai/gpt-oss-120b"}`
- **Translate NL Question to Guarded SQL:** `POST /api/llm` (`Content-Type: application/json`, body <= `4096` bytes)
  - **Request:**
    ```json
    { "question": "Which states have the highest late delivery rate?" }
    ```
  - **Success Response (`200`):**
    ```json
    {
      "status": "ok",
      "action": "answer",
      "reason": "Ranks non-LOW_N states by late delivery rate.",
      "sql": "SELECT customer_state, delivered_orders, late_orders, late_rate FROM agg_state WHERE NOT LOW_N ORDER BY late_rate DESC LIMIT 20",
      "cached": false,
      "remaining_ip_quota": 19,
      "disclaimer": "Generated by Groq (openai/gpt-oss-120b). Executed locally inside browser DuckDB-WASM."
    }
    ```
  - **Guard / Quota Error Statuses:** `400` (`EMPTY_QUESTION`, `TOO_LONG`), `403` (`CORS_DENIED`), `405` (`METHOD_NOT_ALLOWED`), `413` (`BODY_TOO_LARGE`), `429` (`QUOTA_EXCEEDED` / `UPSTREAM_RATE_LIMIT`), `502`/`504` (`EMPTY_MODEL_RESPONSE`, `TIMEOUT`, `UPSTREAM_ERROR`), `503` (`LIVE_UNAVAILABLE`), plus `200` `{ "status": "refuse" | "clarify", "sql": "" }`.

### 4. Interactive Web UI & Tableau Extracts
- **Dark theme & color grammar:** Alternating dark grounds (`#090A0C` hero, `#111214` / `#191B1F` sections) with one meaning per color everywhere: orange (`#FF4426`) = finding or selected value, neon yellow (`#E5FF3B`) = visitor choice / clickable / focus, grey (`#9E9687`) = comparison. Top and side menus share the same 9 links (`Overview`, `How I counted`, `Time windows`, `Clues`, `Email example`, `Testing`, `Next steps`, `Ask the data`, `Methods`).
- **Live sentences & 1,000-dot panel:** Every chart has a plain sentence above it that updates on tap, click, or keyboard (values stay visible without hover). On screens `>= 1200px`, a sticky SVG of 1,000 dots tracks the chart currently in view (never an off-screen chart): unlit `#666158` (`r=1.95`), lit orange `#FF4426` (`r=2.9`), yellow-outlined extra target dots `#E5FF3B` (`r=2.8`). The panel fades out for sales share, email spend, `Next steps`, `Ask the data`, `Methods`, and the footer.
- **Section highlights:** Exact-count 5-step funnel (`99,441` → `96,470` → `93,350` → `82,502` → `907`); `Time windows` (`30`/`60`/`90`/`180` days) and `"Same 90 days, different start date"` drawn on a shared `0%–2%` scale; main-view stats (`About 8 in 100 delivered orders arrived late`, `Half of 90-day repeat buyers came back within about 30 days`); 4 Clue cards (delay buckets, review bands, repeat sales share, and highest/lowest repeat categories with `>= 300` eligible buyers); Email `Purchase rate` / `Spend per customer` switch; peeking bars (`End only` + `After 1`–`10` checks, `"within 10 checks"`) + **`Try 100 no-effect tests`**; Test length (`80%`/`90%` × `+0.5`/`+1`/`+2` points); **`What I would do next`** (`#next-steps`); and **`Ask the data`** (10 offline examples, SQL behind **`Show the query`**, compact table at `390px`).
- Open any CSV under [`tableau/`](../tableau) cleanly in free Tableau Desktop Public Edition, Power BI Desktop, or Looker Studio following [`tableau/BUILD_GUIDE.md`](../tableau/BUILD_GUIDE.md).

---

## ⚙ Configuration

| Setting | File | Default | Effect of Changing |
| :--- | :--- | :--- | :--- |
| `SEED` | [`src/config.py`](../src/config.py#L17) | `20260101` | Controls logistic stratified 5-fold splits and 10,000-resample Hillstrom spend bootstrap RNG |
| `MAX_LIMIT` (`sql_guard.py` / `sqlGuard.js`) | [`ai/sql_guard.py`](../ai/sql_guard.py#L56), [`web/src/ai/sqlGuard.js`](../web/src/ai/sqlGuard.js#L1) | `1000` | Maximum row cap enforced/wrapped around every guarded `SELECT` or `WITH` query |
| `MAX_LLM_CALLS` | [`.env.example`](../.env.example#L31) / `llm_client.py` | `65` | Caps cumulative uncached LLM requests per Python CLI/eval run (`60` calls needed for full uncached eval) |
| `timeout_seconds` (`execute_guarded_sql` / `duckdbClient.js`) | [`ai/sql_guard.py`](../ai/sql_guard.py#L114), [`web/src/ai/duckdbClient.js`](../web/src/ai/duckdbClient.js#L99) | `10.0s` (Py) / `5000ms` (Web) | Interrupts DuckDB execution or terminates Web Worker if exceeded |
| `MAX_QUESTION_LEN` / `SESSION_CAP` / `IP_DAILY_CAP` / `GLOBAL_DAILY_CAP` | [`api/llm.js`](../api/llm.js#L8-L12), [`askWorkbench.js`](../web/src/components/askWorkbench.js#L4-L5) | `300` / `10` / `20` / `100` | Input length gate and browser/IP/global custom query limits (`CACHE_TTL_SEC = 86400`, `LLM_TIMEOUT_MS = 15000`) |
| `funnel.snapEnabled`, `desktopMaxBeads` | [`web/src/config.json`](../web/src/config.json#L15-L19) | `true`, `1000` beads | Enables/disables ScrollTrigger stage snapping and sets initial bead pool (adaptive cap steps `1000->650->400->240->150` if frames sustain `> 20 ms`) |
| `palette` & numeric allowlists | [`web/scripts/palette_check.mjs`](../web/scripts/palette_check.mjs), [`web/src/palette.js`](../web/src/palette.js) | `13`-color Master stock + allowlisted dark tokens | Fails `npm --prefix web run build` if unapproved hex/rgba colors appear (`dark-redesign.css` uses only already-allowlisted dark colors) |

---

## 📁 Project Structure

```text
├── .github/workflows/ci.yml        # GitHub Actions CI: web Vitest/build + data-free pytest suite
├── ai/                             # Phase 8 governed Python NL-to-SQL engine & eval harness
│   ├── eval/                       # 30 benchmark Qs (questions.jsonl), GOLD_REVIEW.md, & runner (run_eval.py)
│   ├── ask.py                      # NL -> prompt -> JSON -> sql_guard -> timed DuckDB + numeric grounding check
│   ├── llm_client.py               # Ollama, OpenAI-compatible (429 retry/backoff), Anthropic, & mock providers + SHA-256 disk cache
│   ├── metrics.yml                 # Governed business metric & eligibility SQL definitions
│   ├── schema_context.py           # Inspects live DuckDB information_schema views
│   └── sql_guard.py                # Single SELECT/WITH validator, keyword/function blocklist, LIMIT <= 1000
├── api/                            # Vercel serverless function runtime (`"type": "module"`)
│   ├── llm.js                      # /api/llm CORS, Groq openai/gpt-oss-120b caller, sqlGuard check, KV/memory quota & 24h cache
│   └── package.json                # ESM marker for Vercel Node function
├── data/
│   └── MANIFEST.md                 # SHA-256 inventory & schemas for Olist (9 CSVs) & Hillstrom (gitignored raw/ & .duckdb)
├── docs/                           # Pre-registered plan, data decisions, AB test plan, memo, report, 26-claim ledger
├── figures/                        # 8 Matplotlib static PNG plots generated by Phase 7a
├── notebooks/                      # Executed Jupyter notebooks: 02_models.ipynb, 03_design.ipynb, 04_ab_analysis.ipynb
├── results/                        # Machine-readable CSV outputs (00..09) & run_metadata.json
├── sql/                            # 00_build_views.sql, 00_quality/ (7 checks), 01..13 SQL analyses
├── src/                            # Python pipeline modules (acquisition, profiling, views, OLS/Logit, sizing, Hillstrom, verification)
├── tableau/                        # 4 aggregated BI CSV extracts + BUILD_GUIDE.md
├── tests/                          # Pytest verification suite (28 tests across 4 files)
├── web/                            # Vite editorial research site + DuckDB-WASM workbench
│   ├── public/                     # Static agg_tables.json (61.1 KB), bead-poster.svg, robots.txt
│   ├── screenshots/                # 1440px/390px/fallback Chromium CDP screenshots (14 PNGs; hero, funnel, ab, ask refreshed for dark theme)
│   ├── scripts/                    # Data builders (claims/derived/examples), palette/number gates, screenshot & Lighthouse scripts
│   ├── src/
│   │   ├── ai/                     # DuckDB-WASM Worker loader (duckdbClient.js) + JS sqlGuard.js
│   │   ├── canvas/ & webgl/        # Hero canvas field (HeroRibbonCanvas.js) & OGL instanced bead shader (SceneManager.js)
│   │   ├── components/             # askWorkbench.js, peekingSim.js, dotMatrixPanel.js, studyInteractions.js, methodsLedger.js, editorialUi.js
│   │   ├── data/                   # Generated claims.json, derived.json, examples.json, metrics.json
│   │   ├── funnel/                 # Hamilton bead geometry model (funnelModel.js) & SVG coordinate overlay (funnelView.js)
│   │   └── styles/                 # Base styles (main.css) + unified dark interactive system (dark-redesign.css)
│   ├── tests/                      # Vitest suite (74 sqlGuard + parity tests, 3 funnelModel tests)
│   ├── DEPLOY.md                   # Architecture & step-by-step Vercel setup guide
│   └── vite.config.js              # Multi-entry build (index + noindex type-test routes), claim HTML injection, dev /api/llm proxy
├── .env.example                    # Local Python + Vercel Serverless env template
├── LICENSE                         # MIT (code/docs) + CC BY-NC-SA 4.0 & MineThatData non-redistribution notices
├── pytest.ini                      # Restricts testpaths=tests & registers requires_data marker
├── requirements.txt                # Pinned Python 3.13 environment dependencies (133 packages, win32 marker on pywinpty)
├── run_all.py                      # End-to-end 9-phase Python runner
└── vercel.json                     # Monorepo root Vercel build config (`web/dist` + `api/llm.js` + security headers)
```

---

## 🌐 Deployment

- **Current Target (`Vercel` via [`vercel.json`](../vercel.json)):** Deploys from repo root (`framework: null`, `installCommand: "npm --prefix web install"`, `buildCommand: "npm --prefix web run build"`, `outputDirectory: "web/dist"`), serving static CDN assets plus serverless function `api/llm.js` (`maxDuration: 30s`).
  - Live URL: [olist-retention-study.vercel.app](https://olist-retention-study.vercel.app) (`GET /api/llm` checked live -> `HTTP/1.1 200 OK`, `{"ok":true,"live_enabled":true,"model":"openai/gpt-oss-120b"}`).
- **Previous Deployment State:** Prior commit `9a0d707` included a legacy Streamlit `app/` dashboard; commit `c4488c0` removed `app/` cleanly so Vercel runs a unified Vite + Node serverless stack.
- **No Docker:** No `Dockerfile` exists; offline Python runs in a local `.venv` and web hosting runs natively on Vercel Node `20.x`/`22.x`.
- **Fork Deployment Steps:**
  1. Fork and import repository into [vercel.com/new](https://vercel.com/new) with **Root Directory** `.` and Node `20.x` or `22.x`.
  2. Set Vercel Environment Variables: `LLM_API_KEY` (Groq), `ALLOWED_ORIGIN` (your `https://<project>.vercel.app` domain), and optionally `KV_REST_API_URL` + `KV_REST_API_TOKEN` for persistent cross-instance quotas/cache.
  3. Deploy and verify `GET /api/llm` plus a local example tab (`EX01`) and one custom natural-language query.

---

## ⚡ Performance & Cost

| Dimension | Measured / Configured Figure | Source / Basis |
| :--- | :--- | :--- |
| **Offline Pipeline & Phase 8 Eval Cost** | **$0.00** (`llama3:latest` local CPU; `13` uncached API calls + `47` cache hits across `60` prompts) | [`results/08_ai_eval_summary.csv`](../results/08_ai_eval_summary.csv) & [`.env.example`](../.env.example) |
| **Web Aggregated Data Footprint** | `61,120` bytes (`~61 KB`) for [`agg_tables.json`](../web/public/data/agg_tables.json) (5 tables; lazy-loaded within `250px` of `#ask-the-data`) | File metadata + [`askWorkbench.js`](../web/src/components/askWorkbench.js#L222-L233) |
| **Static Example Tab Cost** | **0 API calls** (`EX01`–`EX10` execute locally inside browser DuckDB-WASM) | [`web/src/components/askWorkbench.js`](../web/src/components/askWorkbench.js#L282-L300) |
| **Groq Free-Tier Reference (`openai/gpt-oss-120b`)** | Documented at `30 RPM`, `1,000 RPD`, `8,000 TPM`, `200,000 TPD`; application enforces `10`/session, `20`/IP/day, `100`/global/day & `24h` cache | [`web/DEPLOY.md`](../web/DEPLOY.md#L37-L44) & [`api/llm.js`](../api/llm.js#L9-L15) |
| **On-Demand Web Audits** | Lighthouse scores can be captured locally via [`web/scripts/run_lighthouse.mjs`](../web/scripts/run_lighthouse.mjs) (not pre-recorded as repo artifacts) | [`web/scripts/run_lighthouse.mjs`](../web/scripts/run_lighthouse.mjs) |

---

## 🗺 Roadmap & Future Scope

- **Mid-Term (Weeks — NL-to-SQL & Web Robustness):**
  - Upgrade regex-based `sqlGuard` table inspection to a lightweight SQL AST parser (`sqlglot` in Python / AST tokenizer in JS) to tighten edge-case CTE/subquery checks and target Condition B's `7` syntax/scoping errors cleanly.
  - Extend `ai/metrics.yml` with explicit per-view column whitelists (preventing nonexistent column hallucinations such as `review_answer_timestamp` in `v_orders_enriched`) and `clarify` exemplars for ambiguous questions.
  - Wire Upstash/Vercel KV credentials in production for persistent cross-instance quotas/24h cache and store automated Lighthouse baselines from [`run_lighthouse.mjs`](../web/scripts/run_lighthouse.mjs).
- **Long-Term (Research & Experimentation Scope):**
  - Expand `ai/eval/questions.jsonl` from `n = 30` (`LOW_N = TRUE`) to `n >= 100` externally audited questions with third-party gold SQL review (`> 80%` power for McNemar deltas across local vs cloud weights).
  - Run a prospective randomized post-delivery experiment in an active Olist-scale marketplace (`n = 16,574` minimum for `+0.5 pp` MDE over `24.15` weeks) to test retention changes directly rather than inferring from observational regressions.

---

## ❓ FAQ / How It Works in Plain English

**1. Why is Olist 90-day repeat purchase (`1.0994%`) so much lower than raw order multiples?**  
Naive order ratios miss two details: each Olist order generates a brand-new `customer_id`, so we must group on `customer_unique_id`; and buyers whose package arrived less than 90 days before dataset cutoff (`10,848` people) have not had 90 full days to return yet. Excluding incomplete windows yields `907` repeaters out of `82,502` fair comparisons.

**2. Does late delivery force Olist customers not to come back?**  
We cannot conclude that from Olist alone. While `8+` day delays go strongly with bad reviews (`79.29%` 1–2 stars vs `9.22%` early) and 1-star first orders repeat less often (`0.8246%` vs `1.2021%` for 5-star), in multivariable logistic regression (`n = 81,937`) holding review, order value, category, and state fixed leaves late-flag odds non-significant (`OR = 0.8821`, `p = 0.405`, AUC `0.5648`). Olist lacks randomized assignments.

**3. Why is the Hillstrom email A/B test in an Olist retention repo?**  
Olist has zero randomized experiments. Including Kevin Hillstrom's randomized US campaign (`n = 64,000`) demonstrates complete experimentation craft — SRM verification, pre-treatment balance (`max |SMD| = 0.016`), Holm multiplicity control, and break-even spend bootstrap — while clearly stating it comes from a different company, country, and time period and does not predict Olist lift.

**4. Why does clicking pre-computed questions in "Ask the data" cost zero API calls?**  
All 10 preset queries execute cleanly inside `@duckdb/duckdb-wasm` in your own browser against 5 pre-aggregated summary tables loaded from [`/data/agg_tables.json`](../web/public/data/agg_tables.json) (`61.1 KB`). Nothing leaves your machine unless you type and submit a custom natural-language question.

**5. Why did an open-weight 8B model (`llama3:latest`) score 50.0% instead of 95%+ on Phase 8?**  
Half of the evaluation set tests non-trivial multi-cohort joins, window eligibility filters, refusal of adversarial prompts, and deliberate underspecified metric ambiguity (`n = 30`). Adding `metrics.yml` moved the 4 adversarial questions from `1/4` to `4/4` (`LOW_N = TRUE`), which is far too small a sample to prove adversarial safety on its own — deterministic guard rules are checked separately by the 71-case Python/JS parity test suite (`sql_guard.py` / `sqlGuard.js`).

**6. How do numbers on the web monograph stay synchronized with the SQL tables?**  
At every `vite build`, [`build_claims.mjs`](../web/scripts/build_claims.mjs) and [`build_derived.mjs`](../web/scripts/build_derived.mjs) parse `results/*.csv` and `docs/CLAIMS_LEDGER.md` into JSON, and [`check_numbers.mjs`](../web/scripts/check_numbers.mjs) verifies all `424` numeric tokens in compiled `web/dist/index.html` trace back to verified data files rather than hand-typed copy.

---

<details>
<summary><strong>💼 Resume & Interview Kit (Expandable)</strong></summary>

### 3 Resume Bullets
- **Built an end-to-end marketplace retention & experimentation engine** across `99,441` Olist orders using DuckDB SQL and Python (`statsmodels`), enforcing `customer_unique_id` deduplication, child-table pre-aggregation, and 90-day right-censoring to diagnose `1.0994%` (`907/82,502`) baseline repeat buying alongside HC3 OLS (`-1.7247` review stars on late delivery, `n=95,824`) and powered A/B sizing (`16,574` buyers / `24.15` weeks for `+0.5 pp` MDE).
- **Implemented a full randomized A/B & sequential risk suite (`n = 64,000` Hillstrom + `1,000` Monte Carlo trials)** spanning SRM (`χ² = 0.2025`, `p = 0.9037`), 18 pre-treatment covariate SMDs (`< 0.02`), Holm-adjusted lifts (`+0.6805 pp`, `p = 3.05e-13`), 10,000-resample spend bootstrapping (`+$769.83/1k` Mens), and sequential peeking simulations showing false-positive inflation from `4.80%` to `19.60%`.
- **Engineered and benchmarked a governed NL-to-SQL system across Python CLI & a zero-PII DuckDB-WASM/Vercel web app**, synchronizing a `71`-fixture read-only SQL guard parity suite between Python and JS, running local Ollama evaluations (`36.67%` -> `50.00%` across `n = 30` Qs with `metrics.yml`), and shipping a dark interactive WebGL + SVG data study with a viewport-synced 1,000-dot panel backed by `424`-token automated build verification.

### 30-Second Pitch
> "I analyzed `99,441` Olist e-commerce orders and found that after proper customer-level deduplication and 90-day right-censoring, only about 11 in every 1,000 buyers buy again within 90 days. Because observational data can't establish causality, I paired HC3 statistical models and multi-month experiment sizing with a complete external A/B workflow and peeking simulator, then exposed the aggregated insights in a Vite + WebGL monograph featuring in-browser DuckDB-WASM and a dual-guarded NL-to-SQL workbench."

### 2-Minute Walkthrough Script
1. **Data Integrity First (`0:00–0:30`):** Explain the two classic Olist traps (`order_id` fan-out across items/payments/reviews and per-order `customer_id`), how `sql/00_build_views.sql` pre-aggregates child rows before joining, and why `07_orders_have_items.sql` openly logs `775` raw itemless (`mostly canceled`) orders.
2. **Retention & Causal Restraint (`0:30–1:00`):** Highlight `repeat_90d = 1.0994%` (`82,502` eligible; `10,848` censored), late delivery association (`8.11%` late; `79.29%` 1–2 star reviews when 8+ days late), low Logistic CV-AUC (`0.5648`), and why an experiment sized at `16,574` buyers (`24.15` weeks) would be needed to detect a `+0.5 pp` lift.
3. **A/B Workflow & Peeking Demonstration (`1:00–1:30`):** Walk through Hillstrom (`n=64,000`, separate external retailer demonstrating methodology) with SRM/SMD/Holm/bootstrap, plus the interactive 10-look simulator exposing `19.60%` false-alarm inflation.
4. **Governed NL-to-SQL & Web Delivery (`1:30–2:00`):** Cover `ai/metrics.yml` + `sql_guard` parity (`71` shared Python/JS vectors), the `$0` Ollama eval (`36.67%` -> `50%`, `n = 30`, with `4` adversarial prompts too few to be conclusive), and the Vercel bundle running `61 KB` aggregated tables inside browser DuckDB-WASM.

### 3 Hardest Technical Problems Solved
1. **Fan-Out + Midnight Timestamp Artifact in Olist Delays:** Joining raw `order_items`/`payments`/`reviews` multiplied rows, while `order_estimated_delivery_date` at `00:00:00` made same-day deliveries satisfy `delay_days > 0`. *Fix:* Isolated `v_order_*_agg` CTEs per order grain before joining and separated continuous `delay_days > 0` (`is_late`) from calendar-date `delay_bucket`, logging all `1,292` boundary rows cleanly.
2. **Synchronized WebGL Bead Physics vs Viewport Budgeting & Overlap:** The previous pinned funnel overflowed `768px`–`900px` heights due to in-pin cards and physics piles clumping at band bottoms. *Fix:* Replaced physics simulation with precomputed Hamilton allocations (`[30, 31, 109, 821, 9]`) and seeded uniform band sampling mirrored cleanly between an orthographic OGL instanced shader (`SceneManager.js`) and DOM SVG (`funnelView.js`), constrained inside `100svh` with readable `<700px` horizontal bars on mobile.
3. **Zero-PII Cross-Runtime NL-to-SQL Parity & Build Verification:** Keeping client, serverless Vercel proxy, and Python engine aligned without exposing `82 MB` DuckDB locally or keys in frontend JS. *Fix:* Ported regex/allowlist rules cleanly (`71` JSON parity vectors tested in both `pytest` and `vitest`), cached 24h responses + daily UTC quotas in `api/llm.js`, and enforced `check_numbers.mjs` on compiled HTML.

### 8 Likely Interview Questions & Repo-Grounded Answers
1. **Why exclude `10,848` customers instead of computing repeat rates on all `93,350` delivered buyers?** Because first-time buyers arriving within the last 90 days of the dataset did not have 90 full days to repurchase; including them biases `repeat_90d` downward mathematically.
2. **Why keep Hillstrom if it isn't from Olist?** Olist lacks randomized treatments; Hillstrom provides randomized ground truth (`64,000` users) to exercise SRM (`p = 0.9037`), covariate balance (`|SMD| <= 0.016`), Holm testing, and break-even economics while keeping zero causal claims on Olist.
3. **Why did `is_late` drop to non-significance (`p = 0.405`) in logistic regression even though delayed orders have low reviews?** Once `review_score` (`OR = 1.1186`, `p = 0.0052`), order value, category, and state are controlled for, lateness adds little direct explanatory power over low baseline repetition (`1.1%` event rate, AUC `0.5648`).
4. **How do you block SQL injection and arbitrary file access in DuckDB / DuckDB-WASM?** Dual runtime validation (`sql_guard.py` + `sqlGuard.js`): comments/multi-statements rejected, leading `SELECT`/`WITH` required, `24` keywords & `13` DuckDB I/O functions rejected, system schemas blocked, web tables restricted to `5` `agg_*` views, `LIMIT <= 1000` enforced, plus read-only connection & `5s`/`10s` timeouts.
5. **What happened when `metrics.yml` was added in Phase 8?** The 4 adversarial smoke-test questions moved from `1/4` to `4/4` (`LOW_N = TRUE`, too few to prove safety alone) and overall score moved `36.67%` -> `50.00%` (`n=30`, McNemar `p = 0.21875`). Remaining failures shifted to CTE column scoping (`Q11`, `Q13`) rather than safety leaks.
6. **What did an eval failure teach you about strict automated grading?** In Condition B `Q14`, `llama3:latest` computed the exact `repeat_90d` formula (`AVG(repeat_90d)`), yet failed exact `DataFrame` shape matching because it omitted the `COUNT(*) AS n` column — exposing how rigid tuple comparison undercounts semantically valid answers without flexible schema checks.
7. **How does your web UI prevent stale hardcoded numbers or palette drift?** `vite build` parses raw CSV outputs and `CLAIMS_LEDGER.md` into `claims.json`/`derived.json`, then `check_numbers.mjs` checks every numeric token in compiled `web/dist/index.html` (`424` tokens verified), while `palette_check.mjs` scans source color literals (`927` literals across `27` files; `0` unapproved colors).
8. **What would you prioritize next for a production analytics team?** Upgrade regex SQL inspection to a full AST parser (`sqlglot`), expand the NL-to-SQL gold set past `n = 30` (`LOW_N = TRUE`) with independent reviewers, configure persistent Upstash Redis KV in production, and run an actual post-delivery Olist-style field experiment.

### Skills Demonstrated
`SQL Modeling (DuckDB CTEs, Anti-Fan-Out, Cohort Windowing)` · `Experiment Design & Power Sizing` · `Causal & Observational Discipline` · `Monte Carlo Peeking & Bootstrap Simulation` · `Econometrics (statsmodels HC3 OLS/GLM, VIF, Cross-Validation)` · `LLM Governance & Evals (McNemar Test, Error Taxonomy, Grounding)` · `Client-Side DuckDB-WASM & Web Workers` · `WebGL / OGL / GSAP Scroll Choreography` · `Vercel Serverless API & Security Controls` · `Reproducible Testing (pytest + Vitest + GitHub Actions)`

</details>

---

<details>
<summary><strong>🤖 PROJECT_CONTEXT (Single-Shot Machine Context — YAML)</strong></summary>

```yaml
project:
  name: olist-retention-experimentation
  purpose: Diagnosing marketplace repeat-purchase attrition, sizing randomized retention tests, demonstrating A/B verification, and serving governed NL-to-SQL offline & in browser DuckDB-WASM.
  author: Yagas Vashist
  repo: https://github.com/dummycodertech/marketplace-retention-experiment-design
  live_url: https://olist-retention-study.vercel.app
  license: MIT (code/docs); Olist CC BY-NC-SA 4.0 & Hillstrom non-redistribution notices
architecture:
  offline_pipeline: Python 3.13.5 + DuckDB 2.0.1 (data/olist.duckdb) -> sql/00_build_views & Q1-Q13 -> statsmodels HC3 OLS/GLM, NormalIndPower, Hillstrom AB -> results/*.csv + figures/*.png
  ai_governance: ai/schema_context.py + ai/metrics.yml + ai/llm_client.py (Ollama/Groq/Anthropic/Mock) + ai/sql_guard.py + ai/ask.py + ai/eval/run_eval.py (n=30)
  web_frontend: Vite 6.2.0 + OGL WebGL + GSAP ScrollTrigger + @duckdb/duckdb-wasm (5 zero-PII agg_* tables from 61.1 KB web/public/data/agg_tables.json)
  serverless_proxy: Vercel api/llm.js -> Groq openai/gpt-oss-120b (CORS, 300-char limit, JS sqlGuard allowlist, 20/IP/day & 100/global/day quotas, 24h KV/memory cache)
verified_results:
  olist_baseline: repeat_90d=1.0994% (907/82,502 eligible; 10,848 right-censored from 93,350 delivered buyers; 99,441 raw orders)
  olist_delay_impact: 8.1124% late (7,826/96,470); OLS is_late=-1.7247 review stars (n=95,824); Logit 5-fold OOF AUC=0.5648 (n=81,937, 904 events)
  olist_power_sizing: 16,574 total buyers (24.15 wks including 90d tail) for +0.5 pp MDE at 80% power, steady traffic 1,467.89/wk
  hillstrom_external_ab: n=64,000; SRM p=0.9037; Mens conv +0.6805 pp (Holm p=3.05e-13); Womens conv +0.3111 pp (Holm p=1.57e-4); does NOT test Olist hypothesis
  peeking_simulation: 10 looks under null inflates false positives to 19.60% vs 4.80% fixed-horizon (n=20,000/arm, 1,000 trials)
  ai_eval: ollama:llama3:latest n=30 -> Condition A 36.67% (11/30) vs Condition B (+metrics.yml) 50.00% (15/30), McNemar exact p=0.21875 (LOW_N=TRUE)
  tests: 28 passed (pytest -q locally; 23 passed under pytest -m "not requires_data"); 77 passed (Vitest); 927 color literals / 27 files (0 unapproved, 804 report-only off-13); 424 HTML numeric tokens verified
key_tradeoffs:
  - Ships 5 pre-aggregated summary tables (61.1 KB JSON) rather than 82.3 MB olist.duckdb to browser (prevents row/PII queries on web)
  - 90d right-censoring excludes 10,848 buyers; estimated delivery midnight timestamp leaves 1,292 same-day boundary orders
  - Olist findings remain strictly observational; Hillstrom external validity explicitly scoped out
roadmap_headlines:
  - Replace regex SQL table inspection with AST parsing (sqlglot) & column-level schema allowlists
  - Expand NL-to-SQL eval past n=30 with independent gold labeling
  - Configure persistent Upstash Redis KV in Vercel production
```

</details>

---

## 📚 References, Acknowledgements, License & Author

- **Olist Brazilian E-Commerce Public Dataset:** [Kaggle (`olistbr/brazilian-ecommerce`)](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce), credit to Olist & Andre Sionek, licensed **CC BY-NC-SA 4.0**.
- **Hillstrom E-Mail Analytics Challenge:** Kevin Hillstrom (*MineThatData E-Mail Analytics And Data Mining Challenge*). Exact URL and SHA-256 metadata documented in [`data/MANIFEST.md`](../data/MANIFEST.md).
- **Open-Source Ecosystem:** DuckDB & DuckDB-WASM, pandas, NumPy, SciPy, statsmodels, Matplotlib, Vite, Vitest, OGL, GSAP, Lenis, Ollama, and Fontsource (`Newsreader`, `IBM Plex Sans`, `JetBrains Mono`).
- **License:** Original code, SQL queries, notebooks, and documentation are licensed under the **MIT License** ([`LICENSE`](../LICENSE)). External datasets are **not** redistributed in Git.
- **Author:** Yagas Vashist — [GitHub Repository](https://github.com/dummycodertech/marketplace-retention-experiment-design)
