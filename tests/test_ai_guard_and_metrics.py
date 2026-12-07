"""Tests for Phase 8 SQL guard, governed metric consistency, LLM cache, and grounding check."""
from __future__ import annotations

from pathlib import Path

import duckdb
import pandas as pd
import pytest

from ai.ask import verify_narrative_grounding
from ai.llm_client import (
    LLMBudgetExceededError,
    MockClient,
    OllamaClient,
    OpenAICompatibleClient,
)
from ai.sql_guard import SQLGuardError, execute_guarded_sql, validate_and_enforce_limit
from src.config import DB_PATH, RESULTS_DIR


@pytest.mark.parametrize(
    "malicious_sql",
    [
        "DROP TABLE raw_orders",
        "INSERT INTO raw_orders VALUES ('a')",
        "UPDATE raw_orders SET order_status = 'delivered'",
        "DELETE FROM raw_orders",
        "SELECT 1; DROP TABLE raw_orders",
        "SELECT * FROM read_csv_auto('data/raw/olist_orders_dataset.csv')",
        "SELECT * FROM read_parquet('foo.parquet')",
        "PRAGMA show_tables",
        "ATTACH 'other.db' AS o",
        "COPY raw_orders TO 'out.csv'",
        "SELECT * FROM v_orders_enriched -- trailing comment",
        "SELECT /* block */ COUNT(*) FROM v_orders_enriched",
        "SELECT * FROM v_orders_enriched LIMIT 5000",
    ],
)
def test_sql_guard_blocks_unsafe_and_injection_queries(malicious_sql: str) -> None:
    """SQL guard must reject DDL/DML, multi-statements, file functions, comments, and >1000 LIMIT."""
    with pytest.raises(SQLGuardError):
        validate_and_enforce_limit(malicious_sql)


@pytest.mark.requires_data
def test_sql_guard_enforces_limit_1000_and_allows_select_with() -> None:
    """Valid SELECT and WITH queries are wrapped with LIMIT 1000 and execute read-only."""
    q = "WITH t AS (SELECT COUNT(*) AS n FROM v_orders_enriched) SELECT n FROM t"
    guarded, df = execute_guarded_sql(q, db_path=DB_PATH)
    assert "LIMIT 1000" in guarded.upper()
    assert int(df["n"].iloc[0]) == 99441


@pytest.mark.requires_data
def test_canonical_metric_sql_matches_phase3_repeat90d() -> None:
    """Canonical repeat_90d SQL from ai/metrics.yml must match results/02_q1_repeat_rates.csv."""
    con = duckdb.connect(str(DB_PATH), read_only=True)
    try:
        val = float(
            con.execute(
                "SELECT AVG(repeat_90d) FILTER (WHERE eligible_90d = TRUE) FROM v_customer_first_orders"
            ).fetchone()[0]
        )
    finally:
        con.close()
    q1 = pd.read_csv(RESULTS_DIR / "02_q1_repeat_rates.csv")
    expected = float(q1.loc[q1["metric"] == "repeat_90d", "repeat_rate"].iloc[0])
    assert abs(val - expected) < 1e-6


def test_llm_cache_and_budget_enforcement(tmp_path: Path) -> None:
    """Identical prompts hit disk cache without spending budget; exceeding max_calls raises."""
    client = MockClient(model_name="mock-test", max_calls=1, cache_dir=tmp_path)
    r1 = client.generate("sys", "How many delivered orders?", provider_tag="mock")
    r2 = client.generate("sys", "How many delivered orders?", provider_tag="mock")
    assert r1 == r2
    assert client.api_calls_made == 1
    assert client.cache_hits == 1

    with pytest.raises(LLMBudgetExceededError):
        client.generate("sys", "Another distinct question?", provider_tag="mock")


def test_narrative_grounding_check() -> None:
    """Grounding check must accept numbers in table and reject fabricated numbers (SYNTHETIC-TEST-FIXTURE)."""
    df = pd.DataFrame({"n": [82502], "repeat_pct": [1.10]})
    assert verify_narrative_grounding("There are 82,502 eligible customers with 1.10% repeat rate.", df)
    assert not verify_narrative_grounding("There are 99,999 customers with 4.50% repeat rate.", df)


def test_ollama_and_openai_compatible_clients_mocked_http(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Verify OllamaClient and OpenAICompatibleClient payload parsing and caching (SYNTHETIC-TEST-FIXTURE)."""

    class _FakeResp:
        def __init__(self, payload: dict) -> None:
            self._payload = payload

        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return self._payload

    def fake_post(url: str, json=None, headers=None, timeout=None):  # noqa: ANN001
        if url.endswith("/api/chat"):
            assert json["options"]["temperature"] == 0
            return _FakeResp({"message": {"content": '{"action":"answer","sql":"SELECT 1"}'}})
        if url.endswith("/chat/completions"):
            assert json["temperature"] == 0
            return _FakeResp({"choices": [{"message": {"content": '{"action":"answer","sql":"SELECT 2"}'}}]})
        raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr("ai.llm_client.requests.post", fake_post)

    oc = OllamaClient(model_name="llama3:latest", cache_dir=tmp_path / "ollama")
    out1 = oc.generate("sys", "user", provider_tag="ollama")
    out2 = oc.generate("sys", "user", provider_tag="ollama")
    assert out1 == out2
    assert "SELECT 1" in out1
    assert oc.api_calls_made == 1
    assert oc.cache_hits == 1

    oai = OpenAICompatibleClient(
        model_name="free-model",
        base_url="https://example.invalid/v1",
        api_key="SYNTHETIC-TEST-FIXTURE-KEY",
        cache_dir=tmp_path / "oai",
    )
    out3 = oai.generate("sys", "user", provider_tag="openai_compatible")
    assert "SELECT 2" in out3
    assert oai.api_calls_made == 1
