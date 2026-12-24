# Olist Retention & Experiment Design

An interactive dark-mode e-commerce study showing how rarely buyers buy again, how late orders link to bad reviews, and how to test follow-up ideas fairly.

**Live demo:** [olist-retention-study.vercel.app](https://olist-retention-study.vercel.app)

![Olist Retention Study hero](web/screenshots/hero-1440.png)

## Three key findings

1. **Few buyers buy again.** Only about **11 in every 1,000** buyers bought again within 90 days (half of them within about **30 days**). Repeat rates differed across categories with at least 300 buyers (**0.6%** to **1.9%**).
2. **Late orders go with bad reviews, not clearly with repeat buying.** About **8 in 100** delivered orders arrived late. Orders 8+ days late were about **9 times** as likely to get 1–2 stars (about **79%** vs **9%** for early orders). With review score and other factors held equal, lateness had no clear link to buying again. These Olist findings are associations, not experiments.
3. **Checking early creates false wins.** In 1,000 simulated no-effect tests, checking within 10 checks and stopping at the first "win" flagged a false win about **1 in 5** times (vs about **1 in 20** at the end). Spotting a rise from **1.1%** to **1.6%** takes about **24 weeks**.

*(The Hillstrom email test is from a different retailer and does not predict Olist results. The 30-question AI check tested a smaller local model and is too small to be conclusive.)*

## What I built

- A cleaned DuckDB/SQL pipeline over **99,441** Olist orders, with 28 automated Python checks.
- Statistical models, A/B analysis (Hillstrom external benchmark), and test-sizing / early-check simulators.
- A dark, interactive study where tapping any bar updates plain-English copy and a sticky **1,000-dot** panel on wide screens (`>= 1200px`), plus a **What I would do next** section.
- An AI question tool with a read-only safety check over 5 aggregated summary tables in the browser.

## How to run it

Web app (no raw data needed):

```powershell
npm --prefix web ci
npm --prefix web run test
npm --prefix web run build
npm --prefix web run dev
```

Data-free Python checks:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest -m "not requires_data" -q
```

## Full documentation

Architecture diagrams, full results tables, security controls, environment variables, FAQ, and pipeline commands live in:

- [Full project details](docs/PROJECT_DETAILS.md) (moved from the previous README and updated)
- [Executive memo](docs/MEMO.md) · [Final report](docs/FINAL_REPORT.md) · [Experiment plan](docs/AB_TEST_PLAN.md) · [Claims ledger](docs/CLAIMS_LEDGER.md)
