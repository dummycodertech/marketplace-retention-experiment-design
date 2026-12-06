"""
run_all.py — Reproducible pipeline runner for olist-retention-experimentation.

Runs all project phases in sequence and fails loudly on any non-zero exit code.
Populated phase by phase as modules and notebooks are implemented.
"""
from __future__ import annotations

import sys


def main() -> int:
    print("olist-retention-experimentation pipeline scaffold (Phase 0).")
    print("Phase implementations will be wired here as phases complete.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
