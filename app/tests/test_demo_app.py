"""Unit and safeguard tests for the public Streamlit demo app/."""
from __future__ import annotations

import pathlib
import sys

import duckdb
import pandas as pd
import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ai.sql_guard import SQLGuardError, execute_guarded_sql  # noqa: E402
from app.build_demo_db import FORBIDDEN_COLUMNS  # noqa: E402
from app.demo_engine import (  # noqa: E402
    CACHE_DIR,
    DEMO_DB_PATH,
    DEMO_TABLES,
    EXAMPLE_QUESTIONS,
    QUOTA_EXCEEDED_MESSAGE,
    QuotaManager,
    answer_demo_question,
    infer_chart_spec,
    normalize_question,
    question_cache_key,
    resolve_llm_config,
)


def test_demo_db_exists_under_100mb_and_excludes_pii() -> None:
    """demo.duckdb exists, is well under 100 MB, and exposes only aggregated tables with zero PII."""
    assert DEMO_DB_PATH.exists(), f"Missing {DEMO_DB_PATH}"
    size_bytes = DEMO_DB_PATH.stat().st_size
    assert size_bytes < 100 * 1024 * 1024

    con = duckdb.connect(str(DEMO_DB_PATH), read_only=True)
    try:
        tables = {
            r[0]
            for r in con.execute(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'main'"
            ).fetchall()
        }
        assert tables == set(DEMO_TABLES)

        cols = {
            r[0].lower()
            for r in con.execute(
                "SELECT column_name FROM information_schema.columns WHERE table_schema = 'main'"
            ).fetchall()
        }
        assert FORBIDDEN_COLUMNS.isdisjoint(cols)
    finally:
        con.close()


@pytest.mark.parametrize(
    "bad_sql",
    [
        "DROP TABLE agg_monthly",
        "ALTER TABLE agg_state ADD COLUMN hacked INT",
        "DELETE FROM agg_category WHERE 1=1",
        "SELECT * FROM agg_monthly; DROP TABLE agg_monthly",
        "SELECT * FROM read_csv_auto('data/raw/olist_orders_dataset.csv')",
        "SELECT * FROM read_parquet('secret.parquet')",
        "SELECT * FROM duckdb_secrets()",
        "SELECT * FROM agg_monthly -- inline comment",
        "ATTACH 'other.duckdb' AS x",
    ],
)
def test_guard_blocks_ddl_multistatement_and_file_access(bad_sql: str) -> None:
    """ai/sql_guard.py must block DDL, DML, multi-statement, comments, and file-access SQL on demo.duckdb."""
    with pytest.raises(SQLGuardError):
        execute_guarded_sql(bad_sql, db_path=DEMO_DB_PATH, timeout_seconds=5.0)


def test_all_10_examples_return_with_zero_api_calls_even_when_quota_exhausted(tmp_path: pathlib.Path) -> None:
    """All 10 pre-cached examples run locally with 0 API calls even after hitting quota caps."""
    assert len(EXAMPLE_QUESTIONS) == 10
    exhausted_quota = QuotaManager(
        quota_file=tmp_path / "quota_state.json",
        session_cap=0,
        ip_daily_cap=0,
        global_daily_cap=0,
    )
    cfg = {
        "LLM_PROVIDER": "openai_compatible",
        "LLM_BASE_URL": "https://invalid.example.invalid/v1",
        "MODEL_NAME": "openai/gpt-oss-120b",
        "LLM_API_KEY": "do-not-call-me",
    }

    for ex in EXAMPLE_QUESTIONS:
        res = answer_demo_question(
            question=ex["question"],
            cfg=cfg,
            quota_mgr=exhausted_quota,
            session_count=99,
            ip_address="203.0.113.9",
            cache_dir=CACHE_DIR,
            db_path=DEMO_DB_PATH,
        )
        assert res["status"] == "ok", f"{ex['id']} failed: {res}"
        assert res["api_called"] is False
        assert res["quota_incremented"] is False
        assert res["cache_hit"] is True
        assert res["df"] is not None and not res["df"].empty
        assert "LIMIT" in res["sql"].upper()


def test_quota_exceeded_message_for_uncached_session_ip_and_global(tmp_path: pathlib.Path) -> None:
    """Exceeding session, IP daily, or global daily cap blocks uncached queries with exact message."""
    isolated_cache = tmp_path / "cache"
    isolated_cache.mkdir(parents=True, exist_ok=True)
    cfg = resolve_llm_config({"LLM_PROVIDER": "mock", "MODEL_NAME": "mock-demo"})

    # 1. Session cap exceeded
    qm_session = QuotaManager(
        quota_file=tmp_path / "q_sess.json", session_cap=2, ip_daily_cap=20, global_daily_cap=100
    )
    res_sess = answer_demo_question(
        question="Show state lateness ranking for non-LOW_N states",
        cfg=cfg,
        quota_mgr=qm_session,
        session_count=2,
        ip_address="198.51.100.1",
        cache_dir=isolated_cache,
        db_path=DEMO_DB_PATH,
    )
    assert res_sess["status"] == "quota_exceeded"
    assert res_sess["reason"] == QUOTA_EXCEEDED_MESSAGE
    assert res_sess["api_called"] is False
    assert res_sess["quota_incremented"] is False

    # 2. Per-IP daily cap exceeded
    qm_ip = QuotaManager(
        quota_file=tmp_path / "q_ip.json", session_cap=10, ip_daily_cap=1, global_daily_cap=100
    )
    qm_ip.increment("198.51.100.2")
    res_ip = answer_demo_question(
        question="Compare repeat rates by payment type",
        cfg=cfg,
        quota_mgr=qm_ip,
        session_count=0,
        ip_address="198.51.100.2",
        cache_dir=isolated_cache,
        db_path=DEMO_DB_PATH,
    )
    assert res_ip["status"] == "quota_exceeded"
    assert res_ip["reason"] == QUOTA_EXCEEDED_MESSAGE
    assert res_ip["api_called"] is False

    # 3. Global daily cap exceeded
    qm_global = QuotaManager(
        quota_file=tmp_path / "q_glob.json", session_cap=10, ip_daily_cap=20, global_daily_cap=1
    )
    qm_global.increment("198.51.100.3")
    res_glob = answer_demo_question(
        question="Compare repeat rates by delay bucket",
        cfg=cfg,
        quota_mgr=qm_global,
        session_count=0,
        ip_address="198.51.100.4",
        cache_dir=isolated_cache,
        db_path=DEMO_DB_PATH,
    )
    assert res_glob["status"] == "quota_exceeded"
    assert res_glob["reason"] == QUOTA_EXCEEDED_MESSAGE
    assert res_glob["api_called"] is False


def test_uncached_mock_query_caches_by_normalized_question_and_model(tmp_path: pathlib.Path) -> None:
    """Second identical (case/whitespace variant) question under same model hits cache without incrementing quota."""
    isolated_cache = tmp_path / "cache"
    qm = QuotaManager(
        quota_file=tmp_path / "q_norm.json", session_cap=10, ip_daily_cap=20, global_daily_cap=100
    )
    cfg = resolve_llm_config({"LLM_PROVIDER": "mock", "MODEL_NAME": "mock-demo"})

    k1 = question_cache_key("  Show monthly   repeat rate ", "mock-demo")
    k2 = question_cache_key("show monthly repeat rate", "mock-demo")
    k3 = question_cache_key("show monthly repeat rate", "other-model")
    assert k1 == k2
    assert k1 != k3
    assert normalize_question("  Show monthly   repeat rate ") == "show monthly repeat rate"

    first = answer_demo_question(
        question="  Show monthly   repeat rate ",
        cfg=cfg,
        quota_mgr=qm,
        session_count=0,
        ip_address="198.51.100.10",
        cache_dir=isolated_cache,
        db_path=DEMO_DB_PATH,
    )
    assert first["status"] == "ok"
    assert first["quota_incremented"] is True
    assert first["cache_hit"] is False

    second = answer_demo_question(
        question="show monthly repeat rate",
        cfg=cfg,
        quota_mgr=qm,
        session_count=1,
        ip_address="198.51.100.10",
        cache_dir=isolated_cache,
        db_path=DEMO_DB_PATH,
    )
    assert second["status"] == "ok"
    assert second["cache_hit"] is True
    assert second["quota_incremented"] is False
    assert second["api_called"] is False


def test_chart_selection_deterministic_from_dataframe_shape() -> None:
    """Date+num -> line, category+num -> bar, single row or no numeric -> table."""
    df_line = pd.DataFrame(
        {"purchase_month": ["2017-01", "2017-02"], "delivered_orders": [750, 1653]}
    )
    assert infer_chart_spec(df_line) == {
        "chart_type": "line",
        "x_col": "purchase_month",
        "y_cols": ["delivered_orders"],
    }

    df_bar = pd.DataFrame(
        {"customer_state": ["SP", "RJ"], "repeat_90d_rate": [0.012, 0.011]}
    )
    assert infer_chart_spec(df_bar) == {
        "chart_type": "bar",
        "x_col": "customer_state",
        "y_cols": ["repeat_90d_rate"],
    }

    df_scalar = pd.DataFrame({"delivered_orders": [96470], "repeat_90d_customers": [907]})
    assert infer_chart_spec(df_scalar)["chart_type"] == "table"


def test_secrets_never_displayed_in_streamlit_app() -> None:
    """resolve_llm_config preserves secret cleanly; streamlit_app never echoes LLM_API_KEY."""
    secret_tok = "sk-test-never-print-me-999"
    cfg = resolve_llm_config({"LLM_API_KEY": secret_tok, "LLM_PROVIDER": "mock"})
    assert cfg["LLM_API_KEY"] == secret_tok
    src = (ROOT / "app" / "streamlit_app.py").read_text(encoding="utf-8")
    assert "LLM_API_KEY" not in src
    assert QUOTA_EXCEEDED_MESSAGE == "Demo quota reached, try the example questions."


def test_streamlit_apptest_smoke_and_quota_ui(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    """Run app/streamlit_app.py end-to-end under Streamlit AppTest with offline mock provider."""
    from streamlit.testing.v1 import AppTest

    monkeypatch.setenv("LLM_PROVIDER", "mock")
    monkeypatch.setenv("MODEL_NAME", "mock-demo")

    at = AppTest.from_file(str(ROOT / "app" / "streamlit_app.py"), default_timeout=20)
    at.run()
    assert not at.exception, at.exception
    assert len(at.button) >= 10
    assert len(at.dataframe) >= 1
    assert len(at.code) >= 1

    # Verify exhausted session quota renders the exact quota message in UI without crashing
    at.session_state["demo_session_count"] = 10
    at.text_input(key="question_input").set_value("Uncached UI quota test question xyz")
    at.button[10].click()
    at.run()
    assert not at.exception, at.exception
    assert any(QUOTA_EXCEEDED_MESSAGE in err.value for err in at.error)

