import {
  buildPrecomputedFunnelEnsemble,
  computePlateGeometry,
  evaluateFunnelAtProgress,
} from '../src/funnel/funnelModel.js';

export function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildHeroFallbackSvg(rate = 0.010994) {
  const w = 1440;
  const h = 900;
  const strands = 36;
  const survivorCount = Math.max(2, Math.round((rate / 0.02) * 5));
  const centerY = h * 0.76;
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
    const stroke = isS ? (s === 0 ? '#FF7A59' : '#FF4426') : s % 3 === 0 ? '#9E9687' : '#EFECE4';
    const op = isS ? (s === 0 ? '0.95' : '0.72') : Math.max(0.06, (1 - norm) * 0.24).toFixed(2);
    const sw = isS ? (s === 0 ? '2' : '1.25') : '0.85';
    paths.push(`<path d="${pts.join(' ')}" fill="none" stroke="${stroke}" stroke-opacity="${op}" stroke-width="${sw}" />`);
  }
  return `<svg class="hero-fallback-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${paths.join('')}</svg>`;
}

export const FUNNEL_PLAIN_STEPS = [
  { name: 'All orders', short: 'All orders', note: 'Starting total' },
  { name: 'Delivered orders', short: 'Delivered', note: 'Dropped undelivered' },
  { name: 'Individual buyers', short: 'Individual', note: 'Merged repeat orders' },
  { name: 'Had 90 days to buy again', short: 'Full 90 days', note: 'Too recent left out' },
  { name: 'Bought again', short: 'Bought again', note: 'Bought again in 90 days' },
];

export function funnelExactCount(derived, idx) {
  return derived.funnel_stages[idx].count_display;
}

export function buildFunnelSayHtml(derived, idx = 0) {
  const s = derived.funnel_stages;
  if (idx === 0) return `<b>${esc(s[0].count_display)}</b> orders start the count — every order recorded from 2016 to 2018.`;
  if (idx === 1) return `<b>${esc(s[1].count_display)}</b> delivered orders remain after removing <b>${esc(s[1].drop_display)}</b> canceled, unavailable, or undated orders.`;
  if (idx === 2) return `<b>${esc(s[2].count_display)}</b> individual buyers remain after merging <b>${esc(s[2].drop_display)}</b> repeat orders into one row per person.`;
  if (idx === 3) return `<b>${esc(s[3].count_display)}</b> buyers remain after leaving out <b>${esc(s[3].drop_display)}</b> who bought too recently to judge.`;
  return `<b>${esc(s[4].count_display)}</b> buyers bought again within 90 days — <b>${esc(s[4].drop_display)}</b> did not.`;
}

export function buildFunnelRailHtml(stages, derived) {
  return stages
    .map((st, idx) => {
      const meta = FUNNEL_PLAIN_STEPS[idx] || { short: st.short_title, note: '' };
      const exactCount = funnelExactCount(derived, idx);
      return `
      <button type="button" class="funnel-chip-card ${idx === 0 ? 'is-active' : ''} ${st.stage === 5 ? 'is-final' : ''}" data-funnel-stage="${idx}" aria-pressed="${idx === 0 ? 'true' : 'false'}" aria-current="${idx === 0 ? 'true' : 'false'}">
        <span class="chip-stage-lbl">${esc(meta.short)}</span>
        <span class="chip-num num-tabular">${esc(exactCount)}</span>
      </button>`;
    })
    .join('\n');
}

export function buildFunnelPlateHtml(claims, derived) {
  const w = 1000;
  const h = 440;
  const L = computePlateGeometry(w, h, derived);
  const ensemble = buildPrecomputedFunnelEnsemble(claims, derived, 1000, claims.olist.c05_repeat_90d.repeaters);
  const finalState = evaluateFunnelAtProgress(ensemble, L, 1.0);

  const sideLeftItems = L.bands
    .map(
      (b, i) =>
        `<div class="funnel-band-name ${i === 0 ? 'is-active' : ''}" data-band="${i}" style="top:${b.yMid.toFixed(1)}px">${esc(FUNNEL_PLAIN_STEPS[i].name)}</div>`,
    )
    .join('');

  const sideRightItems = L.bands
    .map(
      (b, i) =>
        `<div class="funnel-band-count num-tabular ${i === 0 ? 'is-active' : ''} ${i === 4 ? 'is-final' : ''}" data-band="${i}" style="top:${b.yMid.toFixed(1)}px">${esc(funnelExactCount(derived, i))}</div>`,
    )
    .join('');

  const bandPolys = L.bands
    .map((b, i) => {
      const pts = `${b.topX1.toFixed(1)},${b.y0.toFixed(1)} ${b.topX2.toFixed(1)},${b.y0.toFixed(1)} ${b.botX2.toFixed(1)},${b.y1.toFixed(1)} ${b.botX1.toFixed(1)},${b.y1.toFixed(1)}`;
      return `<polygon points="${pts}" fill="${i === 0 ? '#191B1F' : '#111214'}" stroke="${i === 0 ? '#E5FF3B' : '#2E3138'}" stroke-width="${i === 0 ? '1.5' : '1.2'}" />`;
    })
    .join('');

  const leaders = L.bands
    .map(
      (b) =>
        `<line x1="${(L.leftColX + L.leftColW + 6).toFixed(1)}" y1="${b.yMid.toFixed(1)}" x2="${(b.midLeft - 4).toFixed(1)}" y2="${b.yMid.toFixed(1)}" stroke="#2E3138" stroke-width="1" />` +
        `<line x1="${(b.midRight + 4).toFixed(1)}" y1="${b.yMid.toFixed(1)}" x2="${(L.rightColX - 6).toFixed(1)}" y2="${b.yMid.toFixed(1)}" stroke="#2E3138" stroke-width="1" />`,
    )
    .join('');

  const nojsCircles = finalState.beads
    .map((bd) => {
      const col = bd.tone === 'vermilion' ? '#FF4426' : '#9E9687';
      return `<circle cx="${bd.x.toFixed(1)}" cy="${bd.y.toFixed(1)}" r="${bd.r.toFixed(1)}" fill="${col}" fill-opacity="${Math.max(0.35, bd.alpha).toFixed(2)}" />`;
    })
    .join('');

  const svgMarkup = `<svg class="funnel-plate-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <text x="${L.silLeftBound}" y="16" fill="#9A968E" font-size="12" font-family="var(--font-sans)">Shapes not to scale</text>
    ${bandPolys}
    ${leaders}
    <rect x="${L.tray.x.toFixed(1)}" y="${L.tray.y.toFixed(1)}" width="${L.tray.w.toFixed(1)}" height="${L.tray.h.toFixed(1)}" rx="2" fill="#191B1F" stroke="#9A968E" stroke-width="1.2" stroke-dasharray="3 3" />
    <text x="${(L.tray.x + 6).toFixed(1)}" y="${(L.tray.y + 15).toFixed(1)}" fill="#EFECE4" font-size="12" font-weight="600" font-family="var(--font-sans)">Too recent</text>
    <g class="funnel-nojs-beads">${nojsCircles}</g>
  </svg>`;

  return `
    ${svgMarkup}
    <div class="funnel-side-left" style="left:${L.leftColX}px;width:${L.leftColW}px" aria-hidden="true">${sideLeftItems}</div>
    <div class="funnel-side-right" style="left:${L.rightColX}px;width:${L.rightColW}px" aria-hidden="true">${sideRightItems}</div>
  `;
}

// Interactive proportional funnel bar buttons for mobile (<700px) & reduced-motion
export function buildFunnelMobileBarsHtml(derived) {
  const stages = derived.funnel_stages;
  const max = stages[0].count;
  return `
  <div class="dk-chart dk-chart-on-a">
    ${stages
      .map((st, idx) => {
        const pct = Math.max(3, Math.round((st.count / max) * 100));
        return `
      <button type="button" class="chart-row fmb-row" data-funnel-stage="${idx}" aria-current="${idx === 0 ? 'true' : 'false'}" aria-pressed="${idx === 0 ? 'true' : 'false'}">
        <span class="cr-lbl">${esc(FUNNEL_PLAIN_STEPS[idx].name)}</span>
        <span class="cr-track" aria-hidden="true"><span class="cr-fill" style="width:${pct}%"></span></span>
        <span class="cr-val num-tabular">${esc(funnelExactCount(derived, idx))}</span>
      </button>`;
      })
      .join('\n')}
  </div>`;
}

export function buildFunnelExactTableHtml(derived) {
  const reasons = [
    'All orders in the raw Olist dataset',
    'Removed canceled, unavailable, or undated orders',
    'Merged follow-up orders per unique customer account',
    'Excluded buyers without 90 full days after delivery (right-censored)',
    'Placed a second order within 90 days after first delivery',
  ];
  const rows = derived.funnel_stages
    .map(
      (st, idx) => `
      <tr>
        <td>${esc(FUNNEL_PLAIN_STEPS[idx].name)}</td>
        <td class="num">${esc(st.count_display)}</td>
        <td class="num">${idx === 0 ? '—' : `-${esc(st.drop_display)}`}</td>
        <td>${esc(reasons[idx])}</td>
      </tr>`,
    )
    .join('');
  return `
  <table class="archival-table">
    <thead>
      <tr>
        <th>Step</th>
        <th class="num">Exact count</th>
        <th class="num">Removed</th>
        <th>Rule</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

// Shared 0%–2% scale for BOTH Time windows charts (30/60/90/180 and 90d delivery vs purchase)
const WINDOW_SHARED_MAX_PCT = 2.0;

// Time windows: strictly delivery-anchored 30 / 60 / 90 / 180 day rows
export function buildRepeatWindowChartHtml(windows, derived) {
  const rows = windows
    .map((win) => {
      const pct1dp = derived.plain.windows[`${win.window_days}d_pct_1dp`];
      const barPct = Math.min(100, (win.rate_pct / WINDOW_SHARED_MAX_PCT) * 100);
      const isMain = win.is_primary;
      return `
      <button type="button" class="chart-row tw-row" data-window-days="${win.window_days}" aria-current="${isMain ? 'true' : 'false'}">
        <span class="cr-lbl">${esc(win.window_days)} days</span>
        <span class="cr-track" aria-hidden="true"><span class="cr-fill" style="width:${barPct.toFixed(1)}%"></span></span>
        <span class="cr-val num-tabular">${esc(pct1dp)}</span>
      </button>`;
    })
    .join('\n');

  return `
  <div class="dk-chart dk-chart-on-b" id="tw-chart-card" data-scale-max="2.0">
    ${rows}
    <div class="dk-scale-foot" aria-hidden="true"><span>0%</span><span>1%</span><span>2%</span></div>
  </div>`;
}

// Separate 90-day starting-point comparison: delivery vs purchase (exact same 0%–2% scale)
export function buildAnchorCompareHtml(win90, purch, derived) {
  const delW = Math.min(100, (win90.rate_pct / WINDOW_SHARED_MAX_PCT) * 100);
  const purW = Math.min(100, (purch.rate_pct / WINDOW_SHARED_MAX_PCT) * 100);
  return `
  <div class="tw-anchor-compare">
    <h3 class="tw-anchor-heading">Same 90 days, different start date</h3>
    <p class="say say-sub" id="tw-anchor-say" aria-live="polite">Counted from <b>purchase</b>, 90-day repeat looks higher at <b>${esc(derived.plain.windows['90d_purchase_pct_1dp'])}</b> (${esc(purch.repeaters_display)} of ${esc(purch.n_display)}) because orders placed before delivery get counted.</p>
    <div class="dk-chart dk-chart-on-b" id="tw-anchor-card" data-scale-max="2.0">
      <button type="button" class="chart-row" data-tw-compare="delivery" aria-current="false">
        <span class="cr-lbl">Count from delivery</span>
        <span class="cr-track" aria-hidden="true"><span class="cr-fill" style="width:${delW.toFixed(1)}%"></span></span>
        <span class="cr-val num-tabular">${esc(derived.plain.windows['90d_pct_1dp'])}</span>
      </button>
      <button type="button" class="chart-row" data-tw-compare="purchase" aria-current="true">
        <span class="cr-lbl">Count from purchase</span>
        <span class="cr-track" aria-hidden="true"><span class="cr-fill" style="width:${purW.toFixed(1)}%"></span></span>
        <span class="cr-val num-tabular">${esc(derived.plain.windows['90d_purchase_pct_1dp'])}</span>
      </button>
      <div class="dk-scale-foot" aria-hidden="true"><span>0%</span><span>1%</span><span>2%</span></div>
    </div>
  </div>`;
}

export function buildRepeatTableRows(olist) {
  return olist.c06_windows
    .map(
      (w) => `
    <tr class="${w.is_primary ? 'row-primary' : ''}">
      <td>${esc(w.window_days)} days${w.is_primary ? ' (main)' : ''}</td>
      <td class="num">${esc(w.repeaters_display)}</td>
      <td class="num">${esc(w.n_display)}</td>
      <td class="num">${esc(w.rate_display)}</td>
    </tr>`,
    )
    .join('\n');
}

const DELAY_PLAIN_LABELS = {
  early: 'Early',
  'on time': 'On time',
  '1-3 days late': '1–3 days late',
  '4-7 days late': '4–7 days late',
  '8+ days late': '8+ days late',
};

// Clues Card 1: ALL 5 delay buckets (interactive buttons, default 8+ days late)
export function buildDelayClueCardChartHtml(buckets) {
  const defaultIdx = buckets.length - 1;
  return `
  <div class="dk-chart dk-chart-inner" id="clue-delay-chart">
    ${buckets
      .map((b, idx) => {
        const label = DELAY_PLAIN_LABELS[b.bucket] || b.bucket;
        const pctInt = Math.round(b.share_1_2_star_pct);
        return `
      <button type="button" class="chart-row cr-compact" data-delay-idx="${idx}" aria-current="${idx === defaultIdx ? 'true' : 'false'}">
        <span class="cr-lbl">${esc(label)}</span>
        <span class="cr-track" aria-hidden="true"><span class="cr-fill" style="width:${pctInt}%"></span></span>
        <span class="cr-val num-tabular">${pctInt}%</span>
      </button>`;
      })
      .join('\n')}
  </div>`;
}

// Clues Card 2: ALL 3 first-order rating groups vs 90-day repeat (default 4–5 stars)
export function buildReviewClueCardChartHtml(rev) {
  const maxPct = 1.6;
  const items = [
    { label: '1–2 stars', obj: rev.stars_1_2 },
    { label: '3 stars', obj: rev.stars_3 },
    { label: '4–5 stars', obj: rev.stars_4_5 },
  ];
  return `
  <div class="dk-chart dk-chart-inner" id="clue-review-chart">
    ${items
      .map((it, idx) => {
        const barPct = Math.min(100, (it.obj.rate_pct / maxPct) * 100);
        const valTxt = `${it.obj.rate_pct.toFixed(1)}%`;
        return `
      <button type="button" class="chart-row cr-compact" data-review-idx="${idx}" aria-current="${idx === 2 ? 'true' : 'false'}">
        <span class="cr-lbl">${esc(it.label)}</span>
        <span class="cr-track" aria-hidden="true"><span class="cr-fill" style="width:${barPct.toFixed(1)}%"></span></span>
        <span class="cr-val num-tabular">${esc(valTxt)}</span>
      </button>`;
      })
      .join('\n')}
  </div>`;
}

// Clues Card 3: Repeat buyers share vs delivered order value share (default Share of sales)
export function buildValueClueCardChartHtml(revShare, plainClues) {
  const maxPct = 7.0;
  const rows = [
    { label: 'Share of buyers', val: plainClues.buyer_share_pct_int, pct: revShare.repeat_customers_pct },
    { label: 'Share of sales', val: plainClues.value_share_pct_1dp, pct: revShare.repeat_value_share_pct },
  ];
  return `
  <div class="dk-chart dk-chart-inner" id="clue-value-chart">
    ${rows
      .map((r, idx) => {
        const barPct = Math.min(100, (r.pct / maxPct) * 100);
        return `
      <button type="button" class="chart-row cr-compact" data-value-idx="${idx}" aria-current="${idx === 1 ? 'true' : 'false'}">
        <span class="cr-lbl">${esc(r.label)}</span>
        <span class="cr-track" aria-hidden="true"><span class="cr-fill" style="width:${barPct.toFixed(1)}%"></span></span>
        <span class="cr-val num-tabular">${esc(r.val)}</span>
      </button>`;
      })
      .join('\n')}
  </div>`;
}

// Clues Card 4: Highest & lowest repeat categories (eligible buyers >= 300)
const FRIENDLY_CAT_LABELS = {
  fashion_bags_accessories: 'Fashion bags & accessories',
  furniture_living_room: 'Furniture (living room)',
  computers_accessories: 'Computers & accessories',
  cool_stuff: 'Cool stuff',
};

export function buildCategoryClueCardChartHtml(catExtremes) {
  const maxPct = 2.2;
  return `
  <div class="dk-chart dk-chart-inner" id="clue-category-chart">
    ${catExtremes.items
      .map((it, idx) => {
        const lbl = FRIENDLY_CAT_LABELS[it.category] || it.label;
        const barPct = Math.min(100, (it.rate_pct / maxPct) * 100);
        return `
      <button type="button" class="chart-row cr-compact" data-category-idx="${idx}" aria-current="${idx === 0 ? 'true' : 'false'}">
        <span class="cr-lbl">${esc(lbl)}</span>
        <span class="cr-track" aria-hidden="true"><span class="cr-fill" style="width:${barPct.toFixed(1)}%"></span></span>
        <span class="cr-val num-tabular">${esc(it.rate_1dp)}</span>
      </button>`;
      })
      .join('\n')}
  </div>`;
}

// Sticky 1,000-dot matrix side panel for wide screens (>= 1200px)
export function buildDotMatrixPanelHtml(initialLit = 11) {
  const cols = 25;
  const rows = 40;
  const pitch = 8;
  const rUnlit = 1.95;
  const rLit = 2.9;
  const dots = [];
  // Fill bottom-to-top, left-to-right so small counts (e.g. 11) anchor visibly at the base
  for (let i = 0; i < cols * rows; i += 1) {
    const col = i % cols;
    const rowFromBottom = Math.floor(i / cols);
    const row = rows - 1 - rowFromBottom;
    const cx = col * pitch + 4;
    const cy = row * pitch + 4;
    const isLit = i < initialLit;
    dots.push(
      `<circle data-dot-idx="${i}" cx="${cx}" cy="${cy}" r="${isLit ? rLit : rUnlit}" fill="${isLit ? '#FF4426' : '#666158'}" stroke="none" stroke-width="0" />`,
    );
  }
  return `
  <aside id="dot-matrix-panel" class="dot-matrix-panel" aria-label="1,000-dot visual scale">
    <p class="dmp-kicker" id="dot-panel-title">Out of 1,000 buyers</p>
    <svg id="dot-matrix-svg" class="dmp-svg" viewBox="0 0 ${cols * pitch} ${rows * pitch}" role="img" aria-label="1,000-dot grid showing ${initialLit} highlighted">
      ${dots.join('')}
    </svg>
    <p class="dmp-caption" id="dot-panel-caption" aria-live="polite">1 dot = 1 buyer. <b>${initialLit}</b> of 1,000 bought again within 90 days.</p>
  </aside>`;
}

export function buildDelayTechnicalRows(buckets) {
  return buckets
    .map(
      (b) => `
      <tr>
        <td>${esc(b.bucket)}</td>
        <td class="num">${esc(b.n_display)}</td>
        <td class="num">${esc(b.share_1_2_star_display)}</td>
        <td class="num">${esc(b.ci_display)}</td>
        <td class="num">${esc(b.mean_review_score)}</td>
      </tr>`,
    )
    .join('\n');
}

// Email example: toggle between Purchase rate and Spend per customer + 3 interactive arm rows
export function buildHillstromChartHtml(hillstrom) {
  const arms = [
    { label: 'No email', data: hillstrom.all_arms[0] },
    { label: "Women's-products email", data: hillstrom.all_arms[1] },
    { label: "Men's-products email", data: hillstrom.all_arms[2] },
  ];
  const maxPct = 1.6;
  return `
  <div class="dk-tabs" id="ab-metric-tabs" role="group" aria-label="Email metric">
    <button type="button" class="dk-tab" data-ab-metric="rate" aria-pressed="true">Purchase rate</button>
    <button type="button" class="dk-tab" data-ab-metric="spend" aria-pressed="false">Spend per customer</button>
  </div>
  <div class="dk-chart dk-chart-on-b" id="ab-chart-panel">
    ${arms
      .map((arm, idx) => {
        const w = Math.min(100, (arm.data.rate_pct / maxPct) * 100);
        return `
      <button type="button" class="chart-row ab-row" data-ab-idx="${idx}" aria-current="${idx === 2 ? 'true' : 'false'}">
        <span class="cr-lbl">${esc(arm.label)}</span>
        <span class="cr-track" aria-hidden="true"><span class="cr-fill" style="width:${w.toFixed(1)}%"></span></span>
        <span class="cr-val num-tabular">${esc(arm.data.rate_2dp)}</span>
      </button>`;
      })
      .join('\n')}
  </div>`;
}

// Testing / Peeking: interactive End only + After 1..10 checks buttons (default Check 10)
export function buildPeekingBarsHtml(sim, plainTesting) {
  const maxPct = 25.0;
  const fixedW = (sim.fixed_horizon.fp_rate_pct / maxPct) * 100;
  const lookRows = sim.ladder_looks
    .map((lk, idx) => {
      const w = (lk.fp_rate_pct / maxPct) * 100;
      const isLast = idx === sim.ladder_looks.length - 1;
      const lbl = lk.look === 1 ? 'After 1 check' : `After ${lk.look} checks`;
      return `
      <button type="button" class="chart-row pk-row" data-look="${lk.look}" aria-current="${isLast ? 'true' : 'false'}">
        <span class="cr-lbl pk-lbl">${esc(lbl)}</span>
        <span class="cr-track pk-track" aria-hidden="true">
          <span class="pk-cutoff" style="left:20%"></span>
          <span class="cr-fill pk-fill" style="width:${w.toFixed(1)}%"></span>
        </span>
        <span class="cr-val pk-val num-tabular">${isLast ? esc(plainTesting.peeking_pct_int) : `${Math.round(lk.fp_rate_pct)}%`}</span>
      </button>`;
    })
    .join('\n');

  return `
  <div class="dk-chart dk-chart-on-a" id="peeking-ladder">
    <button type="button" class="chart-row pk-row is-fixed" data-look="0" aria-current="false">
      <span class="cr-lbl pk-lbl">End only</span>
      <span class="cr-track pk-track" aria-hidden="true">
        <span class="pk-cutoff" style="left:20%"></span>
        <span class="cr-fill pk-fill" style="width:${fixedW.toFixed(1)}%"></span>
      </span>
      <span class="cr-val pk-val num-tabular">${esc(plainTesting.fixed_pct_int)}</span>
    </button>
    <div class="pk-divider" aria-hidden="true"><span>5% limit</span></div>
    ${lookRows}
    <div class="pk-axis-foot" aria-hidden="true">
      <div class="pk-axis-inner">
        <span style="left:0%">0%</span>
        <span style="left:40%">10%</span>
        <span style="left:80%">20%</span>
        <span style="left:100%">25%</span>
      </div>
    </div>
  </div>`;
}

// Test length: interactive lift rows showing weeks directly (default +0.5 points at 80% power)
export function buildTestLengthChartHtml(sizingRounded) {
  const rows80 = sizingRounded.filter((r) => r.power_pct === 80);
  const maxWks = 30;
  const labels = { 0.5: '+0.5 points', 1: '+1 point', 2: '+2 points' };
  return `
  <div class="dk-chart dk-chart-on-a" id="test-length-chart">
    ${rows80
      .map((row, idx) => {
        const w = Math.min(100, (row.total_weeks_int / maxWks) * 100);
        return `
      <button type="button" class="chart-row pwr-row" data-mde-choice="${row.mde_abs_pp.toFixed(1)}" aria-current="${idx === 0 ? 'true' : 'false'}">
        <span class="cr-lbl">${esc(labels[row.mde_abs_pp] || `+${row.mde_abs_pp} points`)}</span>
        <span class="cr-track" aria-hidden="true"><span class="cr-fill" style="width:${w.toFixed(1)}%"></span></span>
        <span class="cr-val num-tabular">${esc(row.total_weeks_int)} wk</span>
      </button>`;
      })
      .join('\n')}
  </div>`;
}

export function buildFooterLinksHtml(cfg) {
  const links = [
    { href: cfg.github_url, label: 'GitHub Repository', cursor: 'REPO' },
    { href: cfg.memo_url, label: 'Executive Memo', cursor: 'MEMO' },
    { href: cfg.ledger_url, label: 'Claims Ledger', cursor: 'LEDGER' },
  ];
  if (cfg.linkedin_url) {
    links.push({ href: cfg.linkedin_url, label: 'LinkedIn', cursor: 'PROFILE' });
  }
  return links
    .map(
      (l) =>
        `<a class="footer-link-btn" href="${esc(l.href)}" rel="noopener noreferrer" target="_blank" data-cursor-label="${l.cursor}">${esc(l.label)}</a>`,
    )
    .join('\n');
}
