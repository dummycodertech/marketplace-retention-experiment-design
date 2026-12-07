# Deployment Guide — Olist Retention Study Web Workbench

This site combines a static Vite frontend (`web/dist`) containing a self-hosted 5-table aggregated dataset (`/data/agg_tables.json`, ~61 KB, hydrated into `@duckdb/duckdb-wasm` inside a browser Web Worker, zero PII) with a stateless Vercel serverless proxy (`/api/llm.js`) for live natural-language-to-SQL generation via Groq (`openai/gpt-oss-120b`).

---

## 1. Architecture Overview

- **Static Frontend (`web/dist`)**:
  - Main study & interactive modules served from static CDN assets (`Newsreader`, `IBM Plex Sans`, and `JetBrains Mono` self-hosted `.woff2` Latin fonts — no Google Fonts requests).
  - Internal typography specimen pages (`/type-test` and `/type-test/mono`) carry `<meta name="robots" content="noindex, nofollow">`, `X-Robots-Tag: noindex, nofollow` in `vercel.json`, and `Disallow: /type-test` in `web/public/robots.txt`.
  - `@duckdb/duckdb-wasm` and `/data/agg_tables.json` (~61 KB aggregated-only dataset of `agg_monthly`, `agg_category`, `agg_state`, `agg_payment_type`, `agg_delay_bucket`, with zero binary `.duckdb` tracked in git) are lazy-loaded only when the user scrolls near or interacts with **#ask-the-data**. Pre-computed examples execute locally with zero API calls.
- **Stateless Serverless Proxy (`api/llm.js`)**:
  - Reads credentials strictly from server environment variables (`LLM_API_KEY` or `GROQ_API_KEY`). No secrets exist in `web/`, `vercel.json`, or `dist/`.
  - Enforces strict CORS (`ALLOWED_ORIGIN` / matching deployment `Host`), 300-character input cap, server-authored schema + metric rules prompt, 15s upstream timeout, `reasoning_effort: "low"`, and automatic empty-content retry once cleanly at `max_completion_tokens: 2500`.
  - Validates generated SQL through `web/src/ai/sqlGuard.js` before caching (24h normalized TTL) or returning to the browser, where `duckdbClient.js` re-validates allowlisted `agg_*` tables, read-only rules, `LIMIT <= 1000`, and a 5s query execution timeout.

---

## 2. Environment Variables (Vercel Project Settings)

Set these in **Vercel Dashboard -> Settings -> Environment Variables** (never commit values to git):

| Variable | Required | Description / Example |
|---|---|---|
| `LLM_API_KEY` | Yes (for live Q&A) | Groq API key (`GROQ_API_KEY` is also accepted as a fallback) |
| `LLM_BASE_URL` | No | Defaults to `https://api.groq.com/openai/v1` |
| `MODEL_NAME` | No | Defaults to `openai/gpt-oss-120b` |
| `ALLOWED_ORIGIN` | Recommended | Comma-separated production origin(s), e.g. `https://your-site.vercel.app` |
| `KV_REST_API_URL` | Optional | Vercel KV / Upstash Redis REST URL for durable shared quota & 24h cache across cold starts |
| `KV_REST_API_TOKEN` | Optional | Corresponding Vercel KV / Upstash REST token (falls back cleanly to per-instance memory if omitted) |

---

## 3. Quotas & Groq Rate Limits

- **Application-level caps enforced in `/api/llm.js` & UI**:
  - **10** custom queries per browser session (`sessionStorage`)
  - **20** custom queries per hashed IP per UTC day
  - **100** custom queries globally per UTC day
  - Identical normalized questions within **24 hours** serve from cache without consuming user quota or Groq tokens.
  - Pre-computed examples run 100% locally in DuckDB-WASM with **zero calls** to `/api/llm`.
- **Groq Free-Tier Reference Limits (`openai/gpt-oss-120b`)**:
  - `30 RPM`, `1,000 RPD`, `8,000 TPM`, `200,000 TPD` (per organization; see `https://console.groq.com/docs/rate-limits` and check live caps at `https://console.groq.com/settings/limits`). Free-tier requests are subject to Groq privacy/retention terms, reflected in the `#ask-the-data` footer disclosure.

---

## 4. Build, Verification & Local Development

```bash
# Install dependencies (from web/)
npm --prefix web install

# Run unit + SQL-guard parity test suite (74 tests)
npm --prefix web run test

# Regenerate data artifacts, verify 13-color + 764-token palette rules,
# verify numeric traceability against claims.json/derived.json, and build web/dist
npm --prefix web run build

# Local development server (mounts /api/llm dev middleware using repo-root .env cleanly)
npm --prefix web run dev

# Preview static production bundle locally (without serverless /api/llm unless Vercel CLI used)
npm --prefix web run preview
```

For full Vercel serverless preview locally: install the Vercel CLI (`npm i -g vercel`) and run `vercel dev` from the repository root.

---

## 5. Step-by-Step Deployment on Vercel

1. **Import Repository in Vercel:** Go to [vercel.com/new](https://vercel.com/new), import `dummycodertech/marketplace-retention-experiment-design`, and keep **Root Directory** as `.` (repo root, so Vercel picks up both `web/` and `api/llm.js`).
2. **Build & Output Settings:** Keep the auto-read settings from `vercel.json` (`Framework Preset: Other`, `Install Command: npm --prefix web install`, `Build Command: npm --prefix web run build`, `Output Directory: web/dist`), and ensure **Node.js Version** is `20.x` or `22.x` under **Project Settings -> General**.
3. **Add Environment Variables (`Project Settings -> Environment Variables`):**
   - `LLM_API_KEY` = your Groq API key (`https://console.groq.com/keys`)
   - `ALLOWED_ORIGIN` = your deployed production URL (e.g. `https://<your-project>.vercel.app`, comma-separated if adding a custom domain)
   - Optional (recommended for persistent cross-instance quotas/24h cache): `KV_REST_API_URL` and `KV_REST_API_TOKEN` from Upstash Redis / Vercel Marketplace Redis
4. **Deploy & Verify:** Click **Deploy**, then check `GET https://<your-project>.vercel.app/api/llm` returns `{"ok":true,"live_enabled":true,"model":"openai/gpt-oss-120b"}` and test an **Ask the data** example + a custom question in the browser.
