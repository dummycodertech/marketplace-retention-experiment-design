/**
 * Peeking Simulation Controls + In-Browser Seeded Sequential Null Runner + Olist Power Explorer
 * Zero external requests; uses claims.simulations & claims.olist.c21_sizing_scenarios only.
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

// Fast Poisson approximation for rare-event Binomial(n, p0) counts when n * p0 ~ 10..25
function sampleBinomialPoisson(n, p0, rand) {
  const lambda = n * p0;
  if (lambda > 35) {
    // Normal approximation fallback (unused here since lambda ~ 11.45)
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

// Two-sided normal p-value via Abramowitz & Stegun erfc rational approximation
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
  // Map p in [0.001..1.0] on gentle sqrt/inverted scale so p=0.05 threshold sits clearly near bottom third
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
      const col = pt.hit ? '#E5FF3B' : '#F2EEE6';
      const r = pt.hit ? 4.5 : 3;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}" stroke="#111214" stroke-width="1" />
        <text x="${cx}" y="${h - 8}" text-anchor="middle" class="svg-sans-press-muted">L${pt.look}</text>`;
    })
    .join('');

  const bannerY = yCut.toFixed(1);
  const verdict = firstHitLook
    ? `Fake win triggered at Look ${firstHitLook} (truly zero difference)`
    : 'Zero false alarm on any of 10 looks';

  svgEl.innerHTML = `
    <rect x="${padL}" y="${bannerY}" width="${plotW}" height="${(padT + plotH - yCut).toFixed(1)}" fill="#FF4426" fill-opacity="0.16" />
    <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="#2E3138" stroke-width="1" />
    <line x1="${padL}" y1="${bannerY}" x2="${w - padR}" y2="${bannerY}" stroke="#E5FF3B" stroke-width="1.5" stroke-dasharray="4 3" />
    <text x="${padL - 8}" y="${(yCut + 4).toFixed(1)}" text-anchor="end" class="svg-sans-press-muted" fill="#E5FF3B">0.05</text>
    <text x="${padL - 8}" y="${padT + 4}" text-anchor="end" class="svg-sans-press-muted">1.00</text>
    <text x="${w - padR}" y="${(yCut - 6).toFixed(1)}" text-anchor="end" class="svg-sans-press-muted" fill="#E5FF3B">False-alarm threshold (p &lt; 0.05)</text>
    <polyline points="${pts}" fill="none" stroke="#FF4426" stroke-width="2" />
    ${dots}
    <text x="${padL + 6}" y="${padT + 14}" class="svg-sans-val" fill="${firstHitLook ? '#E5FF3B' : '#F2EEE6'}">${verdict}</text>
  `;
}

export function initPeekingAndPowerExplorer(claims) {
  const sim = claims.simulations;
  const ladderLooks = sim.ladder_looks;

  // 1. Precomputed Look 1..10 Slider over C25
  const slider = document.getElementById('peeking-look-slider');
  const lookOut = document.getElementById('peeking-look-label');
  const counterEl = document.getElementById('peeking-counter');
  const ladderRows = Array.from(document.querySelectorAll('#peeking-ladder .ladder-step-look'));

  const syncLook = (lookIdx1Based) => {
    const lk = ladderLooks[lookIdx1Based - 1];
    if (!lk) return;
    if (lookOut) {
      lookOut.textContent = `Stopping & checking up to Look ${lk.look} (${lk.cumulative_display} visitors/arm): ${lk.fp_rate_display} false alarms`;
    }
    if (counterEl) counterEl.textContent = lk.fp_rate_display;
    ladderRows.forEach((row, idx) => {
      row.classList.toggle('is-beyond-look', idx >= lookIdx1Based);
      row.classList.toggle('is-current-look', idx === lookIdx1Based - 1);
    });
  };

  if (slider) {
    slider.addEventListener('input', () => syncLook(Number(slider.value)));
  }

  // 2. Seeded In-Browser Null Trial Simulator
  const run1Btn = document.getElementById('sim-run-1-btn');
  const run100Btn = document.getElementById('sim-run-100-btn');
  const resetBtn = document.getElementById('sim-reset-btn');
  const pathSvg = document.getElementById('sim-null-svg');
  const tallyEl = document.getElementById('sim-live-tally');

  let trialCounter = 0;
  let totalRuns = 0;
  let totalPeekHits = 0;
  let totalFixedHits = 0;
  const BASE_SEED = 20261207;

  const updateTallyText = (lastTrial) => {
    if (!tallyEl) return;
    const peekRate = totalRuns ? ((totalPeekHits / totalRuns) * 100).toFixed(1) : '0.0';
    const fixedRate = totalRuns ? ((totalFixedHits / totalRuns) * 100).toFixed(1) : '0.0';
    const lastNote = lastTrial?.firstFalseAlarmLook
      ? `Latest run hit false alarm at Look ${lastTrial.firstFalseAlarmLook}.`
      : 'Latest run had no early false alarm.';
    tallyEl.textContent = `${totalRuns} browser runs: peeking found ${totalPeekHits} fake wins (${peekRate}%) vs ${totalFixedHits} at the single final look (${fixedRate}%). ${lastNote}`;
  };

  const renderInitialTrial = () => {
    trialCounter = 1;
    const res = runOneNullSequentialTrial(sim.baseline_p0, sim.n_per_arm_num, sim.n_looks, BASE_SEED + trialCounter);
    totalRuns = 1;
    totalPeekHits = res.firstFalseAlarmLook ? 1 : 0;
    totalFixedHits = res.fixedLookFalseAlarm ? 1 : 0;
    renderNullPathSvg(pathSvg, res.path, res.firstFalseAlarmLook);
    updateTallyText(res);
  };

  renderInitialTrial();

  if (run1Btn) {
    run1Btn.addEventListener('click', () => {
      trialCounter += 1;
      const res = runOneNullSequentialTrial(sim.baseline_p0, sim.n_per_arm_num, sim.n_looks, BASE_SEED + trialCounter);
      totalRuns += 1;
      if (res.firstFalseAlarmLook) totalPeekHits += 1;
      if (res.fixedLookFalseAlarm) totalFixedHits += 1;
      renderNullPathSvg(pathSvg, res.path, res.firstFalseAlarmLook);
      updateTallyText(res);
    });
  }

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
      updateTallyText(lastRes);
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', renderInitialTrial);
  }

  // 3. Olist Power & Lift Explorer (from results/05_olist_power_sizing.csv)
  const powerBtns = Array.from(document.querySelectorAll('[data-power-choice]'));
  const mdeBtns = Array.from(document.querySelectorAll('[data-mde-choice]'));
  const outTotal = document.getElementById('pwr-total-n');
  const outArm = document.getElementById('pwr-arm-n');
  const outEnroll = document.getElementById('pwr-enroll-wks');
  const outTotalWks = document.getElementById('pwr-total-wks');
  const outRel = document.getElementById('pwr-rel-lift');

  let curPower = 80;
  let curMde = 0.5;

  const updatePowerReadout = () => {
    const match = claims.olist.c21_sizing_scenarios.find(
      (r) => r.power_pct === curPower && Math.abs(r.mde_abs_pp - curMde) < 0.01,
    );
    if (!match) return;
    if (outTotal) outTotal.textContent = match.total_n_display;
    if (outArm) outArm.textContent = match.n_per_arm_display;
    if (outEnroll) outEnroll.textContent = `${match.enrollment_weeks} weeks`;
    if (outTotalWks) outTotalWks.textContent = `${match.total_calendar_weeks} weeks`;
    if (outRel) outRel.textContent = `${match.target_p1_pct} target (${match.relative_lift_pct} relative rise)`;
  };

  powerBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      curPower = Number(btn.getAttribute('data-power-choice'));
      powerBtns.forEach((b) => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      updatePowerReadout();
    });
  });

  mdeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      curMde = Number(btn.getAttribute('data-mde-choice'));
      mdeBtns.forEach((b) => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      updatePowerReadout();
    });
  });

  updatePowerReadout();
}
