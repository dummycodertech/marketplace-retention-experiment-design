"""Tests enforcing pre-registered plan compliance, file completeness, and honesty guardrails."""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

import pandas as pd

from src.config import FIGURES_DIR, NOTEBOOKS_DIR, PROJECT_ROOT, RESULTS_DIR, TABLEAU_DIR


def test_required_deliverables_exist() -> None:
    """Verify all required docs, notebooks, figures, Tableau extracts, and metadata exist."""
    expected_paths = [
        PROJECT_ROOT / "LICENSE",
        PROJECT_ROOT / "README.md",
        PROJECT_ROOT / "requirements.txt",
        PROJECT_ROOT / ".gitignore",
        PROJECT_ROOT / ".env.example",
        PROJECT_ROOT / "run_all.py",
        PROJECT_ROOT / "data" / "MANIFEST.md",
        PROJECT_ROOT / "docs" / "ANALYSIS_PLAN.md",
        PROJECT_ROOT / "docs" / "DATA_DECISIONS.md",
        PROJECT_ROOT / "docs" / "MEMO.md",
        PROJECT_ROOT / "docs" / "CLAIMS_LEDGER.md",
        PROJECT_ROOT / "docs" / "AB_TEST_PLAN.md",
        PROJECT_ROOT / "docs" / "FINAL_REPORT.md",
        TABLEAU_DIR / "BUILD_GUIDE.md",
        TABLEAU_DIR / "01_cohort_retention_extract.csv",
        TABLEAU_DIR / "02_delay_vs_review_extract.csv",
        TABLEAU_DIR / "03_rfm_segments_extract.csv",
        TABLEAU_DIR / "04_hillstrom_ab_extract.csv",
        FIGURES_DIR / "01_repeat_rate_sensitivity.png",
        FIGURES_DIR / "02_cohort_retention_heatmap.png",
        FIGURES_DIR / "03_delay_vs_review.png",
        FIGURES_DIR / "04_rfm_segments.png",
        FIGURES_DIR / "04_logit_odds_ratios.png",
        FIGURES_DIR / "05_sample_size_vs_mde.png",
        FIGURES_DIR / "06_hillstrom_conversion_by_arm.png",
        FIGURES_DIR / "06_simulation_aa_and_peeking.png",
        NOTEBOOKS_DIR / "02_models.ipynb",
        NOTEBOOKS_DIR / "03_design.ipynb",
        NOTEBOOKS_DIR / "04_ab_analysis.ipynb",
        PROJECT_ROOT / "ai" / "eval" / "questions.jsonl",
        PROJECT_ROOT / "ai" / "eval" / "GOLD_REVIEW.md",
        RESULTS_DIR / "run_metadata.json",
        RESULTS_DIR / "09_independent_recomputation.csv",
    ]
    missing = [str(p) for p in expected_paths if not p.exists()]
    assert not missing, f"Missing required deliverables: {missing}"


def test_no_raw_data_or_secrets_tracked_in_git() -> None:
    """Verify git never tracks raw data, DuckDB files, or .env secrets."""
    tracked = subprocess.check_output(
        ["git", "ls-files"], cwd=PROJECT_ROOT, text=True
    ).splitlines()
    forbidden = [
        f
        for f in tracked
        if f.startswith("data/raw/") or f.endswith(".duckdb") or Path(f).name == ".env"
    ]
    assert not forbidden, f"Forbidden files tracked in git: {forbidden}"


def test_honesty_guardrails_no_causal_olist_and_hillstrom_caveat() -> None:
    """Verify Olist docs avoid causal claims and both README & MEMO carry Hillstrom caveat."""
    causal_pat = re.compile(
        r"\b(causes?|caused|causing|drives|drove|driving|improves?|improved)\b", re.I
    )
    for rel in ["README.md", "docs/MEMO.md", "docs/AB_TEST_PLAN.md"]:
        text = (PROJECT_ROOT / rel).read_text(encoding="utf-8")
        assert not causal_pat.search(text), f"Causal wording found in {rel}"

    for rel in ["README.md", "docs/MEMO.md"]:
        low = (PROJECT_ROOT / rel).read_text(encoding="utf-8").lower().replace("**", "")
        assert "different" in low and "does not" in low, (
            f"Missing Hillstrom-vs-Olist external validity caveat in {rel}"
        )


def test_independent_recomputation_all_matched() -> None:
    """All 8 headline metrics must match between DuckDB SQL and independent pandas recomputation."""
    df = pd.read_csv(RESULTS_DIR / "09_independent_recomputation.csv")
    assert len(df) == 8
    assert df["matched"].all()
