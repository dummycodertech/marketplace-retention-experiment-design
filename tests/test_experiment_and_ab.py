"""Tests for Phase 5 power calculation and Phase 6 bootstrap & A/A simulation."""
from __future__ import annotations

import math

import numpy as np
import pytest
from scipy import stats

from src.config import SEED
from src.experiment_design import compute_two_proportion_sample_size
from src.hillstrom_ab import bootstrap_mean_diff, load_hillstrom, run_aa_simulation


def test_power_sample_size_matches_textbook_formula() -> None:
    """Verify statsmodels power sizing against classic textbook two-proportion normal approximation."""
    p0, p1 = 0.10, 0.12
    n_arm, n_total = compute_two_proportion_sample_size(p0=p0, mde_abs=p1 - p0, alpha=0.05, power=0.80)
    assert n_total == 2 * n_arm

    # Classic Fleiss/Casagrande unpooled/pooled normal approximation benchmark (~3,835-3,843 per arm)
    z_alpha = stats.norm.ppf(0.975)
    z_beta = stats.norm.ppf(0.80)
    p_bar = (p0 + p1) / 2.0
    n_textbook = (
        (
            z_alpha * math.sqrt(2.0 * p_bar * (1.0 - p_bar))
            + z_beta * math.sqrt(p0 * (1.0 - p0) + p1 * (1.0 - p1))
        )
        ** 2
    ) / ((p1 - p0) ** 2)
    assert abs(n_arm - n_textbook) <= 15


def test_bootstrap_reproducible_under_fixed_seed() -> None:
    """Bootstrap CIs must be bit-for-bit reproducible under fixed seed (SYNTHETIC-TEST-FIXTURE)."""
    rng = np.random.default_rng(SEED)
    # SYNTHETIC-TEST-FIXTURE for determinism check only
    x_t = rng.exponential(scale=2.0, size=500)
    x_c = rng.exponential(scale=1.5, size=500)
    r1 = bootstrap_mean_diff(x_t, x_c, n_resamples=1000, seed=SEED)
    r2 = bootstrap_mean_diff(x_t, x_c, n_resamples=1000, seed=SEED)
    assert r1 == r2
    assert r1[1] < r1[0] < r1[2]


@pytest.mark.requires_data
def test_aa_simulation_false_positive_rate_within_mc_tolerance() -> None:
    """A/A false-positive rate on Hillstrom No E-Mail control arm must lie within MC 95% bounds around 5%."""
    df = load_hillstrom()
    ctrl_conv = df.loc[df["segment"] == "No E-Mail", "conversion"].to_numpy(dtype=int)
    summary, _ = run_aa_simulation(ctrl_conv, n_sims=1000, seed=SEED)
    fpr = float(summary["false_positive_rate"].iloc[0])
    # 99% binomial tolerance around 0.05 for n=1000: ~[0.032, 0.068]
    assert 0.032 <= fpr <= 0.068
