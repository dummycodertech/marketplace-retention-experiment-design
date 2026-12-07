import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLAIMS_PATH = path.resolve(__dirname, 'src', 'data', 'claims.json');
const DERIVED_PATH = path.resolve(__dirname, 'src', 'data', 'derived.json');
const EXAMPLES_PATH = path.resolve(__dirname, 'src', 'data', 'examples.json');

function esc(val) {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHeroHorizonBtnsHtml(windows) {
  return windows
    .map((w) => {
      const label = `${w.window_days}D`;
      const active = w.is_primary ? ' is-active' : '';
      const pressed = w.is_primary ? 'true' : 'false';
      const title = `${w.rate_display} · ${w.repeaters_display} / ${w.n_display}`;
      return `<button type="button" class="horizon-btn${active}" data-horizon-days="${w.window_days}" aria-pressed="${pressed}" title="${esc(title)}">${esc(label)}</button>`;
    })
    .join('\n');
}

function buildHeroFallbackSvg(rate = 0.010994) {
  // Pure vector no-JS static approximation of the 64-strand obsidian retention field
  const w = 1440;
  const h = 900;
  const strands = 36;
  const survivorCount = Math.max(2, Math.round((rate / 0.02) * 5));
  const centerY = h * 0.48;
  const paths = [];
  for (let s = 0; s < strands; s += 1) {
    const norm = s / (strands - 1);
    const isS = s < survivorCount;
    const pts = [];
    for (let i = 0; i <= 48; i += 1) {
      const u = i / 48;
      const x = u * w;
      const w1 = Math.sin(u * 5.2 + norm * 4.0) * (18 + norm * 28);
      const w2 = Math.sin(u * 10.5 + norm * 7.2) * (6 + norm * 10);
      const entry = (norm - 0.5) * 90;
      const decay = isS ? -24 + s * 3.5 - u * 18 : Math.pow(u, 1.45) * (norm * h * 0.48) + entry * (1 - u * 0.35);
      const y = centerY + decay + (w1 + w2) * (0.35 + u * 0.65);
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const stroke = isS ? (s === 0 ? '#FF7A59' : '#FF4426') : s % 3 === 0 ? '#4272B2' : '#EFECE4';
    const op = isS ? (s === 0 ? '0.95' : '0.72') : Math.max(0.06, (1 - norm) * 0.24).toFixed(2);
    const sw = isS ? (s === 0 ? '2' : '1.25') : '0.85';
    paths.push(`<path d="${pts.join(' ')}" fill="none" stroke="${stroke}" stroke-opacity="${op}" stroke-width="${sw}" />`);
  }
  return `<svg class="hero-fallback-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${paths.join('')}</svg>`;
}

function buildFunnelRailHtml(stages) {
  return stages
    .map(
      (st, idx) => `
    <div class="funnel-chip ${idx === stages.length - 1 ? 'is-final' : ''}" data-funnel-stage="${idx}">
      <span class="chip-kicker">${esc(st.claim_id)} · Stage ${esc(st.stage)}</span>
      <span class="chip-num ${st.stage === 5 ? 'txt-vermilion' : ''}">${esc(st.count_display)}</span>
      <span class="chip-lbl">${esc(st.short_title)}</span>
    </div>`,
    )
    .join('\n');
}

function buildRepeatWindowSvg(windows) {
  const w = 640;
  const h = 280;
  const padL = 64;
  const padR = 46;
  const padT = 34;
  const padB = 46;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxPct = 2.0;

  const xs = windows.map((_, i) => padL + (i / (windows.length - 1)) * plotW);
  const ys = windows.map((win) => padT + plotH - (win.rate_pct / maxPct) * plotH);

  const yTicks = [0, 0.5, 1.0, 1.5, 2.0].map((t) => {
    const ty = padT + plotH - (t / maxPct) * plotH;
    return `
      <line x1="${padL}" y1="${ty.toFixed(1)}" x2="${w - padR}" y2="${ty.toFixed(1)}" stroke="#CBC3B4" stroke-width="1" />
      <text x="${padL - 10}" y="${(ty + 4).toFixed(1)}" text-anchor="end" class="svg-sans-muted">${t.toFixed(1)}%</text>`;
  });

  const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(' ');

  const points = windows
    .map((win, i) => {
      const x = xs[i];
      const y = ys[i];
      const isPrimary = win.is_primary;
      const dotColor = isPrimary ? '#E83820' : '#1D428A';
      const lblColor = isPrimary ? '#B82814' : '#111110';
      return `
      <g class="win-point" style="--pt-idx:${i}">
        <line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" stroke="${dotColor}" stroke-opacity="0.45" stroke-dasharray="3 3" />
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isPrimary ? '6.5' : '4.5'}" fill="${dotColor}" stroke="#111110" stroke-width="1.5" />
        <text x="${x.toFixed(1)}" y="${(y - 14).toFixed(1)}" text-anchor="middle" class="svg-sans-val" fill="${lblColor}">${esc(win.rate_display)}</text>
        <text x="${x.toFixed(1)}" y="${(padT + plotH + 22).toFixed(1)}" text-anchor="middle" class="svg-sans-muted">${esc(win.label)}${isPrimary ? ' (primary)' : ''}</text>
      </g>`;
    })
    .join('\n');

  return `<svg class="archival-svg repeat-overlay-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Repeat purchase rate curve across 30, 60, 90, and 180 days post-delivery">
    <g class="win-axes">
      ${yTicks.join('\n')}
    </g>
    <path class="win-fallback-path" d="${d}" fill="none" stroke="#1D428A" stroke-width="2.5" />
    ${points}
  </svg>`;
}

function buildRepeatTableRows(olist) {
  const rows = olist.c06_windows.map(
    (w) => `
    <tr class="${w.is_primary ? 'row-primary' : ''}">
      <td>${esc(w.title)}</td>
      <td class="num">${esc(w.repeaters_display)}</td>
      <td class="num">${esc(w.n_display)}</td>
      <td class="num ${w.is_primary ? 'txt-vermilion' : ''}">${esc(w.rate_display)}</td>
      <td class="num">${esc(w.claim_id)}</td>
    </tr>`,
  );
  const pa = olist.c06_purchase_anchored;
  rows.push(`
    <tr class="row-muted">
      <td>90d purchase-anchored (sensitivity)</td>
      <td class="num">${esc(pa.repeaters_display)}</td>
      <td class="num">${esc(pa.n_display)}</td>
      <td class="num">${esc(pa.rate_display)}</td>
      <td class="num">${esc(pa.claim_id)}</td>
    </tr>`);
  return rows.join('\n');
}

function buildHillstromBarsSvg(hillstrom) {
  // Ordered: Control No E-Mail (Cobalt dashed), Men's E-Mail (Vermilion solid), Women's E-Mail (Vermilion halftone)
  const orderedArms = [hillstrom.all_arms[0], hillstrom.all_arms[2], hillstrom.all_arms[1]];
  const w = 640;
  const h = 238;
  const labelW = 136;
  const trackW = 294;
  const maxPct = 1.6;
  const xFor = (pct) => labelW + (pct / maxPct) * trackW;

  const ticks = [0, 0.5, 1.0, 1.5].map((t) => {
    const tx = xFor(t);
    return `
      <line x1="${tx.toFixed(1)}" y1="22" x2="${tx.toFixed(1)}" y2="188" stroke="#B2BFB0" stroke-width="1" />
      <text x="${tx.toFixed(1)}" y="208" text-anchor="middle" class="svg-sans-sage-sub">${t.toFixed(1)}%</text>`;
  });

  const bars = orderedArms
    .map((arm, idx) => {
      const y = 34 + idx * 54;
      const barW = xFor(arm.rate_pct) - labelW;
      const ciX1 = xFor(arm.wilson_low_pct);
      const ciX2 = xFor(arm.wilson_high_pct);

      const isCtrl = arm.arm === 'No E-Mail';
      const isMens = arm.arm === 'Mens E-Mail';
      const barRect = isCtrl
        ? `<rect class="ab-bar" x="${labelW}" y="6" width="${barW.toFixed(1)}" height="22" fill="#D6E0D3" stroke="#1D428A" stroke-width="2" stroke-dasharray="6 4" rx="1" />`
        : isMens
          ? `<rect class="ab-bar" x="${labelW}" y="6" width="${barW.toFixed(1)}" height="22" fill="#E83820" rx="1" />`
          : `<rect class="ab-bar" x="${labelW}" y="6" width="${barW.toFixed(1)}" height="22" fill="url(#halftone-vermilion)" stroke="#E83820" stroke-width="1.5" rx="1" />`;

      const lblColor = isCtrl ? '#1D428A' : '#B82814';
      const holmText =
        arm.holm_p_display === '—'
          ? `Baseline · Wilson 95% CI ${arm.wilson_ci_display}`
          : `${arm.abs_diff_display} (${arm.diff_ci_display}) · Holm p = ${arm.holm_p_display}`;

      return `
      <g class="ab-arm-group" transform="translate(0, ${y})">
        <text x="${labelW - 12}" y="14" text-anchor="end" class="svg-sans-val" fill="${lblColor}">${esc(arm.arm)}</text>
        <text x="${labelW - 12}" y="28" text-anchor="end" class="svg-sans-sage-sub">n=${esc(arm.n_display)}</text>
        <rect x="${labelW}" y="6" width="${trackW}" height="22" fill="#F5F1E8" stroke="#B2BFB0" stroke-width="1" rx="1" />
        ${barRect}
        <g class="ab-ci">
          <line x1="${ciX1.toFixed(1)}" y1="17" x2="${ciX2.toFixed(1)}" y2="17" stroke="#F5F1E8" stroke-width="4" />
          <line x1="${ciX1.toFixed(1)}" y1="17" x2="${ciX2.toFixed(1)}" y2="17" stroke="#111110" stroke-width="2" />
          <line x1="${ciX1.toFixed(1)}" y1="11" x2="${ciX1.toFixed(1)}" y2="23" stroke="#111110" stroke-width="2" />
          <line x1="${ciX2.toFixed(1)}" y1="11" x2="${ciX2.toFixed(1)}" y2="23" stroke="#111110" stroke-width="2" />
        </g>
        <text class="ab-rate svg-sans-val" x="${(ciX2 + 10).toFixed(1)}" y="19" fill="${lblColor}">${esc(arm.rate_display)}</text>
        <text class="ab-holm svg-sans-sage-sub" x="${labelW}" y="42">${esc(holmText)}</text>
      </g>`;
    })
    .join('\n');

  return `<svg class="archival-svg ab-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Hillstrom three-arm conversion rates: No E-Mail control dashed cobalt, Mens E-Mail solid vermilion, Womens E-Mail halftone vermilion with confidence intervals and Holm p-values">
    <defs>
      <pattern id="halftone-vermilion" width="6" height="6" patternUnits="userSpaceOnUse">
        <rect width="6" height="6" fill="#D6E0D3" />
        <circle cx="2" cy="2" r="1.4" fill="#E83820" />
        <circle cx="5" cy="5" r="1.4" fill="#E83820" />
      </pattern>
    </defs>
    ${ticks.join('\n')}
    ${bars}
  </svg>`;
}

function buildHillstromTableRows(hillstrom) {
  const ordered = [hillstrom.all_arms[0], hillstrom.all_arms[2], hillstrom.all_arms[1]];
  return ordered
    .map((a) => {
      const swatch =
        a.arm === 'No E-Mail'
          ? 'swatch-cobalt'
          : a.arm === 'Mens E-Mail'
            ? 'swatch-vermilion'
            : 'swatch-halftone';
      const rateCls = a.arm === 'No E-Mail' ? '' : 'txt-vermilion';
      return `
    <tr>
      <td><span class="swatch ${swatch}" aria-hidden="true"></span>${esc(a.arm)}</td>
      <td class="num">${esc(a.n_display)}<br /><span class="tbl-sub-sage">${esc(a.events)} conv.</span></td>
      <td class="num ${rateCls}">${esc(a.rate_display)}</td>
      <td class="num">${esc(a.abs_diff_display)}</td>
      <td class="num ci-wrap">${esc(a.diff_ci_display)}</td>
      <td class="num">${esc(a.holm_p_display)}</td>
    </tr>`;
    })
    .join('\n');
}

function buildPeekingChartSvg(sim) {
  const w = 600;
  const h = 362;
  const x0 = 132;
  const plotW = 402;
  const maxRate = 25.0;
  const xFor = (pct) => x0 + (pct / maxRate) * plotW;

  // Vertical 0%..25% grid + tick labels
  const gridTicks = [0, 5, 10, 15, 20, 25].map((pct) => {
    const x = xFor(pct);
    const isAlpha = pct === 5;
    return `
      <line x1="${x.toFixed(1)}" y1="26" x2="${x.toFixed(1)}" y2="334" stroke="${isAlpha ? '#E5FF3B' : '#2E3138'}" stroke-width="${isAlpha ? '1.5' : '1'}" ${isAlpha ? 'stroke-dasharray="4 3"' : ''} />
      <text x="${x.toFixed(1)}" y="352" text-anchor="middle" class="svg-sans-press-muted" fill="${isAlpha ? '#E5FF3B' : '#9A968E'}">${pct}%</text>`;
  });

  // Row 0: Fixed-horizon baseline (4.80% <= 5.0% -> #9A968E)
  const fixedRate = sim.fixed_horizon.fp_rate_pct;
  const fixedW = (fixedRate / maxRate) * plotW;
  const fixedRow = `
    <g class="ladder-step">
      <text x="${x0 - 10}" y="44" text-anchor="end" class="svg-sans-press-muted">Fixed look 10 only</text>
      <rect x="${x0}" y="32" width="${plotW}" height="14" fill="#111214" stroke="#2E3138" stroke-width="1" />
      <rect class="ladder-bar-fill" x="${x0}" y="32" width="${fixedW.toFixed(1)}" height="14" fill="#9A968E" />
      <text x="${(x0 + fixedW + 8).toFixed(1)}" y="43" class="svg-sans-val" fill="#F5F1E8">${esc(sim.fixed_horizon.fp_rate_display)}</text>
    </g>
    <line x1="16" y1="56" x2="584" y2="56" stroke="#2E3138" stroke-width="1" />`;

  // Rows L1..L10 bound to actual cumulative false-positive trajectory (5.60% -> 19.60%)
  const lookRows = sim.ladder_looks
    .map((lk, i) => {
      const y = 68 + i * 26;
      const barW = (lk.fp_rate_pct / maxRate) * plotW;
      const fill = lk.breaches_alpha ? '#FF4426' : '#9A968E';
      const isLast = i === sim.ladder_looks.length - 1;
      const labelEl = isLast
        ? `<rect x="${(x0 + barW + 6).toFixed(1)}" y="${y}" width="54" height="16" rx="1" fill="#E5FF3B" />
           <text x="${(x0 + barW + 33).toFixed(1)}" y="${y + 12}" text-anchor="middle" class="svg-sans-val" fill="#111214">${esc(lk.fp_rate_display)}</text>`
        : `<text x="${(x0 + barW + 8).toFixed(1)}" y="${y + 12}" class="svg-sans-val" fill="#F5F1E8">${esc(lk.fp_rate_display)}</text>`;

      return `
      <g class="ladder-step">
        <text x="${x0 - 78}" y="${y + 12}" class="svg-sans-val" fill="${isLast ? '#E5FF3B' : '#F5F1E8'}">Look ${lk.look}</text>
        <text x="${x0 - 10}" y="${y + 12}" text-anchor="end" class="svg-sans-press-muted">${esc(lk.cumulative_display)}</text>
        <rect x="${x0}" y="${y + 1}" width="${plotW}" height="14" fill="#111214" stroke="#2E3138" stroke-width="1" />
        <rect class="ladder-bar-fill" x="${x0}" y="${y + 1}" width="${barW.toFixed(1)}" height="14" fill="${fill}" />
        ${labelEl}
      </g>`;
    })
    .join('\n');

  const alphaX = xFor(5);
  return `<svg class="archival-svg peeking-chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Ten interim looks cumulative false-positive trajectory climbing from 5.60% at L1 to 19.60% at L10 against fixed horizon 4.80% and 5.0% nominal alpha threshold">
    ${fixedRow}
    ${gridTicks.join('\n')}
    <text x="${(alphaX + 5).toFixed(1)}" y="18" class="svg-sans-val" fill="#E5FF3B">5.0% nominal alpha</text>
    ${lookRows}
    <line x1="${alphaX.toFixed(1)}" y1="22" x2="${alphaX.toFixed(1)}" y2="334" stroke="#E5FF3B" stroke-width="1.5" stroke-dasharray="4 3" />
  </svg>`;
}

function injectClaimsHtmlPlugin() {
  return {
    name: 'inject-paper-claims',
    transformIndexHtml(html) {
      const claims = JSON.parse(fs.readFileSync(CLAIMS_PATH, 'utf8'));
      const derived = JSON.parse(fs.readFileSync(DERIVED_PATH, 'utf8'));
      const examplesData = JSON.parse(fs.readFileSync(EXAMPLES_PATH, 'utf8'));
      const askPreview = examplesData.examples.filter((e) => ['EX03', 'EX05', 'EX08'].includes(e.id));
      const firstEx = askPreview[0];
      const earlyBucket = claims.olist.c11_delay_buckets.find((b) => b.bucket === 'early');
      const d8Bucket = claims.olist.c11_delay_buckets.find((b) => b.bucket === '8+ days late');

      const formatSql = (sql) =>
        sql
          .replace(/^SELECT \* FROM \(\n/, '')
          .replace(/\n\) AS _guarded_subq\nLIMIT \d+$/, '')
          .replace(/\s+(FROM|WHERE|ORDER BY|LIMIT)\s+/g, '\n$1 ');

      const tabsHtml = askPreview
        .map(
          (ex, i) =>
            `<button type="button" role="tab" aria-selected="${i === 0 ? 'true' : 'false'}" class="ex-tab ${i === 0 ? 'is-active' : ''}" data-ex-idx="${i}">${esc(ex.id)} · ${esc(ex.title)}</button>`,
        )
        .join('\n');

      const tokens = {
        '{{C01_RAW_ORDERS}}': esc(claims.olist.c01_raw_orders.display),
        '{{C02_DELIVERED_ORDERS}}': esc(claims.olist.c02_delivered_orders.display),
        '{{C04_ELIGIBLE}}': esc(claims.olist.c04_eligible_customers.display),
        '{{C04_EXCLUDED}}': esc(claims.olist.c04_eligible_customers.excluded_censored_display),
        '{{C05_REPEATERS}}': esc(claims.olist.c05_repeat_90d.repeaters_display),
        '{{C05_REPEAT_RATE}}': esc(claims.olist.c05_repeat_90d.rate_display),
        '{{C05_DOTS_IN_1K}}': esc(claims.olist.c05_repeat_90d.dots_in_thousand),
        '{{C05_CENSORED_90D}}': esc(claims.olist.c06_windows[2].censored_display),
        '{{HERO_HORIZON_BTNS_HTML}}': buildHeroHorizonBtnsHtml(claims.olist.c06_windows),
        '{{HERO_FALLBACK_SVG}}': buildHeroFallbackSvg(claims.olist.c05_repeat_90d.rate_pct / 100),
        '{{C06_30D}}': esc(claims.olist.c06_windows[0].rate_display),
        '{{C06_60D}}': esc(claims.olist.c06_windows[1].rate_display),
        '{{C06_90D}}': esc(claims.olist.c06_windows[2].rate_display),
        '{{C06_180D}}': esc(claims.olist.c06_windows[3].rate_display),
        '{{C06_PURCHASE_90D}}': esc(claims.olist.c06_purchase_anchored.rate_display),
        '{{C06_PURCHASE_90D_SHORT}}': esc(claims.olist.c06_purchase_anchored.rate_short_display),
        '{{C06_PURCHASE_90D_NUM}}': esc(claims.olist.c06_purchase_anchored.repeaters_display),
        '{{C06_PURCHASE_90D_DEN}}': esc(claims.olist.c06_purchase_anchored.n_display),
        '{{C11_EARLY_BAD_PCT}}': esc(earlyBucket.share_1_2_star_display),
        '{{C11_LATE8_BAD_PCT}}': esc(d8Bucket.share_1_2_star_display),
        '{{C13_COOL_STUFF_PCT}}': esc(claims.olist.context_notes.c13_cool_stuff_pct),
        '{{C18_MIDNIGHT_ORDERS}}': esc(claims.olist.context_notes.c18_midnight_boundary_orders),
        '{{C21_WEEKLY_TRAFFIC}}': esc(claims.olist.context_notes.c21_weekly_traffic),
        '{{C21_TOTAL_N}}': esc(claims.olist.context_notes.c21_total_n_05pp),
        '{{C21_ENROLL_WEEKS}}': esc(claims.olist.context_notes.c21_enrollment_weeks_05pp),
        '{{C21_FOLLOWUP_WEEKS}}': esc(claims.olist.context_notes.c21_followup_weeks_05pp),
        '{{C21_TOTAL_WEEKS}}': esc(claims.olist.context_notes.c21_total_weeks_05pp),
        '{{C22_SRM_N}}': esc(claims.hillstrom.srm_n),
        '{{C22_SRM_P}}': esc(claims.hillstrom.srm_p),
        '{{C22_MAX_SMD}}': esc(claims.hillstrom.max_abs_smd),
        '{{C23_CTRL_RATE}}': esc(claims.hillstrom.all_arms[0].rate_display),
        '{{C23_WOMENS_RATE}}': esc(claims.hillstrom.all_arms[1].rate_display),
        '{{C23_WOMENS_DIFF}}': esc(claims.hillstrom.all_arms[1].abs_diff_display),
        '{{C23_WOMENS_CI}}': esc(claims.hillstrom.all_arms[1].diff_ci_display),
        '{{C23_WOMENS_HOLM}}': esc(claims.hillstrom.all_arms[1].holm_p_display),
        '{{C23_MENS_RATE}}': esc(claims.hillstrom.all_arms[2].rate_display),
        '{{C23_MENS_DIFF}}': esc(claims.hillstrom.all_arms[2].abs_diff_display),
        '{{C23_MENS_CI}}': esc(claims.hillstrom.all_arms[2].diff_ci_display),
        '{{C23_MENS_HOLM}}': esc(claims.hillstrom.all_arms[2].holm_p_display),
        '{{C25_SIM_RUNS}}': esc(claims.simulations.n_simulations),
        '{{C25_SIM_N_ARM}}': esc(claims.simulations.n_per_arm),
        '{{C25_SIM_LOOKS}}': esc(claims.simulations.n_looks),
        '{{C25_PEEK_RATE}}': esc(claims.simulations.peeking.fp_rate_display),
        '{{C25_PEEK_CI}}': esc(claims.simulations.peeking.ci_display),
        '{{C25_FIXED_RATE}}': esc(claims.simulations.fixed_horizon.fp_rate_display),
        '{{C25_FIXED_CI}}': esc(claims.simulations.fixed_horizon.ci_display),
        '{{C26_AI_A_PCT}}': esc(claims.ai_eval.cond_a_pct),
        '{{C26_AI_A_CNT}}': esc(`${claims.ai_eval.cond_a_correct}/${claims.ai_eval.n_questions}`),
        '{{C26_AI_B_PCT}}': esc(claims.ai_eval.cond_b_pct),
        '{{C26_AI_B_CNT}}': esc(`${claims.ai_eval.cond_b_correct}/${claims.ai_eval.n_questions}`),
        '{{C26_MCNEMAR_P}}': esc(claims.ai_eval.mcnemar_p_exact),
        '{{FUNNEL_RAIL_HTML}}': buildFunnelRailHtml(derived.funnel_stages),
        '{{REPEAT_WINDOW_SVG}}': buildRepeatWindowSvg(claims.olist.c06_windows),
        '{{REPEAT_TABLE_ROWS}}': buildRepeatTableRows(claims.olist),
        '{{HILLSTROM_BARS_SVG}}': buildHillstromBarsSvg(claims.hillstrom),
        '{{HILLSTROM_TABLE_ROWS}}': buildHillstromTableRows(claims.hillstrom),
        '{{PEEKING_CHART_SVG}}': buildPeekingChartSvg(claims.simulations),
        '{{ASK_TABS_HTML}}': tabsHtml,
        '{{ASK_DEFAULT_BADGE}}': esc('Pre-computed example. Not a live model call.'),
        '{{ASK_DEFAULT_Q}}': esc(firstEx.question),
        '{{ASK_DEFAULT_SQL}}': esc(formatSql(firstEx.sql)),
      };

      let out = html;
      for (const [k, v] of Object.entries(tokens)) {
        out = out.split(k).join(v);
      }
      return out;
    },
  };
}

function preloadAboveFoldFontsPlugin() {
  const TARGET_BASENAMES = [
    'newsreader-latin-opsz-normal',
    'ibm-plex-sans-latin-400-normal',
    'ibm-plex-sans-latin-500-normal',
    'jetbrains-mono-latin-wght-normal',
  ];
  return {
    name: 'preload-above-fold-fonts',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const indexHtml = bundle['index.html'];
      if (!indexHtml || indexHtml.type !== 'asset') return;
      const preloadLinks = Object.keys(bundle)
        .filter((fileName) => fileName.endsWith('.woff2') && TARGET_BASENAMES.some((base) => fileName.includes(base)))
        .sort()
        .map(
          (fileName) =>
            `    <link rel="preload" as="font" type="font/woff2" crossorigin href="/${fileName}" />`,
        )
        .join('\n');
      if (preloadLinks) {
        indexHtml.source = String(indexHtml.source).replace('</head>', `${preloadLinks}\n  </head>`);
      }
    },
  };
}

export default defineConfig({
  plugins: [injectClaimsHtmlPlugin(), preloadAboveFoldFontsPlugin()],
  build: {
    target: 'es2022',
    cssMinify: true,
    minify: 'esbuild',
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        typeTest: path.resolve(__dirname, 'type-test/index.html'),
        typeTestMono: path.resolve(__dirname, 'type-test/mono/index.html'),
      },
    },
  },
});
