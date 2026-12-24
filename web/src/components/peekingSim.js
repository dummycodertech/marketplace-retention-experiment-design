/**
 * Interactive Peeking Ladder (End only + 1..10 checks) + In-Browser 100-test runner
 * + Olist Power Sizing Chart (80/90% power x +0.5/+1/+2 points).
 * Uses claims.simulations & claims.olist.c21_sizing_scenarios only.
 */

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleBinomialPoisson(n, p0, rand) {
  const lambda = n * p0;
  if (lambda > 35) {
    const u1 = Math.max(1e-12, rand());
    const u2 = rand();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return Math.max(0, Math.min(n, Math.round(lambda + Math.sqrt(lambda * (1 - p0)) * z)));
  }
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= rand();
  } while (p > L);
  return k - 1;
}

function twoSidedPValue(zAbs) {
  const x = zAbs / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erfc = ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return Math.max(1e-9, Math.min(1, erfc));
}

function twoPropPValue(k1, n1, k2, n2) {
  const p1 = k1 / n1;
  const p2 = k2 / n2;
  const pooled = (k1 + k2) / (n1 + n2);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  if (se === 0) return 1.0;
  return twoSidedPValue(Math.abs(p1 - p2) / se);
}

function runOneNullSequentialTrial(p0, nPerArm, nLooks, seed) {
  const rand = mulberry32(seed);
  const step = Math.round(nPerArm / nLooks);
  let kCtrl = 0;
  let kTreat = 0;
  let firstFalseAlarmLook = null;
  const path = [];

  for (let look = 1; look <= nLooks; look += 1) {
    kCtrl += sampleBinomialPoisson(step, p0, rand);
    kTreat += sampleBinomialPoisson(step, p0, rand);
    const nCum = step * look;
    const pVal = twoPropPValue(kCtrl, nCum, kTreat, nCum);
    const hit = pVal < 0.05;
    if (hit && firstFalseAlarmLook === null) firstFalseAlarmLook = look;
    path.push({ look, nCum, pVal, hit });
  }

  return {
    path,
    firstFalseAlarmLook,
    fixedLookFalseAlarm: path[nLooks - 1].pVal < 0.05,
  };
}

function renderNullPathSvg(svgEl, path, firstHitLook) {
  if (!svgEl) return;
  const w = 520;
  const h = 158;
  const padL = 56;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const xFor = (look) => padL + ((look - 1) / 9) * plotW;
  const yFor = (p) => {
    const norm = Math.sqrt(Math.max(0, Math.min(1, p)));
    return padT + (1 - norm) * plotH;
  };
  const yCut = yFor(0.05);

  const pts = path.map((pt) => `${xFor(pt.look).toFixed(1)},${yFor(pt.pVal).toFixed(1)}`).join(' ');
  const dots = path
    .map((pt) => {
      const cx = xFor(pt.look).toFixed(1);
      const cy = yFor(pt.pVal).toFixed(1);
      const col = pt.hit ? '#E5FF3B' : '#9E9687';
      const r = pt.hit ? 4.5 : 3;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}" stroke="#111214" stroke-width="1" />
        <text x="${cx}" y="${h - 8}" text-anchor="middle" font-size="12" fill="#9A968E" font-family="var(--font-sans)">${pt.look}</text>`;
    })
    .join('');

  const bannerY = yCut.toFixed(1);
  const verdict = firstHitLook
    ? `Fake win triggered at Check ${firstHitLook} (no real difference)`
    : 'No false win across all 10 checks';

  svgEl.innerHTML = `
    <rect x="${padL}" y="${bannerY}" width="${plotW}" height="${(padT + plotH - yCut).toFixed(1)}" fill="#FF4426" fill-opacity="0.16" />
    <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="#2E3138" stroke-width="1" />
    <line x1="${padL}" y1="${bannerY}" x2="${w - padR}" y2="${bannerY}" stroke="#E5FF3B" stroke-width="1.5" stroke-dasharray="4 3" />
    <text x="${padL - 8}" y="${(yCut + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="#E5FF3B" font-family="var(--font-sans)">0.05</text>
    <text x="${padL - 8}" y="${padT + 4}" text-anchor="end" font-size="12" fill="#9A968E" font-family="var(--font-sans)">1.00</text>
    <polyline points="${pts}" fill="none" stroke="#FF4426" stroke-width="2" />
    ${dots}
    <text x="${padL + 6}" y="${padT + 14}" font-size="12" font-weight="600" fill="${firstHitLook ? '#E5FF3B' : '#EFECE4'}" font-family="var(--font-sans)">${verdict}</text>
  `;
}

export function initPeekingAndPowerExplorer(claims, dotPanel) {
  const sim = claims.simulations;
  const ladderLooks = sim.ladder_looks;

  // 1. Interactive peeking bar rows (0 = End only, 1..10 = After N checks) + synced slider
  const ladder = document.getElementById('peeking-ladder');
  const peekSay = document.getElementById('peeking-say');
  const slider = document.getElementById('peeking-look-slider');
  const lookOut = document.getElementById('peeking-look-label');
  const ladderBtns = ladder ? Array.from(ladder.querySelectorAll('.pk-row[data-look]')) : [];

  const selectLook = (lookNum, userTriggered = false) => {
    ladderBtns.forEach((btn) => {
      const k = Number(btn.getAttribute('data-look'));
      btn.setAttribute('aria-current', k === lookNum ? 'true' : 'false');
      btn.classList.toggle('is-beyond-look', lookNum > 0 && k > lookNum);
    });

    if (lookNum === 0) {
      const fx = sim.fixed_horizon;
      if (peekSay) {
        peekSay.innerHTML = `Check once <b>at the end</b> and about <b>${Math.round(fx.fp_rate_pct)} in 100</b> (${fx.fp_rate_display}) no-effect tests look like winners.`;
      }
      if (lookOut) {
        lookOut.textContent = `Fixed single check at the end (${sim.n_per_arm}/arm): ${fx.fp_rate_display} false wins`;
      }
      dotPanel?.setState({ peekLook: 0 }, userTriggered ? { focusChart: 'peeking' } : undefined);
      return;
    }

    const lk = ladderLooks[lookNum - 1];
    if (!lk) return;
    const word = lk.look === 1 ? 'check' : 'checks';
    if (peekSay) {
      peekSay.innerHTML = `Stop at the first “win” within <b>${lk.look} ${word}</b> and about <b>${Math.round(lk.fp_rate_pct)} in 100</b> (${lk.fp_rate_display}) no-effect tests look like winners.`;
    }
    if (slider) slider.value = String(lk.look);
    if (lookOut) {
      lookOut.textContent = `Inspect stopping up to check ${lk.look} (${lk.cumulative_display}/arm): ${lk.fp_rate_display} false alarms`;
    }
    dotPanel?.setState({ peekLook: lk.look }, userTriggered ? { focusChart: 'peeking' } : undefined);
  };

  ladderBtns.forEach((btn) => {
    btn.addEventListener('click', () => selectLook(Number(btn.getAttribute('data-look')), true));
  });

  if (ladder) {
    ladder.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
      const idx = ladderBtns.indexOf(document.activeElement);
      if (idx === -1) return;
      ev.preventDefault();
      const next = ladderBtns[(idx + (ev.key === 'ArrowDown' ? 1 : -1) + ladderBtns.length) % ladderBtns.length];
      next.focus();
      next.click();
    });
  }

  if (slider) {
    slider.addEventListener('input', () => selectLook(Number(slider.value), true));
  }

  selectLook(10, false);

  // 2. Single main button: "Try 100 no-effect tests"
  const run100Btn = document.getElementById('sim-run-100-btn');
  const resetBtn = document.getElementById('sim-reset-btn');
  const pathSvg = document.getElementById('sim-null-svg');
  const tallyEl = document.getElementById('sim-live-tally');

  let trialCounter = 0;
  let totalRuns = 0;
  let totalPeekHits = 0;
  let totalFixedHits = 0;
  const BASE_SEED = 20261207;

  const updateTallyText = () => {
    if (!tallyEl) return;
    if (!totalRuns) {
      tallyEl.textContent = '';
      return;
    }
    tallyEl.textContent = `In ${totalRuns.toLocaleString('en-US')} no-effect tests: checking 10 times flagged ${totalPeekHits} false wins, vs ${totalFixedHits} at the end.`;
  };

  const initSampleChartOnly = () => {
    trialCounter = 0;
    totalRuns = 0;
    totalPeekHits = 0;
    totalFixedHits = 0;
    const sample = runOneNullSequentialTrial(sim.baseline_p0, sim.n_per_arm_num, sim.n_looks, BASE_SEED + 1);
    renderNullPathSvg(pathSvg, sample.path, sample.firstFalseAlarmLook);
    updateTallyText();
  };

  initSampleChartOnly();

  if (run100Btn) {
    run100Btn.addEventListener('click', () => {
      let lastRes = null;
      for (let i = 0; i < 100; i += 1) {
        trialCounter += 1;
        lastRes = runOneNullSequentialTrial(sim.baseline_p0, sim.n_per_arm_num, sim.n_looks, BASE_SEED + trialCounter);
        totalRuns += 1;
        if (lastRes.firstFalseAlarmLook) totalPeekHits += 1;
        if (lastRes.fixedLookFalseAlarm) totalFixedHits += 1;
      }
      renderNullPathSvg(pathSvg, lastRes.path, lastRes.firstFalseAlarmLook);
      updateTallyText();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', initSampleChartOnly);
  }

  // 3. Test length interactive chart & 80/90% power toggle (real rows from results/05_olist_power_sizing.csv)
  const powerBtns = Array.from(document.querySelectorAll('[data-power-choice]'));
  const chartEl = document.getElementById('test-length-chart');
  const mdeRows = chartEl ? Array.from(chartEl.querySelectorAll('[data-mde-choice]')) : [];
  const pwrSay = document.getElementById('test-length-say');
  const outTotal = document.getElementById('pwr-total-n');
  const outTotalWks = document.getElementById('pwr-total-wks');
  const outDetail = document.getElementById('pwr-detail-line');

  const roundTo100 = (n) => Math.round(n / 100) * 100;
  let curPower = 80;
  let curMde = 0.5;
  const maxWks = 30;
  const base1dp = `${claims.olist.c05_repeat_90d.rate_pct.toFixed(1)}%`;

  const updatePowerReadout = (userTriggered = false) => {
    powerBtns.forEach((b) => {
      const on = Number(b.getAttribute('data-power-choice')) === curPower;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    mdeRows.forEach((row) => {
      const m = Number(row.getAttribute('data-mde-choice'));
      const sc = claims.olist.c21_sizing_scenarios.find(
        (r) => r.power_pct === curPower && Math.abs(r.mde_abs_pp - m) < 0.01,
      );
      row.setAttribute('aria-current', Math.abs(m - curMde) < 0.01 ? 'true' : 'false');
      if (!sc) return;
      const wksInt = Math.round(Number(sc.total_calendar_weeks));
      const fill = row.querySelector('.cr-fill');
      const val = row.querySelector('.cr-val');
      if (fill) fill.style.width = `${Math.min(100, (wksInt / maxWks) * 100).toFixed(1)}%`;
      if (val) val.textContent = `${wksInt} wk`;
    });

    const match = claims.olist.c21_sizing_scenarios.find(
      (r) => r.power_pct === curPower && Math.abs(r.mde_abs_pp - curMde) < 0.01,
    );
    if (!match) return;

    const totalRound = `about ${roundTo100(match.total_n).toLocaleString('en-US')}`;
    const wksInt = Math.round(Number(match.total_calendar_weeks));
    const totalWksRound = `about ${wksInt} weeks`;
    const target1dp = `${Number(String(match.target_p1_pct).replace('%', '')).toFixed(1)}%`;
    const relInt = Math.round(Number(String(match.relative_lift_pct).replace(/[+%]/g, '')));

    if (pwrSay) {
      pwrSay.innerHTML = `To spot a rise from ${base1dp} to <b>${target1dp}</b> (${relInt}% more repeat buyers, ${curPower}% chance to catch it), plan for about <b>${wksInt} weeks</b> and <b>${totalRound}</b> buyers.`;
    }
    if (outTotal) outTotal.textContent = totalRound;
    if (outTotalWks) outTotalWks.textContent = totalWksRound;
    if (outDetail) {
      outDetail.textContent = `${match.total_n_display} total buyers (${match.n_per_arm_display} per group; ${match.enrollment_weeks} signup weeks + ${match.followup_tail_weeks} follow-up weeks = ${match.total_calendar_weeks} weeks).`;
    }
    dotPanel?.setState({ pwrPower: curPower, pwrMde: curMde }, userTriggered ? { focusChart: 'test-length' } : undefined);
  };

  powerBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      curPower = Number(btn.getAttribute('data-power-choice'));
      updatePowerReadout(true);
    });
  });

  mdeRows.forEach((row) => {
    row.addEventListener('click', () => {
      curMde = Number(row.getAttribute('data-mde-choice'));
      updatePowerReadout(true);
    });
  });

  if (chartEl) {
    chartEl.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
      const idx = mdeRows.indexOf(document.activeElement);
      if (idx === -1) return;
      ev.preventDefault();
      const next = mdeRows[(idx + (ev.key === 'ArrowDown' ? 1 : -1) + mdeRows.length) % mdeRows.length];
      next.focus();
      next.click();
    });
  }

  updatePowerReadout(false);
}
