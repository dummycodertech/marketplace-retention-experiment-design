"""Generate notebooks/03_design.ipynb for Phase 5."""
from __future__ import annotations

import nbformat as nbf

from src.config import NOTEBOOKS_DIR


def build() -> None:
    """Create notebooks/03_design.ipynb."""
    NOTEBOOKS_DIR.mkdir(parents=True, exist_ok=True)
    nb = nbf.v4.new_notebook()
    nb["cells"] = [
        nbf.v4.new_markdown_cell(
            "# Phase 5: Experiment Design on the Olist Baseline\n\n"
            "Hypothetical test: *A post-delivery follow-up email sent N days after first-order delivery to first-time Olist customers.*\n\n"
            "No treatment effect is claimed here; this notebook sizes the sample and calendar runtime required using Olist's observed "
            "`repeat_90d` baseline (Q1) and steady-state weekly acquisition rate (Q13)."
        ),
        nbf.v4.new_code_cell(
            "import sys\n"
            "from pathlib import Path\n\n"
            "ROOT = Path.cwd().parent if Path.cwd().name == 'notebooks' else Path.cwd()\n"
            "if str(ROOT) not in sys.path:\n"
            "    sys.path.insert(0, str(ROOT))\n\n"
            "import matplotlib.pyplot as plt\n"
            "import numpy as np\n"
            "import pandas as pd\n"
            "from src.config import FIGURES_DIR, RESULTS_DIR\n"
            "from src.experiment_design import compute_two_proportion_sample_size, run as run_design\n\n"
            "FIGURES_DIR.mkdir(parents=True, exist_ok=True)\n"
            "df_sizing, summary = run_design()\n"
            "display(df_sizing)"
        ),
        nbf.v4.new_code_cell(
            "mde_grid = np.linspace(0.2, 2.5, 40)\n"
            "p0 = summary['p0']\n"
            "weekly = summary['weekly_eligible']\n\n"
            "fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.5, 4.5))\n"
            "for pwr, color, ls in [(0.80, '#1f4e79', '-'), (0.90, '#c55a11', '--')]:\n"
            "    totals = [compute_two_proportion_sample_size(p0, m / 100.0, 0.05, pwr)[1] for m in mde_grid]\n"
            "    enroll_wks = [n / weekly for n in totals]\n"
            "    ax1.plot(mde_grid, [n / 1000.0 for n in totals], color=color, linestyle=ls, linewidth=2, label=f'Power = {pwr:.2f}')\n"
            "    ax2.plot(mde_grid, enroll_wks, color=color, linestyle=ls, linewidth=2, label=f'Power = {pwr:.2f}')\n\n"
            "for m in [0.5, 1.0, 2.0]:\n"
            "    ax1.axvline(m, color='#aaaaaa', linestyle=':', linewidth=1)\n"
            "    ax2.axvline(m, color='#aaaaaa', linestyle=':', linewidth=1)\n\n"
            "ax1.set_title('Required Total Sample Size vs. MDE (Two-Sided alpha=0.05)')\n"
            "ax1.set_xlabel('Minimum Detectable Effect (percentage points absolute)')\n"
            "ax1.set_ylabel('Total Sample Size (thousands of customers)')\n"
            "ax1.set_yscale('log')\n"
            "ax1.legend()\n\n"
            "ax2.set_title('Enrollment Runtime at Steady-State Traffic (~1,463/wk)')\n"
            "ax2.set_xlabel('Minimum Detectable Effect (percentage points absolute)')\n"
            "ax2.set_ylabel('Enrollment Weeks (excluding 90d follow-up tail)')\n"
            "ax2.set_yscale('log')\n"
            "ax2.legend()\n\n"
            "fig.suptitle('Low Baseline Repeat Rate (1.10%) Requires Large Samples for Small Absolute Lifts', y=1.02)\n"
            "fig.text(0.01, 0.01, f'Baseline repeat_90d p0 = {p0*100:.4f}% (n=82,502); steady-state 2018-01..2018-08 = {weekly:,.1f} new customers/week.', fontsize=8, color='#444444')\n"
            "plt.tight_layout(rect=[0, 0.04, 1, 0.98])\n"
            "fig.savefig(FIGURES_DIR / '05_sample_size_vs_mde.png', dpi=150)\n"
            "plt.show()"
        ),
        nbf.v4.new_markdown_cell(
            "**Honest Feasibility Assessment:**\n"
            "- Because Olist's `repeat_90d` baseline is only `1.0994%` (`907 / 82,502`), even a `+0.5` percentage point absolute lift (`1.5994%`) represents a `+45.48%` relative increase.\n"
            "- Detecting `+0.5 pp` at 80% power requires `8,287` per arm (`16,574` total), or `11.29` weeks of enrollment at `1,467.89` new customers/week plus `12.86` weeks of post-delivery follow-up (`24.15` total calendar weeks). At 90% power, it requires `11,094` per arm (`22,188` total; `15.12` enrollment weeks, `27.97` total calendar weeks).\n"
            "- Larger MDEs (`+1.0 pp` = `+90.96%` relative lift; `+2.0 pp` = `+181.92%` relative lift) shorten enrollment to `3.28` and `1.03` weeks at 80% power (`16.14` and `13.89` total calendar weeks), but a near-doubling or near-tripling of repeat rate is unrealistically optimistic for a single email touchpoint.\n"
            "- **Practical alternatives:** (1) bundle a meaningful incentive (e.g., voucher/free-shipping) rather than a bare reminder email, (2) pair `repeat_90d` with a faster leading proxy (email CTR, 14-day site visit, or `repeat_30d`), or (3) run a pooled multi-touch lifecycle program rather than an isolated single-email test."
        ),
    ]
    out_path = NOTEBOOKS_DIR / "03_design.ipynb"
    nbf.write(nb, out_path)
    print(f"Wrote {out_path}")


if __name__ == "__main__":
    build()
