export function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildHeroHorizonBtnsHtml(windows) {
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

export function buildHeroFallbackSvg(rate = 0.010994) {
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

import {
  bandLocalToPlate,
  buildPrecomputedFunnelEnsemble,
  computePlateGeometry,
  evaluateFunnelAtProgress,
} from '../src/funnel/funnelModel.js';

function stageTitleLower(shortTitle) {
  const s = String(shortTitle || '').trim();
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : '';
}

function stageChangeLabel(st) {
  if (st.stage === 1) return 'Baseline';
  if (st.stage === 2) return `${st.drop_display} not delivered`;
  if (st.stage === 3) return `${st.drop_display} merged`;
  if (st.stage === 4) return `${st.drop_display} censored`;
  return `${st.drop_display} didn't return`;
}

export function buildFunnelRailHtml(stages) {
  return stages
    .map((st, idx) => {
      const chg = stageChangeLabel(st);
      return `
      <button type="button" class="funnel-chip-card ${idx === 0 ? 'is-active' : ''} ${st.stage === 5 ? 'is-final' : ''}" data-funnel-stage="${idx}" aria-pressed="${idx === 0 ? 'true' : 'false'}">
        <span class="chip-top-row">
          <span class="chip-stage-lbl">Stage ${esc(st.stage)}</span>
          <span class="chip-num ${st.stage === 5 ? 'txt-vermilion' : ''}">${esc(st.count_display)}</span>
        </span>
        <span class="chip-change">${esc(chg)}</span>
      </button>`;
    })
    .join('\n');
}

export function buildFunnelPlateHtml(claims, derived) {
  const stages = derived.funnel_stages;
  const w = 1000;
  const h = 440;
  const L = computePlateGeometry(w, h, derived);
  const ensemble = buildPrecomputedFunnelEnsemble(claims, derived, 1000, claims.olist.c05_repeat_90d.repeaters);
  const finalState = evaluateFunnelAtProgress(ensemble, L, 1.0);

  const sideLeftItems = L.bands
    .map((b, i) => `<div class="funnel-band-name ${i === 0 ? 'is-active' : ''}" data-band="${i}" style="top:${b.yMid.toFixed(1)}px">${b.stageNum} · ${esc(b.label)}</div>`)
    .join('');

  const sideRightItems = L.bands
    .map((b, i) => `<div class="funnel-band-count num-tabular ${i === 0 ? 'is-active' : ''} ${i === 4 ? 'is-final' : ''}" data-band="${i}" style="top:${b.yMid.toFixed(1)}px">${esc(stages[i].count_display)}</div>`)
    .join('');

  const bandPolys = L.bands
    .map((b, i) => {
      const pts = `${b.topX1.toFixed(1)},${b.y0.toFixed(1)} ${b.topX2.toFixed(1)},${b.y0.toFixed(1)} ${b.botX2.toFixed(1)},${b.y1.toFixed(1)} ${b.botX1.toFixed(1)},${b.y1.toFixed(1)}`;
      return `<polygon points="${pts}" fill="${i === 4 ? '#E8E2D6' : '#F7F4EE'}" fill-opacity="${i === 4 ? '0.96' : '0.45'}" stroke="#9E9687" stroke-width="1" stroke-dasharray="3 3" />`;
    })
    .join('');

  const leaders = L.bands
    .map(
      (b) =>
        `<line x1="${(L.leftColX + L.leftColW + 6).toFixed(1)}" y1="${b.yMid.toFixed(1)}" x2="${(b.midLeft - 4).toFixed(1)}" y2="${b.yMid.toFixed(1)}" stroke="#CFC7B8" stroke-width="1" />` +
        `<line x1="${(b.midRight + 4).toFixed(1)}" y1="${b.yMid.toFixed(1)}" x2="${(L.rightColX - 6).toFixed(1)}" y2="${b.yMid.toFixed(1)}" stroke="#CFC7B8" stroke-width="1" />`,
    )
    .join('');

  // SSR / No-JS static Stage-5 beads inside SVG (replaced live when JS/WebGL mounts)
  const nojsCircles = finalState.beads
    .map((bd) => {
      const col =
        bd.tone === 'vermilion'
          ? '#C6492E'
          : bd.tone === 'ghost_ochre'
            ? '#A66E22'
            : bd.tone === 'censored_stone'
              ? '#666158'
              : '#2B4C65';
      return `<circle cx="${bd.x.toFixed(1)}" cy="${bd.y.toFixed(1)}" r="${bd.r.toFixed(1)}" fill="${col}" fill-opacity="${bd.alpha.toFixed(2)}" />`;
    })
    .join('');

  const svgMarkup = `<svg class="funnel-plate-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <text x="${L.silLeftBound}" y="16" fill="#666158" font-size="12" font-family="var(--font-sans)">not to scale</text>
    <text x="${L.silRightBound}" y="16" text-anchor="end" fill="#666158" font-size="12" font-family="var(--font-sans)" class="funnel-scale-svg-txt">1 bead is about ${esc(stages[0].units_per_bead)} orders/buyers; counts rounded</text>
    ${bandPolys}
    ${leaders}
    <rect x="${L.tray.x.toFixed(1)}" y="${L.tray.y.toFixed(1)}" width="${L.tray.w.toFixed(1)}" height="${L.tray.h.toFixed(1)}" rx="2" fill="#F2EEE6" stroke="#9E9687" stroke-width="1" stroke-dasharray="3 3" />
    <text x="${(L.tray.x + 6).toFixed(1)}" y="${(L.tray.y + 13).toFixed(1)}" fill="#666158" font-size="12" font-weight="600" font-family="var(--font-sans)">Can't judge yet</text>
    <g class="funnel-nojs-beads">${nojsCircles}</g>
  </svg>`;

  return `
    ${svgMarkup}
    <div class="funnel-side-left" style="left:${L.leftColX}px;width:${L.leftColW}px" aria-hidden="true">${sideLeftItems}</div>
    <div class="funnel-side-right" style="left:${L.rightColX}px;width:${L.rightColW}px" aria-hidden="true">${sideRightItems}</div>
  `;
}

export function buildFunnelStaticPanelsHtml(claims, derived) {
  const stages = derived.funnel_stages;
  const w = 620;
  const h = 230;
  const L = computePlateGeometry(w, h, derived);
  const ensemble = buildPrecomputedFunnelEnsemble(claims, derived, 500, claims.olist.c05_repeat_90d.repeaters);

  return stages
    .map((st, idx) => {
      const u = idx * 0.25;
      const evalState = evaluateFunnelAtProgress(ensemble, L, u);
      const polys = L.bands
        .map((b, bi) => {
          const pts = `${b.topX1.toFixed(1)},${b.y0.toFixed(1)} ${b.topX2.toFixed(1)},${b.y0.toFixed(1)} ${b.botX2.toFixed(1)},${b.y1.toFixed(1)} ${b.botX1.toFixed(1)},${b.y1.toFixed(1)}`;
          return `<polygon points="${pts}" fill="${bi === idx ? '#E8E2D6' : '#F7F4EE'}" fill-opacity="${bi === idx ? '0.96' : '0.35'}" stroke="#9E9687" stroke-width="1" stroke-dasharray="3 3" />`;
        })
        .join('');

      const lattice = L.bands
        .map((b, bi) => {
          if (bi <= idx) return '';
          return (ensemble.lattices[bi] || [])
            .map((pt) => {
              const p = bandLocalToPlate(b, pt.u, pt.v, 2);
              return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="1.4" fill="#9E9687" fill-opacity="0.48" />`;
            })
            .join('');
        })
        .join('');

      const circles = evalState.beads
        .map((bd) => {
          const col =
            bd.tone === 'vermilion'
              ? '#C6492E'
              : bd.tone === 'ghost_ochre'
                ? '#A66E22'
                : bd.tone === 'censored_stone'
                  ? '#666158'
                  : '#2B4C65';
          return `<circle cx="${bd.x.toFixed(1)}" cy="${bd.y.toFixed(1)}" r="${Math.max(1.8, bd.r * 0.72).toFixed(1)}" fill="${col}" fill-opacity="${bd.alpha.toFixed(2)}" />`;
        })
        .join('');

      const scaleLine =
        idx === 4
          ? `${ensemble.plan.counts.returner} beads is about ${claims.olist.c05_repeat_90d.repeaters_display} buyers (rounded)`
          : `1 bead is about ${st.units_per_bead}; counts rounded`;

      return `
      <article class="funnel-static-step">
        <div class="funnel-static-head">
          <span class="chip-stage-lbl">Stage ${esc(st.stage)} · ${esc(stageChangeLabel(st))}</span>
          <strong class="num-tabular ${st.stage === 5 ? 'txt-vermilion' : ''}">${esc(st.count_display)} ${esc(stageTitleLower(st.short_title))}</strong>
        </div>
        <svg class="funnel-static-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Stage ${esc(st.stage)}: ${esc(st.count_display)} ${esc(stageTitleLower(st.short_title))}">
          <text x="${L.silLeftBound}" y="14" fill="#666158" font-size="12">not to scale</text>
          <text x="${L.silRightBound}" y="14" text-anchor="end" fill="#666158" font-size="12">${esc(scaleLine)}</text>
          ${polys}
          ${lattice}
          ${circles}
        </svg>
        <p class="funnel-static-cap">${esc(st.caption)}</p>
      </article>`;
    })
    .join('\n');
}

export function buildFunnelNoJsTableHtml(derived) {
  const rows = derived.funnel_stages
    .map(
      (st) => `
      <tr>
        <td>Stage ${esc(st.stage)}</td>
        <td>${esc(st.short_title)}</td>
        <td class="num">${esc(st.count_display)}</td>
        <td class="num">${esc(stageChangeLabel(st))}</td>
        <td>${esc(st.caption)}</td>
      </tr>`,
    )
    .join('');
  return `
  <table class="ledger-table funnel-nojs-tbl">
    <thead>
      <tr>
        <th>Stage</th>
        <th>Group</th>
        <th class="num">Count</th>
        <th class="num">Change</th>
        <th>Reason</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

export function buildRepeatWindowSvg(windows) {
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
      <line x1="${padL}" y1="${ty.toFixed(1)}" x2="${w - padR}" y2="${ty.toFixed(1)}" stroke="#CFC7B8" stroke-width="1" />
      <text x="${padL - 10}" y="${(ty + 4).toFixed(1)}" text-anchor="end" class="svg-sans-muted">${t.toFixed(1)}%</text>`;
  });

  const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(' ');

  const points = windows
    .map((win, i) => {
      const x = xs[i];
      const y = ys[i];
      const isPrimary = win.is_primary;
      const dotColor = isPrimary ? '#C6492E' : '#2B4C65';
      const lblColor = isPrimary ? '#A83B24' : '#1A1917';
      return `
      <g class="win-point" style="--pt-idx:${i}">
        <line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" stroke="${dotColor}" stroke-opacity="0.45" stroke-dasharray="3 3" />
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isPrimary ? '6.5' : '4.5'}" fill="${dotColor}" stroke="#1A1917" stroke-width="1.5" />
        <text x="${x.toFixed(1)}" y="${(y - 14).toFixed(1)}" text-anchor="middle" class="svg-sans-val" fill="${lblColor}">${esc(win.rate_display)}</text>
        <text x="${x.toFixed(1)}" y="${(padT + plotH + 22).toFixed(1)}" text-anchor="middle" class="svg-sans-muted">${esc(win.label)}${isPrimary ? ' (main)' : ''}</text>
      </g>`;
    })
    .join('\n');

  return `<svg class="archival-svg repeat-overlay-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Repeat purchase rate curve across 30, 60, 90, and 180 days post-delivery">
    <g class="win-axes">${yTicks.join('\n')}</g>
    <path class="win-fallback-path" d="${d}" fill="none" stroke="#2B4C65" stroke-width="2.5" />
    ${points}
  </svg>`;
}

export function buildRepeatPer1kHtml(claims, derived) {
  return claims.olist.c06_windows
    .map((w) => {
      const p1k = derived.per_1k_rates[w.label];
      return `
      <div class="plain-k-card ${w.is_primary ? 'is-primary' : ''}">
        <span class="plain-k-win">${esc(w.window_days)}-day follow-up${w.is_primary ? ' (primary)' : ''}</span>
        <strong class="plain-k-val ${w.is_primary ? 'txt-vermilion' : ''}">${esc(p1k.phrase)}</strong>
        <span class="plain-k-sub">${esc(w.repeaters_display)} came back out of ${esc(w.n_display)}</span>
      </div>`;
    })
    .join('\n');
}

export function buildRepeatTableRows(olist) {
  return olist.c06_windows
    .map(
      (w) => `
    <tr class="${w.is_primary ? 'row-primary' : ''}">
      <td>${esc(w.title)}</td>
      <td class="num">${esc(w.repeaters_display)}</td>
      <td class="num">${esc(w.n_display)}</td>
      <td class="num ${w.is_primary ? 'txt-vermilion' : ''}">${esc(w.rate_display)}</td>
    </tr>`,
    )
    .join('\n');
}

// Clues in the data: Panel 1 (Delivery Delay vs 1-2 Star Reviews, C11, strictly Master 13-color palette)
export function buildDelayCluesSvg(buckets) {
  const w = 520;
  const h = 236;
  const labelW = 132;
  const trackW = 290;
  const maxPct = 90;
  const xFor = (pct) => labelW + (pct / maxPct) * trackW;

  const ticks = [0, 25, 50, 75].map((t) => {
    const tx = xFor(t);
    return `
      <line x1="${tx.toFixed(1)}" y1="16" x2="${tx.toFixed(1)}" y2="196" stroke="#CFC7B8" stroke-width="1" />
      <text x="${tx.toFixed(1)}" y="214" text-anchor="middle" class="svg-sans-muted">${t}%</text>`;
  });

  const rows = buckets
    .map((b, i) => {
      const y = 26 + i * 34;
      const barW = (b.share_1_2_star_pct / maxPct) * trackW;
      const ci1 = xFor(b.wilson_low_pct);
      const ci2 = xFor(b.wilson_high_pct);
      const isLate = b.bucket.includes('late');
      const isWorst = b.bucket === '8+ days late';
      const fill = isWorst ? '#C6492E' : isLate ? '#A66E22' : '#2B4C65';
      const txtCol = isWorst ? '#A83B24' : '#1A1917';
      return `
      <g>
        <text x="${labelW - 10}" y="${y + 13}" text-anchor="end" class="svg-sans-val" fill="${txtCol}">${esc(b.bucket)}</text>
        <text x="${labelW - 10}" y="${y + 25}" text-anchor="end" class="svg-sans-muted">n=${esc(b.n_display)}</text>
        <rect x="${labelW}" y="${y + 4}" width="${trackW}" height="16" fill="#F2EEE6" stroke="#CFC7B8" stroke-width="1" rx="1" />
        <rect x="${labelW}" y="${y + 4}" width="${barW.toFixed(1)}" height="16" fill="${fill}" rx="1" />
        <line x1="${ci1.toFixed(1)}" y1="${y + 12}" x2="${ci2.toFixed(1)}" y2="${y + 12}" stroke="#1A1917" stroke-width="2" />
        <text x="${(ci2 + 8).toFixed(1)}" y="${y + 16}" class="svg-sans-val" fill="${txtCol}">${esc(b.share_1_2_star_display)}</text>
      </g>`;
    })
    .join('\n');

  return `<svg class="archival-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="1 to 2 star review share across delivery delay buckets with 95% confidence bounds">${ticks.join('\n')}${rows}</svg>`;
}

export function buildReviewRepeatBarsHtml(rev) {
  const groups = [rev.stars_4_5, rev.stars_3, rev.stars_1_2];
  return groups
    .map((g, i) => {
      const widthPct = ((g.rate_pct / 1.5) * 100).toFixed(1);
      const barCol = i === 0 ? 'bar-verdigris' : i === 1 ? 'bar-stone' : 'bar-cobalt';
      return `
      <div class="clue-bar-row">
        <div class="clue-bar-head">
          <span><strong>${esc(g.label)}</strong> (${esc(g.n_display)} buyers)</span>
          <span class="num-tabular">${esc(g.rate_display)} (${esc(g.repeaters_display)} came back)</span>
        </div>
        <div class="clue-track"><div class="clue-fill ${barCol}" style="width: ${widthPct}%"></div></div>
      </div>`;
    })
    .join('\n');
}

export function buildRevenueShareBarsHtml(revShare) {
  return `
  <div class="clue-bar-row">
    <div class="clue-bar-head">
      <span><strong>Share of all buyers</strong> (${esc(revShare.repeat_customers_display)} repeat accounts)</span>
      <span class="num-tabular">${esc(revShare.repeat_customers_pct_display)}</span>
    </div>
    <div class="clue-track"><div class="clue-fill bar-cobalt" style="width: ${(revShare.repeat_customers_pct * 8).toFixed(1)}%"></div></div>
  </div>
  <div class="clue-bar-row">
    <div class="clue-bar-head">
      <span><strong>Share of order value</strong> (${esc(revShare.repeat_order_value_display)} BRL)</span>
      <span class="num-tabular txt-vermilion"><strong>${esc(revShare.repeat_value_share_display)}</strong></span>
    </div>
    <div class="clue-track"><div class="clue-fill bar-vermilion" style="width: ${(revShare.repeat_value_share_pct * 8).toFixed(1)}%"></div></div>
  </div>`;
}

// Keep Hillstrom SVG bar + Wilson CI animation intact; clean label jargon out
export function buildHillstromBarsSvg(hillstrom, abMultiples) {
  const orderedArms = [hillstrom.all_arms[0], hillstrom.all_arms[2], hillstrom.all_arms[1]];
  const w = 660;
  const h = 238;
  const labelW = 158;
  const trackW = 286;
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
      const multNote = isCtrl
        ? `Baseline · 95% confidence range ${arm.wilson_ci_display}`
        : `${arm.abs_diff_display} (${isMens ? abMultiples.mens_vs_control.display : abMultiples.womens_vs_control.display} baseline)`;

      return `
      <g class="ab-arm-group" transform="translate(0, ${y})">
        <text x="${labelW - 12}" y="14" text-anchor="end" class="svg-sans-val" fill="${lblColor}">${esc(arm.plain_label)}</text>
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
        <text class="ab-holm svg-sans-sage-sub" x="${labelW}" y="42">${esc(multNote)}</text>
      </g>`;
    })
    .join('\n');

  return `<svg class="archival-svg ab-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Hillstrom three-arm conversion rates: No email control, Men's email, Women's email with 95% confidence ranges">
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

export function buildHillstromCardsHtml(hillstrom, abMultiples) {
  const ordered = [hillstrom.all_arms[0], hillstrom.all_arms[2], hillstrom.all_arms[1]];
  return ordered
    .map((a) => {
      const isCtrl = a.arm === 'No E-Mail';
      const isMens = a.arm === 'Mens E-Mail';
      const mult = isMens ? abMultiples.mens_vs_control.phrase : abMultiples.womens_vs_control.phrase;
      const swatch = isCtrl ? 'swatch-cobalt' : isMens ? 'swatch-vermilion' : 'swatch-halftone';
      return `
      <div class="arm-result-card ${isCtrl ? 'is-ctrl' : ''}">
        <div class="arm-card-top">
          <span class="arm-card-title"><span class="swatch ${swatch}" aria-hidden="true"></span>${esc(a.plain_label)}</span>
          <strong class="arm-card-rate ${isCtrl ? '' : 'txt-vermilion'}">${esc(a.rate_display)}</strong>
        </div>
        <div class="arm-card-stats">
          <span><strong>${esc(a.events_display)}</strong> conversions out of <strong>${esc(a.n_display)}</strong> recipients</span>
          <span>${isCtrl ? 'Comparison baseline' : `${esc(a.abs_diff_display)} · ${esc(mult)}`}</span>
        </div>
      </div>`;
    })
    .join('\n');
}

export function buildPeekingChartSvg(sim) {
  const w = 610;
  const h = 362;
  const x0 = 158;
  const plotW = 376;
  const maxRate = 25.0;
  const xFor = (pct) => x0 + (pct / maxRate) * plotW;

  const gridTicks = [0, 5, 10, 15, 20, 25].map((pct) => {
    const x = xFor(pct);
    const isAlpha = pct === 5;
    return `
      <line x1="${x.toFixed(1)}" y1="26" x2="${x.toFixed(1)}" y2="334" stroke="${isAlpha ? '#E5FF3B' : '#2E3138'}" stroke-width="${isAlpha ? '1.5' : '1'}" ${isAlpha ? 'stroke-dasharray="4 3"' : ''} />
      <text x="${x.toFixed(1)}" y="352" text-anchor="middle" class="svg-sans-press-muted" fill="${isAlpha ? '#E5FF3B' : '#9A968E'}">${pct}%</text>`;
  });

  const fixedRate = sim.fixed_horizon.fp_rate_pct;
  const fixedW = (fixedRate / maxRate) * plotW;
  const fixedRow = `
    <g class="ladder-step">
      <text x="${x0 - 12}" y="44" text-anchor="end" class="svg-sans-press-muted">Fixed look 10 only</text>
      <rect x="${x0}" y="32" width="${plotW}" height="14" fill="#111214" stroke="#2E3138" stroke-width="1" />
      <rect class="ladder-bar-fill" x="${x0}" y="32" width="${fixedW.toFixed(1)}" height="14" fill="#9A968E" />
      <text x="${(x0 + fixedW + 8).toFixed(1)}" y="43" class="svg-sans-val" fill="#F5F1E8">${esc(sim.fixed_horizon.fp_rate_display)}</text>
    </g>
    <line x1="12" y1="56" x2="${w - 12}" y2="56" stroke="#2E3138" stroke-width="1" />`;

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
      <g class="ladder-step ladder-step-look" data-look="${lk.look}">
        <text x="12" y="${y + 12}" text-anchor="start" class="svg-sans-val" fill="${isLast ? '#E5FF3B' : '#F5F1E8'}">Look ${lk.look}</text>
        <text x="${x0 - 12}" y="${y + 12}" text-anchor="end" class="svg-sans-press-muted">${esc(lk.cumulative_display)}</text>
        <rect x="${x0}" y="${y + 1}" width="${plotW}" height="14" fill="#111214" stroke="#2E3138" stroke-width="1" />
        <rect class="ladder-bar-fill" x="${x0}" y="${y + 1}" width="${barW.toFixed(1)}" height="14" fill="${fill}" />
        ${labelEl}
      </g>`;
    })
    .join('\n');

  const alphaX = xFor(5);
  return `<svg class="archival-svg peeking-chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Ten interim looks cumulative false-positive trajectory climbing from 5.60% at Look 1 to 19.60% at Look 10 against fixed horizon 4.80% and 5% false-alarm threshold">
    ${fixedRow}
    ${gridTicks.join('\n')}
    <text x="${(alphaX + 5).toFixed(1)}" y="18" class="svg-sans-val" fill="#E5FF3B">5% cutoff</text>
    ${lookRows}
    <line x1="${alphaX.toFixed(1)}" y1="22" x2="${alphaX.toFixed(1)}" y2="334" stroke="#E5FF3B" stroke-width="1.5" stroke-dasharray="4 3" />
  </svg>`;
}

export function buildFooterLinksHtml(cfg) {
  const links = [
    { href: cfg.github_url, label: 'GitHub Repository', cursor: 'REPO' },
    { href: cfg.memo_url, label: 'Executive Memo (MEMO.md)', cursor: 'MEMO' },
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
