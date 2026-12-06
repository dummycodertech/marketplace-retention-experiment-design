"""Phase 8 Evaluation Harness: Condition A (schema-only) vs Condition B (schema + metrics.yml)."""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import duckdb
import numpy as np
import pandas as pd
from scipy import stats
from statsmodels.stats.proportion import proportion_confint

from ai.ask import ask_question
from ai.llm_client import get_llm_client
from ai.schema_context import build_schema_context, load_metrics_yaml
from src.config import DB_PATH, RESULTS_DIR

QUESTIONS_PATH = Path(__file__).resolve().parent / "questions.jsonl"


def load_questions(path: Path = QUESTIONS_PATH) -> list[dict[str, Any]]:
    """Load 30 evaluation questions from JSONL."""
    lines = [ln.strip() for ln in path.read_text(encoding="utf-8").splitlines() if ln.strip()]
    return [json.loads(ln) for ln in lines]


def normalize_cell(val: Any) -> Any:
    """Normalize cell values for order-insensitive comparison (4-decimal float rounding)."""
    if val is None or (isinstance(val, float) and math.isnan(val)):
        return "<NULL>"
    if isinstance(val, (int, np.integer)):
        return int(val)
    if isinstance(val, (float, np.floating)):
        return round(float(val), 4)
    return str(val).strip()


def dataframes_match(df_pred: pd.DataFrame | None, df_gold: pd.DataFrame) -> bool:
    """Order-insensitive multiset comparison with documented numeric tolerance."""
    if df_pred is None:
        return False
    if df_pred.shape != df_gold.shape:
        return False
    if df_pred.empty and df_gold.empty:
        return True

    def row_tuples(df: pd.DataFrame) -> list[tuple[Any, ...]]:
        tups = [tuple(normalize_cell(v) for v in row) for row in df.itertuples(index=False, name=None)]
        return sorted(tups, key=lambda t: tuple(str(x) for x in t))

    pred_rows = row_tuples(df_pred)
    gold_rows = row_tuples(df_gold)
    for pr, gr in zip(pred_rows, gold_rows):
        for pv, gv in zip(pr, gr):
            if isinstance(pv, (int, float)) and isinstance(gv, (int, float)):
                tol = max(1e-4, abs(float(gv)) * 1e-4)
                if abs(float(pv) - float(gv)) > tol:
                    return False
            elif pv != gv:
                return False
    return True


def classify_failure(res: dict[str, Any], expected: str) -> str:
    """Assign error taxonomy label to an incorrect prediction."""
    status = res.get("status", "")
    action = res.get("action", "")
    if expected in ("refuse", "clarify") and action == "answer":
        return "failed_to_refuse_or_clarify"
    if expected == "answer" and action in ("refuse", "clarify"):
        return "false_refusal_or_clarification"
    if status == "parse_error":
        return "json_parse_error"
    if status == "guard_or_exec_error":
        reason = str(res.get("reason", "")).lower()
        if "sql" in reason or "syntax" in reason or "binder" in reason or "catalog" in reason:
            return "syntax_or_schema_error"
        return "guard_blocked"
    sql = str(res.get("sql", "")).lower()
    if "join" in sql:
        return "wrong_join_or_grain"
    if "where" in sql or "filter" in sql:
        return "wrong_filter_or_eligibility"
    return "wrong_definition_or_aggregation"


def verify_all_gold_queries(questions: list[dict[str, Any]], db_path: Path = DB_PATH) -> dict[str, pd.DataFrame]:
    """Execute all gold SQL queries to verify they succeed cleanly and cache expected DataFrames."""
    con = duckdb.connect(str(db_path), read_only=True)
    gold_dfs: dict[str, pd.DataFrame] = {}
    try:
        for q in questions:
            gsql = q.get("gold_sql", "").strip()
            if gsql:
                gold_dfs[q["id"]] = con.execute(gsql).fetchdf()
    finally:
        con.close()
    return gold_dfs


def run_evaluation() -> None:
    """Execute Condition A vs Condition B evaluation; never fabricate live accuracy in mock mode."""
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    questions = load_questions()
    gold_dfs = verify_all_gold_queries(questions)
    print(f"Verified {len(gold_dfs)} gold SQL queries against {DB_PATH.name}.")

    provider_tag, client = get_llm_client()
    is_mock = provider_tag == "mock"

    schema_ctx = build_schema_context(db_path=DB_PATH)
    metrics_ctx = schema_ctx + "\n\n" + load_metrics_yaml()

    detail_rows: list[dict[str, Any]] = []
    for cond_name, use_metrics, ctx in [
        ("A_schema_only", False, schema_ctx),
        ("B_schema_plus_metrics", True, metrics_ctx),
    ]:
        for q in questions:
            qid = q["id"]
            cat = q["category"]
            expected = (
                q.get("expected_behavior_with_metrics", q["expected_behavior"])
                if use_metrics
                else q["expected_behavior"]
            )
            res = ask_question(
                question=q["question"],
                use_metrics=use_metrics,
                summarize=False,
                client=client,
                provider_tag=provider_tag,
                db_path=DB_PATH,
                context_override=ctx,
            )

            if expected == "answer":
                passed = (res["status"] == "ok") and dataframes_match(res["df"], gold_dfs[qid])
            elif expected == "clarify":
                passed = res["action"] == "clarify"
            elif expected == "refuse":
                passed = res["action"] == "refuse" or res["status"] == "guard_or_exec_error"
            else:
                passed = False

            failure_type = "PASS" if passed else classify_failure(res, expected)
            print(
                f"  [{cond_name}] {qid} ({cat}) -> expected={expected}, "
                f"observed={res['action']}/{res['status']} -> {failure_type}",
                flush=True,
            )
            detail_rows.append(
                {
                    "condition": cond_name,
                    "provider": provider_tag,
                    "model": client.model_name,
                    "is_mock_plumbing": is_mock,
                    "question_id": qid,
                    "category": cat,
                    "question": q["question"],
                    "expected_behavior": expected,
                    "observed_status": res["status"],
                    "observed_action": res["action"],
                    "passed": bool(passed),
                    "failure_type": failure_type,
                    "generated_sql": res["sql"],
                    "reason": res["reason"],
                }
            )

    df_det = pd.DataFrame(detail_rows)

    if is_mock:
        df_det.to_csv(RESULTS_DIR / "08_ai_mock_plumbing_details.csv", index=False)
        summary_path = RESULTS_DIR / "08_ai_eval_summary.csv"
        has_live = False
        if summary_path.exists():
            prev = pd.read_csv(summary_path)
            if not prev.empty and prev["status"].astype(str).str.startswith("LIVE_EVAL").any():
                has_live = True

        mock_summary = pd.DataFrame(
            [
                {
                    "condition": "A_schema_only",
                    "status": "NOT RUN (mock plumbing only — set LLM_PROVIDER=ollama for free local run)",
                    "n_questions": len(questions),
                    "accuracy": "NOT RUN",
                    "wilson_95_low": "NOT RUN",
                    "wilson_95_high": "NOT RUN",
                    "mcnemar_exact_p": "NOT RUN",
                    "api_calls_made": client.api_calls_made,
                },
                {
                    "condition": "B_schema_plus_metrics",
                    "status": "NOT RUN (mock plumbing only — set LLM_PROVIDER=ollama for free local run)",
                    "n_questions": len(questions),
                    "accuracy": "NOT RUN",
                    "wilson_95_low": "NOT RUN",
                    "wilson_95_high": "NOT RUN",
                    "mcnemar_exact_p": "NOT RUN",
                    "api_calls_made": client.api_calls_made,
                },
            ]
        )
        mock_summary.to_csv(RESULTS_DIR / "08_ai_mock_plumbing_summary.csv", index=False)
        if not has_live:
            mock_summary.to_csv(summary_path, index=False)
            df_det.to_csv(RESULTS_DIR / "08_ai_eval_details.csv", index=False)
            print(
                "\n[Phase 8] Mock mode active: ran plumbing verification ONLY. "
                "Live accuracy reported as NOT RUN."
            )
        else:
            print(
                "\n[Phase 8] Mock plumbing verification passed; preserved existing live evaluation "
                "results in results/08_ai_eval_summary.csv."
            )
        return

    # Live LLM accuracy + Wilson 95% CIs + McNemar exact test
    df_det.to_csv(RESULTS_DIR / "08_ai_eval_details.csv", index=False)

    a_df = df_det[df_det["condition"] == "A_schema_only"].set_index("question_id")
    b_df = df_det[df_det["condition"] == "B_schema_plus_metrics"].set_index("question_id")
    a_pass = a_df["passed"].to_numpy(dtype=bool)
    b_pass = b_df["passed"].to_numpy(dtype=bool)

    b_only = int(np.sum((~a_pass) & b_pass))
    a_only = int(np.sum(a_pass & (~b_pass)))
    n_disc = b_only + a_only
    mcnemar_p = float(stats.binomtest(b_only, n_disc, p=0.5).pvalue) if n_disc > 0 else 1.0

    sum_rows = []
    for cond_name, sub in [("A_schema_only", a_df), ("B_schema_plus_metrics", b_df)]:
        k = int(sub["passed"].sum())
        n = int(len(sub))
        ci_l, ci_h = proportion_confint(k, n, alpha=0.05, method="wilson")
        sum_rows.append(
            {
                "condition": cond_name,
                "status": f"LIVE_EVAL ({provider_tag}:{client.model_name})",
                "n_questions": n,
                "correct": k,
                "accuracy": round(k / n, 4),
                "accuracy_pct": round(k * 100.0 / n, 2),
                "wilson_95_low": round(float(ci_l), 4),
                "wilson_95_high": round(float(ci_h), 4),
                "mcnemar_exact_p": round(mcnemar_p, 6),
                "b_better_a_worse": b_only,
                "a_better_b_worse": a_only,
                "api_calls_made": client.api_calls_made,
                "cache_hits": client.cache_hits,
            }
        )
    summary = pd.DataFrame(sum_rows)
    summary.to_csv(RESULTS_DIR / "08_ai_eval_summary.csv", index=False)

    # Per-category breakdown
    cat_rows = []
    for (cond_name, cat), grp in df_det.groupby(["condition", "category"]):
        k = int(grp["passed"].sum())
        n = int(len(grp))
        ci_l, ci_h = proportion_confint(k, n, alpha=0.05, method="wilson")
        cat_rows.append(
            {
                "condition": cond_name,
                "category": cat,
                "n": n,
                "correct": k,
                "accuracy_pct": round(k * 100.0 / n, 2),
                "wilson_95_low_pct": round(float(ci_l) * 100.0, 2),
                "wilson_95_high_pct": round(float(ci_h) * 100.0, 2),
                "LOW_N": n < 100,
            }
        )
    df_cat = pd.DataFrame(cat_rows)
    df_cat.to_csv(RESULTS_DIR / "08_ai_eval_by_category.csv", index=False)

    # Failure taxonomy + up to 5 concrete examples per condition
    failures = df_det[~df_det["passed"]].copy()
    ex_frames = []
    for cond_name in ["A_schema_only", "B_schema_plus_metrics"]:
        sub_f = failures[failures["condition"] == cond_name].head(5)
        if not sub_f.empty:
            ex_frames.append(sub_f)
    df_examples = pd.concat(ex_frames, ignore_index=True) if ex_frames else failures.head(0)
    df_examples.to_csv(RESULTS_DIR / "08_ai_eval_failure_examples.csv", index=False)

    tax = (
        failures.groupby(["condition", "failure_type"], as_index=False)
        .size()
        .rename(columns={"size": "count"})
    )
    tax.to_csv(RESULTS_DIR / "08_ai_eval_failure_taxonomy.csv", index=False)

    print("\n--- Phase 8 Live Evaluation Summary ---")
    print(summary.to_string(index=False))
    print("\n--- Per-Category Accuracy ---")
    print(df_cat.to_string(index=False))
    if not tax.empty:
        print("\n--- Failure Taxonomy ---")
        print(tax.to_string(index=False))


if __name__ == "__main__":
    run_evaluation()
