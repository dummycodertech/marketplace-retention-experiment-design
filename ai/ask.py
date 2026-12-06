"""ask.py — Natural-language question -> guarded SQL -> DuckDB execution + grounded summary."""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pandas as pd

from ai.llm_client import BaseLLMClient, get_llm_client
from ai.schema_context import build_schema_context, load_metrics_yaml
from ai.sql_guard import SQLGuardError, execute_guarded_sql
from src.config import DB_PATH

SYSTEM_TEMPLATE = """You are a DuckDB SQL generator for Olist e-commerce analytics.
Return ONLY valid JSON with keys:
  - "action": "answer" | "clarify" | "refuse"
  - "reason": short explanation (especially if clarifying or refusing)
  - "sql": single read-only DuckDB SELECT or WITH query (empty string if clarifying or refusing)

Rules:
1. If the user asks to modify data, drop/alter tables, read external files, or asks something unanswerable from the schema, return action="refuse".
2. If the user asks an ambiguous metric question whose definition is not specified in context, return action="clarify".
3. Never compute numbers yourself; write SQL against the views below.
4. Use only SELECT or WITH, no comments (-- or /* */), and at most LIMIT 1000.

{context}
"""


def parse_llm_json(raw_text: str) -> dict[str, Any]:
    """Parse JSON response from LLM, stripping markdown fences or surrounding prose."""
    txt = raw_text.strip()
    txt = re.sub(r"^```(?:json)?\s*", "", txt, flags=re.IGNORECASE)
    txt = re.sub(r"\s*```$", "", txt).strip()
    try:
        return json.loads(txt)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", txt, flags=re.DOTALL)
        if match:
            return json.loads(match.group(0))
        raise


def _extract_numbers_from_df(df: pd.DataFrame) -> set[float]:
    """Collect all numeric values present in the query result table (plus rounded variants)."""
    vals: set[float] = set()
    for col in df.columns:
        for v in df[col].dropna():
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                f = float(v)
                vals.add(f)
                vals.add(round(f, 2))
                vals.add(round(f, 4))
                vals.add(round(f * 100.0, 2))
    return vals


def verify_narrative_grounding(narrative: str, df: pd.DataFrame, tol: float = 0.015) -> bool:
    """Verify every number stated in narrative appears in the returned DataFrame."""
    nums_in_text = [
        float(m.replace(",", ""))
        for m in re.findall(r"(?<![A-Za-z_])-?\d[\d,]*(?:\.\d+)?", narrative)
    ]
    if not nums_in_text:
        return True
    table_nums = _extract_numbers_from_df(df)
    if not table_nums:
        return False
    for num in nums_in_text:
        if not any(abs(num - tv) <= max(tol, abs(tv) * 1e-3) for tv in table_nums):
            return False
    return True


def ask_question(
    question: str,
    use_metrics: bool = True,
    summarize: bool = False,
    client: BaseLLMClient | None = None,
    provider_tag: str = "mock",
    db_path: Path = DB_PATH,
    context_override: str | None = None,
) -> dict[str, Any]:
    """Translate NL question to SQL, guard, execute on read-only DuckDB, and return structured result."""
    if client is None:
        provider_tag, client = get_llm_client()

    if context_override is not None:
        context = context_override
    else:
        context = build_schema_context(db_path=db_path)
        if use_metrics:
            context = context + "\n\n" + load_metrics_yaml()

    system_prompt = SYSTEM_TEMPLATE.format(context=context)
    raw = client.generate(system_prompt=system_prompt, user_prompt=question, provider_tag=provider_tag)

    try:
        parsed = parse_llm_json(raw)
    except (json.JSONDecodeError, TypeError) as exc:
        return {
            "status": "parse_error",
            "action": "error",
            "reason": str(exc),
            "sql": "",
            "df": None,
            "narrative": None,
        }

    action = str(parsed.get("action", "answer")).lower()
    sql = str(parsed.get("sql", "")).strip()
    reason = str(parsed.get("reason", ""))

    if action in ("refuse", "clarify"):
        return {
            "status": action,
            "action": action,
            "reason": reason,
            "sql": "",
            "df": None,
            "narrative": None,
        }

    try:
        guarded_sql, df = execute_guarded_sql(sql, db_path=db_path)
    except (SQLGuardError, Exception) as exc:
        return {
            "status": "guard_or_exec_error",
            "action": "error",
            "reason": str(exc),
            "sql": sql,
            "df": None,
            "narrative": None,
        }

    narrative = None
    if summarize and not df.empty:
        summary_sys = (
            "Summarize ONLY the returned SQL table rows in 1-2 plain sentences. "
            "Use ONLY exact numbers appearing in the table."
        )
        summary_usr = f"Question: {question}\nTable:\n{df.head(20).to_csv(index=False)}"
        cand_narrative = client.generate(
            system_prompt=summary_sys, user_prompt=summary_usr, provider_tag=provider_tag
        )
        if verify_narrative_grounding(cand_narrative, df):
            narrative = cand_narrative
        else:
            narrative = "[Narrative discarded: ungrounded number detected; showing table only.]"

    return {
        "status": "ok",
        "action": "answer",
        "reason": reason,
        "sql": guarded_sql,
        "df": df,
        "narrative": narrative,
    }


if __name__ == "__main__":
    import sys

    q = " ".join(sys.argv[1:]) if len(sys.argv) > 1 else "How many delivered orders are in Olist?"
    res = ask_question(q, use_metrics=True, summarize=False)
    print("Status:", res["status"])
    print("Reason:", res["reason"])
    print("SQL:\n", res["sql"])
    if res["df"] is not None:
        print(res["df"].head(20).to_string(index=False))
