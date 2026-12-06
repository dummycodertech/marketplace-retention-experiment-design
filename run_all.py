"""
run_all.py — End-to-end reproducible pipeline runner for olist-retention-experimentation.

Runs all phases in order and fails loudly on any non-zero exit code.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def run_step(label: str, cmd: list[str]) -> None:
    """Run a pipeline step and fail loudly if it exits non-zero."""
    print(f"\n=== {label} ===")
    proc = subprocess.run(cmd, cwd=ROOT, check=False)
    if proc.returncode != 0:
        raise SystemExit(f"FAILED step '{label}' with exit code {proc.returncode}")


def main() -> int:
    py = sys.executable
    run_step("Phase 1a: Acquire raw datasets & write MANIFEST.md", [py, "-m", "src.acquire_data"])
    run_step("Phase 1b: Load DuckDB & profile raw tables", [py, "-m", "src.load_and_profile"])
    run_step("Phase 2: Build canonical views & run quality gate", [py, "-m", "src.build_views_and_quality"])
    run_step("Phase 3: Run Q1-Q13 SQL analysis", [py, "-m", "src.run_sql"])
    run_step(
        "Phase 4: Execute statistical modeling notebook",
        [py, "-m", "nbconvert", "--to", "notebook", "--execute", "--inplace", "notebooks/02_models.ipynb"],
    )
    run_step(
        "Phase 5: Execute Olist experiment design notebook",
        [py, "-m", "nbconvert", "--to", "notebook", "--execute", "--inplace", "notebooks/03_design.ipynb"],
    )
    run_step(
        "Phase 6: Execute Hillstrom A/B analysis notebook",
        [py, "-m", "nbconvert", "--to", "notebook", "--execute", "--inplace", "notebooks/04_ab_analysis.ipynb"],
    )
    run_step("Phase 7a: Generate matplotlib figures", [py, "-m", "src.make_charts"])
    run_step("Phase 7b: Generate Tableau CSV extracts", [py, "-m", "src.make_tableau_extracts"])
    run_step("Phase 8: Run AI NL-to-SQL evaluation harness", [py, "-m", "ai.eval.run_eval"])
    run_step("Phase 9a: Independent recomputation & run_metadata.json", [py, "-m", "src.verify_claims"])
    run_step("Phase 9b: Run pytest suite", [py, "-m", "pytest", "-q"])
    print("\nALL PIPELINE PHASES COMPLETED SUCCESSFULLY.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
