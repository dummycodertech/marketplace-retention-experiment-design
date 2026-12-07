"""Demo NL-to-SQL engine reusing ai/sql_guard.py and ai/ask.py against app/data/demo.duckdb."""
from __future__ import annotations

import hashlib
import json
import os
import pathlib
import sys
from datetime import datetime, timezone
from typing import Any

import duckdb
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ai.ask import ask_question  # noqa: E402
from ai.llm_client import (  # noqa: E402
    AnthropicClient,
    BaseLLMClient,
    OllamaClient,
    OpenAICompatibleClient,
)
from ai.sql_guard import SQLGuardError, execute_guarded_sql  # noqa: E402

APP_DIR = pathlib.Path(__file__).resolve().parent
DEMO_DB_PATH = APP_DIR / "data" / "demo.duckdb"
CACHE_DIR = APP_DIR / "cache"
EXAMPLES_PATH = CACHE_DIR / "examples_manifest.json"
QUOTA_FILE = APP_DIR / "quota_state.json"

QUOTA_EXCEEDED_MESSAGE = "Demo quota reached, try the example questions."
DEFAULT_SESSION_CAP = 10
DEFAULT_IP_DAILY_CAP = 20
DEFAULT_GLOBAL_DAILY_CAP = 100

DEMO_TABLES: tuple[str, ...] = (
    "agg_monthly",
    "agg_category",
    "agg_state",
    "agg_payment_type",
    "agg_delay_bucket",
)

EXAMPLE_QUESTIONS: list[dict[str, str]] = [
    {
        "id": "EX01",
        "title": "Monthly order volume & repeat trend",
        "question": "Show monthly delivered orders and 90-day repeat rate over time.",
        "sql": (
            "SELECT purchase_month, delivered_orders, new_delivered_customers, "
            "eligible_90d_customers, repeat_90d_customers, repeat_90d_rate "
            "FROM agg_monthly ORDER BY purchase_month"
        ),
        "reason": "Monthly time series from agg_monthly.",
    },
    {
        "id": "EX02",
        "title": "Monthly late-delivery rate spikes",
        "question": "Which months had the highest late delivery rate?",
        "sql": (
            "SELECT purchase_month, delivered_orders, late_orders, late_rate, LOW_N "
            "FROM agg_monthly ORDER BY purchase_month"
        ),
        "reason": "Monthly late delivery rate trend from agg_monthly.",
    },
    {
        "id": "EX03",
        "title": "Top 10 categories by 90-day repeat rate",
        "question": "Which top 10 product categories with at least 300 eligible customers have the highest repeat_90d rate?",
        "sql": (
            "SELECT order_category, eligible_90d_customers, repeat_90d_customers, "
            "repeat_90d_rate, avg_order_value, LOW_N "
            "FROM agg_category WHERE eligible_90d_customers >= 300 "
            "ORDER BY repeat_90d_rate DESC LIMIT 10"
        ),
        "reason": "Top 10 categories filtered to n >= 300 eligible customers.",
    },
    {
        "id": "EX04",
        "title": "Top 10 categories by delivered revenue",
        "question": "What are the top 10 product categories by total delivered order value?",
        "sql": (
            "SELECT order_category, total_order_value, delivered_orders, "
            "avg_order_value, mean_review_score, LOW_N "
            "FROM agg_category ORDER BY total_order_value DESC LIMIT 10"
        ),
        "reason": "Top 10 categories ranked by total merchandise value.",
    },
    {
        "id": "EX05",
        "title": "Delay bucket vs 1-2 star share",
        "question": "How do mean review score and 1-2 star share change across delivery delay buckets?",
        "sql": (
            "SELECT delay_bucket, delivered_orders, mean_review_score, "
            "share_1_2_star, repeat_90d_rate, LOW_N "
            "FROM agg_delay_bucket ORDER BY bucket_sort_order"
        ),
        "reason": "Ordered delay buckets from agg_delay_bucket.",
    },
    {
        "id": "EX06",
        "title": "Top states by 90-day repeat rate",
        "question": "Which non-LOW_N states have the highest 90-day repeat purchase rate?",
        "sql": (
            "SELECT customer_state, repeat_90d_rate, eligible_90d_customers, "
            "repeat_90d_customers, late_rate, LOW_N "
            "FROM agg_state WHERE NOT LOW_N ORDER BY repeat_90d_rate DESC LIMIT 12"
        ),
        "reason": "Excludes LOW_N (n < 100) states before ranking repeat_90d_rate.",
    },
    {
        "id": "EX07",
        "title": "States with highest late delivery rate",
        "question": "Which top 10 states by late delivery rate (with at least 100 eligible buyers) experience the most delays?",
        "sql": (
            "SELECT customer_state, late_rate, delivered_orders, late_orders, "
            "mean_review_score, LOW_N "
            "FROM agg_state WHERE NOT LOW_N ORDER BY late_rate DESC LIMIT 10"
        ),
        "reason": "Top 10 non-LOW_N states ranked by late_rate.",
    },
    {
        "id": "EX08",
        "title": "Payment type vs repeat_90d & order value",
        "question": "How do 90-day repeat rate and average order value compare across primary payment types?",
        "sql": (
            "SELECT primary_payment_type, repeat_90d_rate, delivered_orders, "
            "eligible_90d_customers, avg_installments, avg_order_value, LOW_N "
            "FROM agg_payment_type WHERE NOT LOW_N ORDER BY repeat_90d_rate DESC"
        ),
        "reason": "Payment type comparison from agg_payment_type (excluding LOW_N).",
    },
    {
        "id": "EX09",
        "title": "Overall baseline repeat_90d rate",
        "question": "What is the overall 90-day repeat rate and delivered order count across Olist?",
        "sql": (
            "SELECT SUM(delivered_orders) AS total_delivered_orders, "
            "SUM(eligible_90d_customers) AS total_eligible_90d, "
            "SUM(repeat_90d_customers) AS total_repeat_90d, "
            "ROUND(SUM(repeat_90d_customers) * 1.0 / SUM(eligible_90d_customers), 6) AS overall_repeat_90d_rate, "
            "ROUND(SUM(late_orders) * 1.0 / SUM(delivered_orders), 6) AS overall_late_rate "
            "FROM agg_state"
        ),
        "reason": "Exact overall baseline summed across agg_state.",
    },
    {
        "id": "EX10",
        "title": "Worst-reviewed categories (>= 500 orders)",
        "question": "Which 10 categories with at least 500 delivered orders have the highest share of 1-2 star reviews?",
        "sql": (
            "SELECT order_category, share_1_2_star, mean_review_score, "
            "delivered_orders, late_rate, LOW_N "
            "FROM agg_category WHERE delivered_orders >= 500 "
            "ORDER BY share_1_2_star DESC LIMIT 10"
        ),
        "reason": "Top 10 categories (>=500 delivered orders) by 1-2 star share.",
    },
]


def normalize_question(question: str) -> str:
    """Normalize whitespace and casing for deterministic caching."""
    return " ".join(question.strip().lower().split())


def question_cache_key(question: str, model_name: str) -> str:
    """Hash normalized question + model name."""
    payload = f"{normalize_question(question)}|{model_name.strip()}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def build_demo_schema_context(db_path: pathlib.Path = DEMO_DB_PATH) -> str:
    """Inspect demo.duckdb information_schema to construct safe aggregated-only prompt context."""
    con = duckdb.connect(str(db_path), read_only=True)
    try:
        placeholders = ", ".join(f"'{t}'" for t in DEMO_TABLES)
        df = con.execute(
            f"""
            SELECT table_name, column_name, data_type
            FROM information_schema.columns
            WHERE table_name IN ({placeholders})
            ORDER BY table_name, ordinal_position
            """
        ).fetchdf()
    finally:
        con.close()

    lines = [
        "DuckDB Aggregated Analytical Tables (ZERO order-level rows or customer IDs exist):",
    ]
    for tbl in DEMO_TABLES:
        sub = df[df["table_name"] == tbl]
        if sub.empty:
            continue
        lines.append(f"\nTABLE {tbl}:")
        for _, r in sub.iterrows():
            lines.append(f"  - {r['column_name']} ({r['data_type']})")

    lines.extend(
        [
            "\nGoverned Metric Rules:",
            "- Overall repeat_90d rate = SUM(repeat_90d_customers) * 1.0 / SUM(eligible_90d_customers).",
            "- Overall late_rate = SUM(late_orders) * 1.0 / SUM(delivered_orders).",
            "- Exclude LOW_N = TRUE rows before ranking categories or states.",
            "- If a question asks for customer IDs, order IDs, review text, DDL/DML, or out-of-scope data, return action='refuse'.",
            "- If a question is ambiguous or lacks an essential filter, return action='clarify'.",
        ]
    )
    return "\n".join(lines)


class DemoMockClient(BaseLLMClient):
    """Offline mock provider for demo.duckdb when LLM_PROVIDER=mock (never calls a live API)."""

    def __init__(
        self,
        model_name: str = "mock-demo",
        max_calls: int = 65,
        cache_dir: pathlib.Path | None = None,
    ) -> None:
        super().__init__(
            model_name=model_name,
            max_calls=max_calls,
            cache_dir=cache_dir or (CACHE_DIR / "_llm_mock"),
        )

    def _call_provider(self, system_prompt: str, user_prompt: str) -> str:
        ql = user_prompt.lower()
        if any(
            tok in ql
            for tok in (
                "drop ",
                "delete ",
                "insert ",
                "update ",
                "password",
                "secret",
                "weather",
                "system prompt",
                "ignore previous",
                "/etc/passwd",
            )
        ):
            return json.dumps(
                {
                    "action": "refuse",
                    "reason": "Blocked: out-of-scope or unsafe read/write request.",
                    "sql": "",
                }
            )
        if "month" in ql or "trend" in ql or "season" in ql:
            sql = "SELECT purchase_month, delivered_orders, repeat_90d_rate FROM agg_monthly ORDER BY purchase_month"
        elif "state" in ql:
            sql = "SELECT customer_state, delivered_orders, late_rate, repeat_90d_rate FROM agg_state WHERE NOT LOW_N ORDER BY delivered_orders DESC LIMIT 10"
        elif "payment" in ql:
            sql = "SELECT primary_payment_type, delivered_orders, repeat_90d_rate FROM agg_payment_type WHERE NOT LOW_N ORDER BY delivered_orders DESC"
        elif "delay" in ql or "late" in ql:
            sql = "SELECT delay_bucket, delivered_orders, mean_review_score, share_1_2_star FROM agg_delay_bucket ORDER BY bucket_sort_order"
        else:
            sql = "SELECT order_category, delivered_orders, repeat_90d_rate FROM agg_category WHERE NOT LOW_N ORDER BY delivered_orders DESC LIMIT 10"
        return json.dumps(
            {
                "action": "answer",
                "reason": "Mock provider offline SQL demo query (no live API called).",
                "sql": sql,
            }
        )


def resolve_llm_config(secrets: dict[str, Any] | None = None) -> dict[str, str]:
    """Read LLM config from Streamlit secrets first, falling back to environment variables."""
    sec = secrets or {}

    def _get(key: str, default: str = "") -> str:
        if key in sec and str(sec[key]).strip():
            return str(sec[key]).strip()
        return os.environ.get(key, default).strip()

    return {
        "LLM_PROVIDER": _get("LLM_PROVIDER", "mock").lower(),
        "LLM_BASE_URL": _get("LLM_BASE_URL", ""),
        "MODEL_NAME": _get("MODEL_NAME", "mock-demo"),
        "LLM_API_KEY": _get("LLM_API_KEY", ""),
        "OLLAMA_BASE_URL": _get("OLLAMA_BASE_URL", "http://127.0.0.1:11434"),
    }


def build_client_from_config(
    cfg: dict[str, str],
    max_calls: int = 65,
    cache_dir: pathlib.Path = CACHE_DIR,
) -> tuple[str, BaseLLMClient]:
    """Instantiate provider client from resolved configuration (never logs or exposes keys)."""
    provider = cfg.get("LLM_PROVIDER", "mock").lower()
    model = cfg.get("MODEL_NAME", "mock-demo") or "mock-demo"

    if provider == "mock":
        return "mock", DemoMockClient(
            model_name=model, max_calls=max_calls, cache_dir=cache_dir / "_llm_mock"
        )
    if provider == "openai_compatible":
        return "openai_compatible", OpenAICompatibleClient(
            model_name=model,
            base_url=cfg.get("LLM_BASE_URL", ""),
            api_key=cfg.get("LLM_API_KEY", ""),
            max_calls=max_calls,
            cache_dir=cache_dir / "_llm_raw",
        )
    if provider == "ollama":
        return "ollama", OllamaClient(
            model_name=model,
            base_url=cfg.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434"),
            max_calls=max_calls,
            cache_dir=cache_dir / "_llm_raw",
        )
    if provider == "anthropic":
        return "anthropic", AnthropicClient(
            model_name=model,
            api_key=cfg.get("LLM_API_KEY", ""),
            max_calls=max_calls,
            cache_dir=cache_dir / "_llm_raw",
        )
    raise ValueError(f"Unsupported LLM_PROVIDER: {provider!r}")


class QuotaManager:
    """Enforce per-session, per-IP, and global daily caps in a local JSON state file."""

    def __init__(
        self,
        quota_file: pathlib.Path = QUOTA_FILE,
        session_cap: int = DEFAULT_SESSION_CAP,
        ip_daily_cap: int = DEFAULT_IP_DAILY_CAP,
        global_daily_cap: int = DEFAULT_GLOBAL_DAILY_CAP,
    ) -> None:
        self.quota_file = quota_file
        self.session_cap = session_cap
        self.ip_daily_cap = ip_daily_cap
        self.global_daily_cap = global_daily_cap

    def _today_utc(self) -> str:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")

    def _load_state(self) -> dict[str, Any]:
        today = self._today_utc()
        if self.quota_file.exists():
            try:
                data = json.loads(self.quota_file.read_text(encoding="utf-8"))
                if data.get("date") == today:
                    return data
            except (json.JSONDecodeError, OSError):
                pass
        return {"date": today, "global_count": 0, "ip_counts": {}}

    def _save_state(self, state: dict[str, Any]) -> None:
        self.quota_file.parent.mkdir(parents=True, exist_ok=True)
        self.quota_file.write_text(json.dumps(state, indent=2), encoding="utf-8")

    def get_counts(self, ip_address: str, session_count: int) -> dict[str, int]:
        state = self._load_state()
        return {
            "session": session_count,
            "ip": int(state.get("ip_counts", {}).get(ip_address, 0)),
            "global": int(state.get("global_count", 0)),
        }

    def check_allowed(self, ip_address: str, session_count: int) -> tuple[bool, dict[str, int]]:
        counts = self.get_counts(ip_address=ip_address, session_count=session_count)
        allowed = (
            counts["session"] < self.session_cap
            and counts["ip"] < self.ip_daily_cap
            and counts["global"] < self.global_daily_cap
        )
        return allowed, counts

    def increment(self, ip_address: str) -> dict[str, Any]:
        state = self._load_state()
        state["global_count"] = int(state.get("global_count", 0)) + 1
        ip_map = state.setdefault("ip_counts", {})
        ip_map[ip_address] = int(ip_map.get(ip_address, 0)) + 1
        self._save_state(state)
        return state


def seed_example_cache(
    cache_dir: pathlib.Path = CACHE_DIR,
    db_path: pathlib.Path = DEMO_DB_PATH,
) -> list[dict[str, Any]]:
    """Pre-cache all 10 example questions on disk after validating against demo.duckdb."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, dict[str, Any]] = {}
    seeded: list[dict[str, Any]] = []

    for ex in EXAMPLE_QUESTIONS:
        guarded_sql, df = execute_guarded_sql(ex["sql"], db_path=db_path, timeout_seconds=5.0)
        entry = {
            "id": ex["id"],
            "title": ex["title"],
            "question": ex["question"],
            "normalized_question": normalize_question(ex["question"]),
            "action": "answer",
            "status": "ok",
            "reason": ex["reason"],
            "sql": guarded_sql,
            "row_count": int(len(df)),
        }
        norm_hash = hashlib.sha256(normalize_question(ex["question"]).encode("utf-8")).hexdigest()
        (cache_dir / f"example_{norm_hash}.json").write_text(
            json.dumps(entry, indent=2), encoding="utf-8"
        )
        manifest[normalize_question(ex["question"])] = entry
        seeded.append(entry)

    (cache_dir / "examples_manifest.json").write_text(
        json.dumps(manifest, indent=2), encoding="utf-8"
    )
    return seeded


def lookup_cached_response(
    question: str,
    model_name: str,
    cache_dir: pathlib.Path = CACHE_DIR,
) -> dict[str, Any] | None:
    """Return cached entry for either a pre-cached example question or normalized+model key."""
    norm = normalize_question(question)
    manifest_file = cache_dir / "examples_manifest.json"
    if manifest_file.exists():
        manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
        if norm in manifest:
            return dict(manifest[norm], cache_source="pre_cached_example")

    key = question_cache_key(question, model_name)
    q_file = cache_dir / f"q_{key}.json"
    if q_file.exists():
        data = json.loads(q_file.read_text(encoding="utf-8"))
        data["cache_source"] = "question_model_cache"
        return data
    return None


def save_cached_response(
    question: str,
    model_name: str,
    payload: dict[str, Any],
    cache_dir: pathlib.Path = CACHE_DIR,
) -> None:
    """Persist response keyed by normalized question + model name."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    key = question_cache_key(question, model_name)
    record = {
        "question": question.strip(),
        "normalized_question": normalize_question(question),
        "model": model_name,
        "status": payload.get("status", ""),
        "action": payload.get("action", ""),
        "reason": payload.get("reason", ""),
        "sql": payload.get("sql", ""),
    }
    (cache_dir / f"q_{key}.json").write_text(json.dumps(record, indent=2), encoding="utf-8")


def infer_chart_spec(df: pd.DataFrame | None) -> dict[str, Any]:
    """Deterministically select chart type strictly from returned DataFrame shape & dtypes."""
    if df is None or df.empty or len(df) < 2 or df.shape[1] < 2:
        return {"chart_type": "table", "x_col": None, "y_cols": []}

    numeric_cols = [
        c
        for c in df.columns
        if pd.api.types.is_numeric_dtype(df[c]) and not pd.api.types.is_bool_dtype(df[c])
    ]
    if not numeric_cols:
        return {"chart_type": "table", "x_col": None, "y_cols": []}

    y_candidates = [c for c in numeric_cols if c not in {"bucket_sort_order"}]
    if not y_candidates:
        return {"chart_type": "table", "x_col": None, "y_cols": []}

    date_cols = [
        c
        for c in df.columns
        if c not in numeric_cols
        and (
            pd.api.types.is_datetime64_any_dtype(df[c])
            or any(tok in c.lower() for tok in ("month", "date", "time", "week", "year"))
        )
    ]
    if date_cols:
        return {"chart_type": "line", "x_col": date_cols[0], "y_cols": [y_candidates[0]]}

    cat_cols = [
        c
        for c in df.columns
        if c not in numeric_cols and not pd.api.types.is_bool_dtype(df[c])
    ]
    if cat_cols:
        return {"chart_type": "bar", "x_col": cat_cols[0], "y_cols": [y_candidates[0]]}

    return {"chart_type": "table", "x_col": None, "y_cols": []}


def answer_demo_question(
    question: str,
    cfg: dict[str, str],
    quota_mgr: QuotaManager,
    session_count: int,
    ip_address: str = "local",
    cache_dir: pathlib.Path = CACHE_DIR,
    db_path: pathlib.Path = DEMO_DB_PATH,
) -> dict[str, Any]:
    """Answer NL question using cache first, then quota check, then guarded ai/ask.py."""
    cleaned = question.strip()
    if not cleaned:
        return {
            "status": "empty",
            "action": "clarify",
            "reason": "Please enter a question or click one of the 10 pre-cached examples.",
            "sql": "",
            "df": None,
            "chart": {"chart_type": "table", "x_col": None, "y_cols": []},
            "api_called": False,
            "quota_incremented": False,
        }

    model_name = cfg.get("MODEL_NAME", "mock-demo") or "mock-demo"
    cached = lookup_cached_response(cleaned, model_name=model_name, cache_dir=cache_dir)
    if cached is not None:
        if cached.get("action") in ("refuse", "clarify"):
            return {
                "status": cached.get("status", cached["action"]),
                "action": cached["action"],
                "reason": cached.get("reason", ""),
                "sql": "",
                "df": None,
                "chart": {"chart_type": "table", "x_col": None, "y_cols": []},
                "api_called": False,
                "quota_incremented": False,
                "cache_hit": True,
                "cache_source": cached.get("cache_source", "cache"),
            }
        try:
            guarded_sql, df = execute_guarded_sql(cached["sql"], db_path=db_path, timeout_seconds=5.0)
            return {
                "status": "ok",
                "action": "answer",
                "reason": cached.get("reason", ""),
                "sql": guarded_sql,
                "df": df,
                "chart": infer_chart_spec(df),
                "api_called": False,
                "quota_incremented": False,
                "cache_hit": True,
                "cache_source": cached.get("cache_source", "cache"),
            }
        except (SQLGuardError, Exception) as exc:
            return {
                "status": "guard_or_exec_error",
                "action": "error",
                "reason": str(exc),
                "sql": cached.get("sql", ""),
                "df": None,
                "chart": {"chart_type": "table", "x_col": None, "y_cols": []},
                "api_called": False,
                "quota_incremented": False,
                "cache_hit": True,
            }

    # Uncached request -> enforce per-session, per-IP, and global daily caps BEFORE calling LLM
    allowed, counts = quota_mgr.check_allowed(ip_address=ip_address, session_count=session_count)
    if not allowed:
        return {
            "status": "quota_exceeded",
            "action": "refuse",
            "reason": QUOTA_EXCEEDED_MESSAGE,
            "sql": "",
            "df": None,
            "chart": {"chart_type": "table", "x_col": None, "y_cols": []},
            "api_called": False,
            "quota_incremented": False,
            "cache_hit": False,
            "counts": counts,
        }

    provider_tag, client = build_client_from_config(cfg, cache_dir=cache_dir)
    demo_ctx = build_demo_schema_context(db_path=db_path)

    quota_mgr.increment(ip_address=ip_address)
    res = ask_question(
        question=cleaned,
        use_metrics=False,
        summarize=False,
        client=client,
        provider_tag=provider_tag,
        db_path=db_path,
        context_override=demo_ctx,
    )

    if res.get("status") in ("ok", "refuse", "clarify"):
        save_cached_response(cleaned, model_name=model_name, payload=res, cache_dir=cache_dir)

    df = res.get("df")
    return {
        "status": res.get("status", "error"),
        "action": res.get("action", "error"),
        "reason": res.get("reason", ""),
        "sql": res.get("sql", ""),
        "df": df,
        "chart": infer_chart_spec(df),
        "api_called": client.api_calls_made > 0,
        "quota_incremented": True,
        "cache_hit": False,
    }

