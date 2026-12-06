# olist-retention-experimentation

End-to-end data analyst portfolio project combining:
1. **Olist E-Commerce Retention & Delivery Quality Analysis** (DuckDB SQL + Python statistical modeling + experiment sizing).
2. **Hillstrom Email A/B Testing Workflow** (confirmatory hypothesis testing, SRM & balance checks, bootstrap unit economics, A/A and peeking simulations).
3. **Governed NL-to-SQL Evaluation** (`ai/`, comparing schema-only vs. schema + governed `metrics.yml` definitions).

> **Status:** Phase 0 scaffold and pre-registration (`docs/ANALYSIS_PLAN.md`) initialized. Outcome tables, charts, and claims will be populated strictly from `results/` outputs in subsequent phases.

## Caveats & Analytical Guardrails
- **Observational vs. Experimental:** Olist is observational Brazilian e-commerce data; all Olist findings are strictly **associational**, never causal.
- **External Validity:** The Hillstrom dataset is a randomized email experiment from a different company, country, and period; it demonstrates the A/B testing workflow and does **not** test an Olist hypothesis.

## Quickstart (Windows PowerShell)

```powershell
# 1. Create and activate local virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install pinned dependencies
pip install -r requirements.txt

# 3. Place raw datasets in data/raw/ (or run acquisition script in Phase 1)
# 4. Run full pipeline
python run_all.py
```

## License & Data Attribution
- Code and documentation are licensed under the [MIT License](LICENSE).
- Raw datasets are **not** redistributed in this repository. See [data/MANIFEST.md](data/MANIFEST.md) for provenance, attribution, and licenses (Olist: CC BY-NC-SA 4.0; Hillstrom: MineThatData E-Mail Analytics Challenge).
