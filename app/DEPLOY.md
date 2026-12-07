# Deploying the Streamlit NL-to-SQL Demo (`app/DEPLOY.md`)

This guide explains how to deploy the zero-cost public demo on **Streamlit Community Cloud** (`share.streamlit.io`).

---

## 1. Prerequisites
- Push the repository to GitHub (including `app/streamlit_app.py`, `app/demo_engine.py`, `app/requirements.txt`, `app/data/demo.duckdb`, `app/cache/`, `ai/ask.py`, `ai/sql_guard.py`, `ai/llm_client.py`, `ai/schema_context.py`, `src/config.py`).
- `app/data/demo.duckdb` contains **only** the 5 pre-aggregated summary tables (`agg_monthly`, `agg_category`, `agg_state`, `agg_payment_type`, `agg_delay_bucket`) — **zero** customer IDs, order-level rows, or review text.
- `.gitignore` excludes `.env`, `kaggle.json`, `app/.streamlit/secrets.toml`, and `app/quota_state.json`.

---

## 2. Streamlit Community Cloud Setup
1. Sign in at [share.streamlit.io](https://share.streamlit.io) with your GitHub account.
2. Click **New app** and select:
   - **Repository:** `dummycodertech/marketplace-retention-experiment-design`
   - **Branch:** `main`
   - **Main file path:** `app/streamlit_app.py`
   - **Dependencies:** Keep `app/requirements.txt` (or root `requirements.txt`).
3. Open **Advanced settings -> Secrets** and paste your TOML secrets (never commit keys to git):

### Free Cloud LLM Secrets Configuration (TOML)
For a **100% free live cloud LLM** (e.g., Groq free tier or Google Gemini free tier):
```toml
LLM_PROVIDER = "openai_compatible"
LLM_BASE_URL = "https://api.groq.com/openai/v1"
MODEL_NAME = "openai/gpt-oss-120b"
LLM_API_KEY = "YOUR_FREE_GROQ_OR_GEMINI_KEY"
```

Or deploy in **zero-API-key offline mode** (10 examples run from `app/cache/`; custom prompts use `DemoMockClient`):
```toml
LLM_PROVIDER = "mock"
MODEL_NAME = "mock-demo"
LLM_API_KEY = ""
```

4. Click **Deploy**.

---

## 3. Local Run (Windows PowerShell)
```powershell
.\.venv\Scripts\python.exe -m streamlit run app/streamlit_app.py
```

---

## 4. Known Free-Tier Limits
- **App sleeps when idle:** Streamlit Community Cloud puts idle free apps to sleep after inactivity; cold wake-up takes ~15–30 seconds.
- **Ephemeral local disk on reboot:** `app/quota_state.json` and runtime cache files live on container-local storage and reset on container restart/redeploy (`app/cache/examples_manifest.json` persists from git).
- **Rate limits & daily caps:** Built-in caps (`10` live queries/session, `20`/IP/day, `100` global/day) protect free-tier API budgets; once reached, `"Demo quota reached, try the example questions."` is shown while all 10 pre-cached example questions continue to work with zero API calls.
- **Upstream API rate limits:** Free-tier Groq/Gemini APIs enforce tokens-per-minute and requests-per-day limits (`OpenAICompatibleClient` includes automatic `HTTP 429` retry backoff).
