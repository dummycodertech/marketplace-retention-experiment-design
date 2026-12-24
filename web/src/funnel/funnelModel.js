/**
 * Shared deterministic data + geometry model for the 5-stage funnel.
 * Used identically by Node build scripts (static SVG/fallback HTML),
 * WebGL SceneManager, SVG coordinate overlay, and Playwright/Vitest verification.
 */

export const FUNNEL_FATES = Object.freeze({
  RETURNER: 0,
  NON_RETURN: 1,
  CENSORED: 2,
  MERGED: 3,
  UNDELIVERED: 4,
});

export const TRANSITION_SPAN = 0.25; // 4 transitions * 0.25 = 1.00 (70vh each = 280vh total)

export function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Compute exact stage removal counts from claims.json and allocate
 * beads across the 5 mutually exclusive customer/order fates using
 * Hamilton (largest-remainder) rounding.
 */
export function computeFunnelBeadPlan(claims, derived, targetTotal = 1000) {
  const c1 = Number(claims?.olist?.c01_raw_orders?.value ?? derived?.funnel_stages?.[0]?.count ?? 99441);
  const c2 = Number(claims?.olist?.c02_delivered_orders?.value ?? derived?.funnel_stages?.[1]?.count ?? 96470);
  const c3 = Number(claims?.olist?.c03_unique_customers?.value ?? derived?.funnel_stages?.[2]?.count ?? 93350);
  const c4 = Number(claims?.olist?.c04_eligible_customers?.value ?? derived?.funnel_stages?.[3]?.count ?? 82502);
  const c5 = Number(claims?.olist?.c05_repeat_90d?.repeaters ?? derived?.funnel_stages?.[4]?.count ?? 907);

  const rawByFate = [
    { key: 'undelivered', role: FUNNEL_FATES.UNDELIVERED, raw: c1 - c2 },
    { key: 'merged', role: FUNNEL_FATES.MERGED, raw: c2 - c3 },
    { key: 'censored', role: FUNNEL_FATES.CENSORED, raw: c3 - c4 },
    { key: 'non_return', role: FUNNEL_FATES.NON_RETURN, raw: c4 - c5 },
    { key: 'returner', role: FUNNEL_FATES.RETURNER, raw: c5 },
  ];

  const exact = rawByFate.map((item) => {
    const share = (item.raw / c1) * targetTotal;
    const floor = Math.floor(share);
    return {
      ...item,
      exact: share,
      count: floor,
      remainder: share - floor,
    };
  });

  let remaining = targetTotal - exact.reduce((acc, item) => acc + item.count, 0);
  const ranked = [...exact].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < ranked.length && remaining > 0; i += 1) {
    ranked[i].count += 1;
    remaining -= 1;
  }

  const byKey = Object.fromEntries(exact.map((item) => [item.key, item.count]));
  // Ensure even scaled mobile pools keep >= 3 visible returner beads if total >= 200
  if (byKey.returner < 3 && targetTotal >= 200) {
    const diff = 3 - byKey.returner;
    byKey.returner = 3;
    byKey.non_return = Math.max(1, byKey.non_return - diff);
  }

  const stageCounts = [
    byKey.undelivered + byKey.merged + byKey.censored + byKey.non_return + byKey.returner,
    byKey.merged + byKey.censored + byKey.non_return + byKey.returner,
    byKey.censored + byKey.non_return + byKey.returner,
    byKey.non_return + byKey.returner,
    byKey.returner,
  ];

  const unitsPerBead =
    targetTotal === 1000 && derived?.funnel_stages?.[0]?.units_per_bead
      ? Number(derived.funnel_stages[0].units_per_bead)
      : Math.round(c1 / targetTotal);

  return {
    targetTotal,
    unitsPerBead,
    rawTotal: c1,
    finalReturners: c5,
    counts: byKey,
    stageCounts,
    rawCounts: {
      undelivered: c1 - c2,
      merged: c2 - c3,
      censored: c3 - c4,
      non_return: c4 - c5,
      returner: c5,
    },
  };
}

/**
 * Shared coordinate system (plate CSS pixels) for SVG overlay, labels,
 * hairline leaders, removal tags, lattice dots, tray, and WebGL projection.
 */
export function computePlateGeometry(width, height, derived) {
  const w = Math.max(320, width);
  const h = Math.max(320, height);
  const compact = w < 700;

  const topPad = compact ? 28 : 30;
  const botPad = 14;
  const bandGap = Math.max(6, Math.min(10, h * 0.018));
  const usableH = Math.max(240, h - topPad - botPad);
  const bandStep = usableH / 5;
  const bandH = bandStep - bandGap;

  const leftColW = compact ? 0 : 160;
  const rightColW = compact ? 70 : 96;
  const padSide = compact ? 8 : 14;
  const colGap = 24; // >= 24px gap required between silhouette and side labels

  const leftColX = padSide;
  const silLeftBound = compact ? padSide + 20 : leftColX + leftColW + colGap;
  const rightColX = w - padSide - rightColW;
  const silRightBound = rightColX - colGap;
  const availW = Math.max(140, silRightBound - silLeftBound);

  // Leave right-side clearance >= 24px before count column + room for the right "Can't judge yet" tray
  const silMaxW = compact ? Math.min(132, availW * 0.58) : Math.min(500, availW * 0.68);
  const silCx = compact ? silLeftBound + silMaxW * 0.50 : silLeftBound + availW * 0.42;

  // Decreasing widths (stylized, "not to scale")
  const topFracs = [0.98, 0.85, 0.71, 0.55, 0.36];
  const botFracs = [0.87, 0.73, 0.57, 0.39, 0.25];

  const shortNames = ['All orders', 'Delivered orders', 'Unique buyers', 'Eligible 90d', 'Returned 90d'];
  const stages = derived?.funnel_stages || [];

  const bands = topFracs.map((tFrac, idx) => {
    const bFrac = botFracs[idx];
    const y0 = topPad + idx * bandStep;
    const y1 = y0 + bandH;
    const yMid = (y0 + y1) * 0.5;
    const topW = silMaxW * tFrac;
    const botW = silMaxW * bFrac;
    const topX1 = silCx - topW * 0.5;
    const topX2 = silCx + topW * 0.5;
    const botX1 = silCx - botW * 0.5;
    const botX2 = silCx + botW * 0.5;
    const midLeft = (topX1 + botX1) * 0.5;
    const midRight = (topX2 + botX2) * 0.5;

    const st = stages[idx] || {};
    return {
      index: idx,
      stageNum: idx + 1,
      label: shortNames[idx],
      fullTitle: st.short_title || shortNames[idx],
      countDisplay: st.count_display || '',
      y0,
      y1,
      yMid,
      h: bandH,
      topW,
      botW,
      topX1,
      topX2,
      botX1,
      botX2,
      midLeft,
      midRight,
      area: ((topW + botW) * 0.5) * bandH,
    };
  });

  // Right-side "Bought too recently" tray beside Band 3, strictly clear of Bands 1–3 and >= 24px clear of rightColX
  const band2 = bands[2];
  const minClearRight = Math.max(bands[1].botX2, band2.topX2, band2.midRight) + (compact ? 10 : 22);
  const availTray = silRightBound - minClearRight;
  const trayW = Math.max(compact ? 74 : 96, Math.min(compact ? 90 : 148, availTray));
  const trayX = Math.max(band2.topX2 + (compact ? 6 : 10), Math.min(silRightBound - trayW, minClearRight));
  const trayY = band2.y0;
  const trayH = Math.max(44, band2.h);

  const tray = {
    x: trayX,
    y: trayY,
    w: trayW,
    h: trayH,
  };

  return {
    width: w,
    height: h,
    compact,
    silCx,
    silMaxW,
    leftColX,
    leftColW,
    rightColX,
    rightColW,
    silLeftBound,
    silRightBound,
    topPad,
    botPad,
    bandStep,
    bandH,
    bands,
    tray,
  };
}

/**
 * Sample N well-spaced normalized (u, v) points inside a trapezoid band using
 * stratified candidate rejection against a minimum spacing distance so beads fill
 * the entire active band evenly (~40% area fill, zero bottom clumping).
 */
function sampleBandPoints(count, bandAspect, topFrac, botFrac, rand, minDistScale = 0.72) {
  const n = Math.max(1, count);
  const avgFrac = (topFrac + botFrac) * 0.5;
  const areaUnits = avgFrac * bandAspect;
  // Estimate Poisson spacing d so n points spread cleanly edge-to-edge without crowding borders
  const baseCell = Math.sqrt(areaUnits / n);
  let minDist = baseCell * minDistScale;

  const pts = [];
  const halfWAt = (v) => (topFrac + (botFrac - topFrac) * v) * 0.5 * bandAspect;

  const edgePad = Math.max(minDist * 0.42, 0.05);
  const maxAttempts = n * 45;

  // Build stratified grid seeds first for guaranteed full-band spread, then accept by min-distance
  const cols = Math.max(1, Math.round(Math.sqrt(n * areaUnits)));
  const rows = Math.max(1, Math.ceil(n / cols));

  for (let r = 0; r < rows && pts.length < n; r += 1) {
    for (let c = 0; c < cols && pts.length < n; c += 1) {
      const v = clamp01((r + 0.16 + rand() * 0.68) / rows);
      const vPad = 0.08 + v * 0.84;
      const hw = Math.max(0.05, halfWAt(vPad) - edgePad);
      const uNorm = -1 + ((c + 0.16 + rand() * 0.68) / cols) * 2;
      const ax = uNorm * hw;
      const ay = vPad;

      let ok = true;
      for (let j = Math.max(0, pts.length - 80); j < pts.length; j += 1) {
        const dx = ax - pts[j].ax;
        const dy = ay - pts[j].ay;
        if (dx * dx + dy * dy < minDist * minDist * 0.55) {
          ok = false;
          break;
        }
      }
      if (ok) pts.push({ ax, ay, u: ax / Math.max(0.05, halfWAt(ay)), v: ay });
    }
  }

  let attempts = 0;
  let relaxedDist = minDist * 0.78;
  while (pts.length < n && attempts < maxAttempts) {
    attempts += 1;
    if (attempts % (n * 6) === 0) relaxedDist *= 0.78;
    const v = 0.07 + rand() * 0.86;
    const hw = Math.max(0.04, halfWAt(v) - edgePad * 0.7);
    // Bias horizontal draw slightly away from edges for crisp silhouette containment
    const uNorm = (rand() * 2 - 1);
    const ax = uNorm * hw;
    const ay = v;
    let ok = true;
    for (let j = 0; j < pts.length; j += 1) {
      const dx = ax - pts[j].ax;
      const dy = ay - pts[j].ay;
      if (dx * dx + dy * dy < relaxedDist * relaxedDist) {
        ok = false;
        break;
      }
    }
    if (ok) {
      pts.push({ ax, ay, u: uNorm, v: ay });
    }
  }

  while (pts.length < n) {
    const v = 0.09 + rand() * 0.82;
    const hw = Math.max(0.04, halfWAt(v) - edgePad * 0.7);
    const uNorm = rand() * 2 - 1;
    pts.push({ ax: uNorm * hw, ay: v, u: uNorm, v });
  }

  // Shuffle so categories (e.g., returners, censored, merged) mix naturally across the band instead of grouping
  for (let i = pts.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [pts[i], pts[j]] = [pts[j], pts[i]];
  }
  return pts;
}

/**
 * Convert band-local (u in [-1..1], v in [0..1]) into exact plate coordinates inside band k.
 */
export function bandLocalToPlate(band, u, v, radiusPx = 3) {
  const y = band.y0 + v * band.h;
  const wAtY = band.topW + (band.botW - band.topW) * v;
  const cx = (band.topX1 + band.topX2) * 0.5;
  const safeHalf = Math.max(4, wAtY * 0.5 - radiusPx - 3);
  const x = cx + Math.max(-1, Math.min(1, u)) * safeHalf;
  return { x, y };
}

/**
 * Precompute the 5-stage bead ensemble for the full bead pool:
 * Each bead holds fate role, stagger, color variation seed, and band-local (u, v) slots
 * across all stages it participates in (plus paired merge anchors and tray offsets).
 */
export function buildPrecomputedFunnelEnsemble(claims, derived, poolSize = 1000, seed = 20260101) {
  const plan = computeFunnelBeadPlan(claims, derived, poolSize);
  const rand = mulberry32(seed);

  const topFracs = [0.98, 0.85, 0.71, 0.55, 0.36];
  const botFracs = [0.87, 0.73, 0.57, 0.39, 0.25];
  const bandAspect = 4.5; // canonical desktop trapezoid aspect W / H for blue-noise spacing

  const s1Pts = sampleBandPoints(plan.stageCounts[0], bandAspect, topFracs[0], botFracs[0], rand, 0.84);
  const s2Pts = sampleBandPoints(plan.stageCounts[1], bandAspect, topFracs[1], botFracs[1], rand, 0.84);
  const s3Pts = sampleBandPoints(plan.stageCounts[2], bandAspect, topFracs[2], botFracs[2], rand, 0.84);
  const s4Pts = sampleBandPoints(plan.stageCounts[3], bandAspect, topFracs[3], botFracs[3], rand, 0.82);
  const s5Pts = sampleBandPoints(plan.stageCounts[4], bandAspect, topFracs[4], botFracs[4], rand, 1.05);

  const trayPts = [];
  const trayCols = Math.max(4, Math.ceil(Math.sqrt(plan.counts.censored * 1.15)));
  const trayRows = Math.max(4, Math.ceil(plan.counts.censored / trayCols));
  for (let i = 0; i < plan.counts.censored; i += 1) {
    const r = Math.floor(i / trayCols);
    const c = i % trayCols;
    trayPts.push({
      u: clamp01((c + 0.18 + rand() * 0.64) / trayCols),
      v: clamp01((r + 0.18 + rand() * 0.64) / trayRows),
    });
  }

  // Build beads strictly ordered cleanly by stage survivor continuity:
  // Indices [0 .. returner-1] -> returner
  // Indices [returner .. s4-1] -> non_return
  // Indices [s4 .. s3-1] -> censored
  // Indices [s3 .. s2-1] -> merged (paired cleanly to indices inside [0 .. s3-1])
  // Indices [s2 .. s1-1] -> undelivered
  const beads = [];
  const { undelivered, merged, censored, non_return, returner } = plan.counts;

  const pushBead = (role, iInPool) => {
    beads.push({
      id: iInPool,
      role,
      isReturner: role === FUNNEL_FATES.RETURNER,
      stagger: rand(),
      hueMix: rand(),
      sizeJitter: role === FUNNEL_FATES.RETURNER ? 1.08 + rand() * 0.10 : 0.88 + rand() * 0.24,
      s1: { band: 0, ...s1Pts[iInPool] },
      s2: null,
      s3: null,
      s4: null,
      s5: null,
      traySlot: null,
      undeliveredExit: {
        uSide: 0.72 + rand() * 0.22,
        vBand: 0.18 + rand() * 0.64,
      },
      mergedGhostSlot: null,
    });
  };

  let idx = 0;
  for (let i = 0; i < returner; i += 1) pushBead(FUNNEL_FATES.RETURNER, idx++);
  for (let i = 0; i < non_return; i += 1) pushBead(FUNNEL_FATES.NON_RETURN, idx++);
  for (let i = 0; i < censored; i += 1) pushBead(FUNNEL_FATES.CENSORED, idx++);
  for (let i = 0; i < merged; i += 1) pushBead(FUNNEL_FATES.MERGED, idx++);
  for (let i = 0; i < undelivered; i += 1) pushBead(FUNNEL_FATES.UNDELIVERED, idx++);

  // Map surviving bands deterministically using shuffled indices so returners/censored scatter naturally
  for (let i = 0; i < plan.stageCounts[1]; i += 1) {
    beads[i].s2 = { band: 1, ...s2Pts[i] };
  }
  for (let i = 0; i < plan.stageCounts[2]; i += 1) {
    beads[i].s3 = { band: 2, ...s3Pts[i] };
  }
  for (let i = 0; i < plan.stageCounts[3]; i += 1) {
    beads[i].s4 = { band: 3, ...s4Pts[i] };
  }
  for (let i = 0; i < plan.stageCounts[4]; i += 1) {
    beads[i].s5 = { band: 4, ...s5Pts[i] };
  }

  // Pair each duplicate-order merged bead to a surviving buyer bead in Stage 2/3 cleanly
  const censorStart = returner + non_return;
  const mergeStart = censorStart + censored;
  for (let m = 0; m < merged; m += 1) {
    const b = beads[mergeStart + m];
    const partnerIdx = Math.floor(((m + 0.5) / merged) * (returner + non_return));
    const partner = beads[partnerIdx];
    // Position duplicate right beside partner in Stage 2 for visible pair merge!
    b.s2 = {
      band: 1,
      u: Math.max(-0.96, Math.min(0.96, partner.s2.u + (m % 2 === 0 ? 0.045 : -0.045))),
      v: Math.max(0.08, Math.min(0.92, partner.s2.v + (m % 3 === 0 ? 0.03 : -0.03))),
    };
    // Target glides directly into partner's Stage-3 position (coalesce), while leaving a ghost anchor in Band 2
    b.s3 = { band: 2, u: partner.s3.u, v: partner.s3.v };
    b.mergedGhostSlot = { band: 1, u: b.s2.u, v: b.s2.v };
  }

  for (let c = 0; c < censored; c += 1) {
    beads[censorStart + c].traySlot = trayPts[c];
  }

  // Lattice grids for unreached bands (density proportional to band survivor pool)
  const latticeCounts = [0, 72, 64, 52, 16];
  const lattices = latticeCounts.map((cnt, bandIdx) => {
    if (cnt === 0) return [];
    const lRand = mulberry32(seed + 101 + bandIdx * 37);
    const pts = [];
    const cols = Math.max(3, Math.round(Math.sqrt(cnt * 3.8)));
    const rows = Math.max(2, Math.ceil(cnt / cols));
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const v = (r + 0.5) / rows;
        const u = -0.88 + ((c + 0.5) / cols) * 1.76;
        pts.push({
          band: bandIdx,
          u: Math.max(-0.92, Math.min(0.92, u + (lRand() - 0.5) * 0.04)),
          v: Math.max(0.10, Math.min(0.90, v + (lRand() - 0.5) * 0.04)),
        });
      }
    }
    return pts;
  });

  return {
    plan,
    beads,
    lattices,
  };
}

/**
 * Compute optimal bead radius per band for ~40% area fill.
 */
export function computeBandRadii(layout, stageCounts) {
  return layout.bands.map((b, k) => {
    const count = Math.max(1, stageCounts[k]);
    const rawR = Math.sqrt((0.40 * b.area) / (Math.PI * count));
    if (k === 4) {
      return Math.max(6.5, Math.min(15.5, b.h * 0.24, rawR * 0.58));
    }
    return Math.max(2.3, Math.min(6.2, rawR));
  });
}

/**
 * Evaluate exact bead position, radius, color role, alpha, and hatch weight in plate px
 * for any continuous progress u in [0, 1]. Shared logic used both by static fallback SVG
 * snapshots (evaluated at u = 0, 0.25, 0.50, 0.75, 1.00) and JS inspection tests.
 */
export function evaluateFunnelAtProgress(ensemble, layout, u) {
  const prog = clamp01(u);
  const { plan, beads } = ensemble;
  const radii = computeBandRadii(layout, plan.stageCounts);

  // Determine which transition k in [0..3] we are in, with hold(12%) + move(76%) + hold(12%)
  const stagePos = prog * 4;
  const transIdx = Math.min(3, Math.floor(stagePos));
  const localT = clamp01(stagePos - transIdx);

  const stageCenters = [0, 0.25, 0.5, 0.75, 1.0];
  let activeBand = 0;
  let bestD = 9;
  for (let i = 0; i < 5; i += 1) {
    const d = Math.abs(prog - stageCenters[i]);
    if (d < bestD) {
      bestD = d;
      activeBand = i;
    }
  }

  const out = beads.map((b) => {
    // Smooth 12% hold -> 76% staggered move -> 12% hold schedule per transition
    const s = b.stagger * 0.12;
    const moveT = (tVal) => {
      const m = clamp01((tVal - (0.12 + s)) / 0.64);
      return m * m * (3 - 2 * m);
    };

    let x = 0;
    let y = 0;
    let r = radii[0];
    let alpha = 1.0;
    let hatch = 0.0;
    let tone = b.isReturner ? 'vermilion' : b.hueMix < 0.54 ? 'cobalt' : 'stone';
    let band = 0;

    // Piecewise stage progression matching continuous 0 -> 1 timeline:
    if (prog <= 0.25) {
      const t = moveT(prog / 0.25);
      const p1 = bandLocalToPlate(layout.bands[0], b.s1.u, b.s1.v, radii[0]);
      if (b.role === FUNNEL_FATES.UNDELIVERED) {
        const ghostX = layout.bands[0].midRight - 14 - (1 - b.undeliveredExit.uSide) * (layout.bands[0].topW * 0.35);
        const ghostY = layout.bands[0].y0 + b.undeliveredExit.vBand * layout.bands[0].h;
        x = p1.x + (ghostX - p1.x) * t;
        y = p1.y + (ghostY - p1.y) * t;
        r = radii[0] * (1 - 0.18 * t);
        alpha = 1 - 0.74 * t;
        tone = t > 0.25 ? 'ghost_ochre' : tone;
        band = 0;
      } else {
        const p2 = bandLocalToPlate(layout.bands[1], b.s2.u, b.s2.v, radii[1]);
        x = p1.x + (p2.x - p1.x) * t;
        y = p1.y + (p2.y - p1.y) * t;
        r = radii[0] + (radii[1] - radii[0]) * t;
        band = t > 0.5 ? 1 : 0;
      }
    } else if (prog <= 0.5) {
      const t = moveT((prog - 0.25) / 0.25);
      if (b.role === FUNNEL_FATES.UNDELIVERED) {
        x = layout.bands[0].midRight - 14 - (1 - b.undeliveredExit.uSide) * (layout.bands[0].topW * 0.35);
        y = layout.bands[0].y0 + b.undeliveredExit.vBand * layout.bands[0].h;
        r = radii[0] * 0.82;
        alpha = 0.26;
        tone = 'ghost_ochre';
        band = 0;
      } else if (b.role === FUNNEL_FATES.MERGED) {
        const p2 = bandLocalToPlate(layout.bands[1], b.s2.u, b.s2.v, radii[1]);
        const p3 = bandLocalToPlate(layout.bands[2], b.s3.u, b.s3.v, radii[2]);
        // First 55%: visibly coalesce toward partner in Band 2 -> Band 3, leave faint ghost in Band 2
        if (t < 0.75) {
          const mt = t / 0.75;
          x = p2.x + (p3.x - p2.x) * mt;
          y = p2.y + (p3.y - p2.y) * mt;
          r = radii[1] * (1 - 0.2 * mt);
          alpha = 1 - 0.72 * mt;
          band = mt > 0.5 ? 2 : 1;
        } else {
          // Settle gently inside Band 2 as faint ghost echo so Band 2 stays visibly populated
          const gt = (t - 0.75) / 0.25;
          x = p3.x + (p2.x - p3.x) * gt;
          y = p3.y + (p2.y - p3.y) * gt;
          r = radii[1] * 0.80;
          alpha = 0.28;
          tone = 'ghost_prussian';
          band = 1;
        }
      } else {
        const p2 = bandLocalToPlate(layout.bands[1], b.s2.u, b.s2.v, radii[1]);
        const p3 = bandLocalToPlate(layout.bands[2], b.s3.u, b.s3.v, radii[2]);
        x = p2.x + (p3.x - p2.x) * t;
        y = p2.y + (p3.y - p2.y) * t;
        r = radii[1] + (radii[2] - radii[1]) * t;
        band = t > 0.5 ? 2 : 1;
      }
    } else if (prog <= 0.75) {
      const t = moveT((prog - 0.5) / 0.25);
      if (b.role === FUNNEL_FATES.UNDELIVERED) {
        x = layout.bands[0].midRight - 14 - (1 - b.undeliveredExit.uSide) * (layout.bands[0].topW * 0.35);
        y = layout.bands[0].y0 + b.undeliveredExit.vBand * layout.bands[0].h;
        r = radii[0] * 0.82;
        alpha = 0.26;
        tone = 'ghost_ochre';
        band = 0;
      } else if (b.role === FUNNEL_FATES.MERGED) {
        const p2 = bandLocalToPlate(layout.bands[1], b.s2.u, b.s2.v, radii[1]);
        x = p2.x;
        y = p2.y;
        r = radii[1] * 0.80;
        alpha = 0.28;
        tone = 'ghost_prussian';
        band = 1;
      } else if (b.role === FUNNEL_FATES.CENSORED) {
        const p3 = bandLocalToPlate(layout.bands[2], b.s3.u, b.s3.v, radii[2]);
        const trayX = layout.tray.x + 8 + b.traySlot.u * Math.max(16, layout.tray.w - 16);
        const trayY = layout.tray.y + 18 + b.traySlot.v * Math.max(16, layout.tray.h - 24);
        x = p3.x + (trayX - p3.x) * t;
        y = p3.y + (trayY - p3.y) * t;
        r = radii[2] * (1 - 0.1 * t);
        hatch = t;
        alpha = 1 - 0.45 * t;
        tone = 'censored_stone';
        band = 2;
      } else {
        const p3 = bandLocalToPlate(layout.bands[2], b.s3.u, b.s3.v, radii[2]);
        const p4 = bandLocalToPlate(layout.bands[3], b.s4.u, b.s4.v, radii[3]);
        x = p3.x + (p4.x - p3.x) * t;
        y = p3.y + (p4.y - p3.y) * t;
        r = radii[2] + (radii[3] - radii[2]) * t;
        band = t > 0.5 ? 3 : 2;
      }
    } else {
      const t = moveT((prog - 0.75) / 0.25);
      if (b.role === FUNNEL_FATES.UNDELIVERED) {
        x = layout.bands[0].midRight - 14 - (1 - b.undeliveredExit.uSide) * (layout.bands[0].topW * 0.35);
        y = layout.bands[0].y0 + b.undeliveredExit.vBand * layout.bands[0].h;
        r = radii[0] * 0.82;
        alpha = 0.26;
        tone = 'ghost_ochre';
        band = 0;
      } else if (b.role === FUNNEL_FATES.MERGED) {
        const p2 = bandLocalToPlate(layout.bands[1], b.s2.u, b.s2.v, radii[1]);
        x = p2.x;
        y = p2.y;
        r = radii[1] * 0.80;
        alpha = 0.28;
        tone = 'ghost_prussian';
        band = 1;
      } else if (b.role === FUNNEL_FATES.CENSORED) {
        x = layout.tray.x + 8 + b.traySlot.u * Math.max(16, layout.tray.w - 16);
        y = layout.tray.y + 18 + b.traySlot.v * Math.max(16, layout.tray.h - 24);
        r = radii[2] * 0.90;
        hatch = 1.0;
        alpha = 0.55;
        tone = 'censored_stone';
        band = 2;
      } else if (b.role === FUNNEL_FATES.NON_RETURN) {
        const p4 = bandLocalToPlate(layout.bands[3], b.s4.u, b.s4.v, radii[3]);
        x = p4.x;
        y = p4.y;
        r = radii[3] * (1 - 0.14 * t);
        alpha = 1 - 0.76 * t;
        tone = t > 0.2 ? 'cool_recede' : tone;
        band = 3;
      } else {
        // Returners glide smoothly into Band 5 and zoom up!
        const p4 = bandLocalToPlate(layout.bands[3], b.s4.u, b.s4.v, radii[3]);
        const p5 = bandLocalToPlate(layout.bands[4], b.s5.u, b.s5.v, radii[4]);
        x = p4.x + (p5.x - p4.x) * t;
        y = p4.y + (p5.y - p4.y) * t;
        r = radii[3] + (radii[4] - radii[3]) * t;
        alpha = 1.0;
        tone = 'vermilion';
        band = t > 0.35 ? 4 : 3;
      }
    }

    return {
      id: b.id,
      role: b.role,
      x,
      y,
      r: r * b.sizeJitter,
      alpha,
      hatch,
      tone,
      band,
    };
  });

  return {
    progress: prog,
    activeBand,
    transIdx,
    localT,
    radii,
    beads: out,
  };
}
