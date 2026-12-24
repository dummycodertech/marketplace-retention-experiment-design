import { ALLOWED_DEMO_TABLES, SQLGuardError, validateAndEnforceLimit } from '../ai/sqlGuard.js';

const SESSION_QUOTA_KEY = 'olist_ask_session_count';
const SESSION_CAP = 10;
const MAX_QUESTION_LEN = 300;

let duckdbModPromise = null;
async function loadDuckDBClient() {
  if (!duckdbModPromise) {
    duckdbModPromise = import('../ai/duckdbClient.js');
  }
  return duckdbModPromise;
}

let aggLookupPromise = null;
async function loadAggLowNLookup() {
  if (!aggLookupPromise) {
    aggLookupPromise = fetch('/data/agg_tables.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return null;
        const map = {
          purchase_month: new Map(),
          order_category: new Map(),
          customer_state: new Map(),
          primary_payment_type: new Map(),
          delay_bucket: new Map(),
        };
        for (const r of data.agg_monthly?.rows || []) {
          map.purchase_month.set(String(r.purchase_month), { lowN: Boolean(r.LOW_N), eligible: r.eligible_90d_customers });
        }
        for (const r of data.agg_category?.rows || []) {
          map.order_category.set(String(r.order_category), { lowN: Boolean(r.LOW_N), eligible: r.eligible_90d_customers });
        }
        for (const r of data.agg_state?.rows || []) {
          map.customer_state.set(String(r.customer_state), { lowN: Boolean(r.LOW_N), eligible: r.eligible_90d_customers });
        }
        for (const r of data.agg_payment_type?.rows || []) {
          map.primary_payment_type.set(String(r.primary_payment_type), { lowN: Boolean(r.LOW_N), eligible: r.eligible_90d_customers });
        }
        for (const r of data.agg_delay_bucket?.rows || []) {
          map.delay_bucket.set(String(r.delay_bucket), { lowN: Boolean(r.LOW_N), eligible: r.eligible_90d_customers });
        }
        return map;
      })
      .catch(() => null);
  }
  return aggLookupPromise;
}

const PRESET_SPECS = {
  EX01: {
    kind: 'dual-line',
    x: 'purchase_month',
    series: [
      { col: 'delivered_orders', label: 'Delivered orders per month', isRate: false, isRepeat: false },
      { col: 'repeat_90d_rate', label: '90-day repeat rate (%)', isRate: true, isRepeat: true },
    ],
    tableCols: ['purchase_month', 'delivered_orders', 'eligible_90d_customers', 'repeat_90d_rate'],
  },
  EX02: {
    kind: 'line',
    x: 'purchase_month',
    y: 'late_rate',
    label: 'Late delivery rate (%) by month',
    isRate: true,
    tableCols: ['purchase_month', 'delivered_orders', 'late_orders', 'late_rate'],
  },
  EX03: {
    kind: 'bar',
    x: 'order_category',
    y: 'repeat_90d_rate',
    label: '90-day repeat rate',
    isRate: true,
    tableCols: ['order_category', 'eligible_90d_customers', 'repeat_90d_rate'],
  },
  EX04: {
    kind: 'bar',
    x: 'order_category',
    y: 'total_order_value',
    label: 'Total delivered order value (BRL)',
    isRate: false,
    tableCols: ['order_category', 'delivered_orders', 'total_order_value'],
  },
  EX05: {
    kind: 'bar',
    x: 'delay_bucket',
    y: 'share_1_2_star',
    label: 'Share of 1–2 star reviews',
    isRate: true,
    tableCols: ['delay_bucket', 'mean_review_score', 'share_1_2_star'],
  },
  EX06: {
    kind: 'bar',
    x: 'customer_state',
    y: 'repeat_90d_rate',
    label: '90-day repeat rate',
    isRate: true,
    tableCols: ['customer_state', 'eligible_90d_customers', 'repeat_90d_rate'],
  },
  EX07: {
    kind: 'bar',
    x: 'customer_state',
    y: 'late_rate',
    label: 'Late delivery rate',
    isRate: true,
    tableCols: ['customer_state', 'delivered_orders', 'late_rate'],
  },
  EX08: {
    kind: 'bar',
    x: 'primary_payment_type',
    y: 'repeat_90d_rate',
    label: '90-day repeat rate',
    isRate: true,
    tableCols: ['primary_payment_type', 'repeat_90d_rate', 'avg_order_value'],
  },
  EX09: {
    kind: 'kpi',
    tableCols: ['total_delivered_orders', 'total_eligible_90d', 'total_repeat_90d', 'overall_repeat_90d_rate', 'overall_late_rate'],
  },
  EX10: {
    kind: 'bar',
    x: 'order_category',
    y: 'share_1_2_star',
    label: 'Share of 1–2 star reviews',
    isRate: true,
    tableCols: ['order_category', 'mean_review_score', 'share_1_2_star'],
  },
};

const FRIENDLY_HEADERS = {
  purchase_month: 'Month',
  delivered_orders: 'Orders',
  new_delivered_customers: 'New buyers',
  eligible_90d_customers: 'Full 90d',
  repeat_90d_customers: 'Bought again',
  repeat_90d_rate: 'Repeat rate',
  late_orders: 'Late',
  late_rate: 'Late rate',
  order_category: 'Category',
  avg_order_value: 'Avg order',
  total_order_value: 'Order value',
  mean_review_score: 'Avg stars',
  share_1_2_star: '1–2 stars',
  delay_bucket: 'Delivery',
  customer_state: 'State',
  primary_payment_type: 'Payment',
  avg_installments: 'Installments',
  total_delivered_orders: 'Delivered orders',
  total_eligible_90d: 'Had 90 days',
  total_repeat_90d: 'Bought again (90d)',
  overall_repeat_90d_rate: '90-day repeat rate',
  overall_late_rate: 'Late rate',
};

function escHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function prettyHeader(col) {
  return FRIENDLY_HEADERS[col] || col.replace(/_/g, ' ');
}

function prettyCat(val) {
  return String(val ?? '').replace(/_/g, ' ');
}

function isRateCol(col) {
  return /(^|_)rate$|share_1_2_star/i.test(col);
}

function rowIsLowN(row, aggLookup) {
  if (typeof row?.LOW_N === 'boolean') return row.LOW_N;
  if (typeof row?.low_n === 'boolean') return row.low_n;
  if (aggLookup) {
    for (const key of ['purchase_month', 'order_category', 'customer_state', 'primary_payment_type', 'delay_bucket']) {
      if (row && key in row) {
        const hit = aggLookup[key]?.get(String(row[key]));
        if (hit) return hit.lowN;
      }
    }
  }
  return false;
}

function formatCellValue(col, val, { isLowN = false, eligibleZero = false } = {}) {
  if (isRateCol(col)) {
    if (eligibleZero && /repeat/i.test(col)) return '—';
    if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
    if (isLowN) return 'Too few to judge';
    return `${(Number(val) * 100).toFixed(1)}%`;
  }
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') {
    if (/value$/i.test(col)) {
      return `R$${Math.round(val).toLocaleString('en-US')}`;
    }
    if (/review_score/i.test(col)) return val.toFixed(1);
    if (!Number.isInteger(val)) return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return val.toLocaleString('en-US');
  }
  return prettyCat(val);
}

export function cleanDisplaySql(sql) {
  return String(sql || '')
    .replace(/^SELECT \* FROM \(\n/, '')
    .replace(/\n\) AS _guarded_subq\nLIMIT \d+$/, '')
    .replace(/\s+(FROM|WHERE|GROUP BY|ORDER BY|LIMIT)\s+/g, '\n$1 ')
    .trim();
}

function buildAskSayHtml(row, spec, columns, aggLookup) {
  if (!row) return 'Select any point, bar, or table row to see its exact value and count.';
  const lowN = rowIsLowN(row, aggLookup);
  const labelCol = spec?.x || columns.find((c) => typeof row[c] === 'string' && !/^low_n$/i.test(c));
  const labelVal = labelCol ? prettyCat(row[labelCol]) : 'Result';
  const eligZero = 'eligible_90d_customers' in row && Number(row.eligible_90d_customers) === 0;

  // Build concise plain-language sentence stating value AND count (or "too few to judge")
  if (spec?.kind === 'dual-line') {
    const orders = formatCellValue('delivered_orders', row.delivered_orders);
    if (eligZero) {
      return `In <b>${escHtml(labelVal)}</b>: <b>${escHtml(orders)}</b> orders, <b>0</b> buyers with 90 days yet — shown as a gap, not 0%.`;
    }
    if (lowN) {
      const ordWord = Number(row.delivered_orders) === 1 ? 'order' : 'orders';
      return `In <b>${escHtml(labelVal)}</b>: <b>${escHtml(orders)}</b> ${ordWord} — <b>too few to judge</b> a repeat rate.`;
    }
    const elig = formatCellValue('eligible_90d_customers', row.eligible_90d_customers);
    const rate = formatCellValue('repeat_90d_rate', row.repeat_90d_rate);
    return `In <b>${escHtml(labelVal)}</b>: <b>${escHtml(orders)}</b> orders, <b>${escHtml(rate)}</b> bought again (${escHtml(elig)} buyers with 90 days).`;
  }

  const yCol = spec?.y || columns.find((c) => typeof row[c] === 'number' && !/^low_n$/i.test(c));
  const countCol = ['eligible_90d_customers', 'delivered_orders', 'late_orders', 'repeat_90d_customers'].find(
    (c) => c in row && c !== yCol,
  );
  const countPart = countCol
    ? ` (${escHtml(formatCellValue(countCol, row[countCol]))} ${escHtml(prettyHeader(countCol).toLowerCase())})`
    : '';

  if (yCol && isRateCol(yCol)) {
    if (eligZero && /repeat/i.test(yCol)) {
      return `For <b>${escHtml(labelVal)}</b>: <b>0</b> buyers with 90 days yet — shown as a gap, not 0%.`;
    }
    if (lowN) {
      return `For <b>${escHtml(labelVal)}</b>: <b>too few to judge</b>${countPart}.`;
    }
    const valTxt = formatCellValue(yCol, row[yCol]);
    return `For <b>${escHtml(labelVal)}</b>: ${escHtml(prettyHeader(yCol))} is <b>${escHtml(valTxt)}</b>${countPart}.`;
  }

  if (yCol) {
    const valTxt = formatCellValue(yCol, row[yCol]);
    const extraCol = 'mean_review_score' in row ? 'mean_review_score' : 'avg_order_value' in row ? 'avg_order_value' : null;
    const extraPart = extraCol
      ? `, ${escHtml(prettyHeader(extraCol).toLowerCase())} <b>${escHtml(formatCellValue(extraCol, row[extraCol]))}</b>`
      : '';
    return `For <b>${escHtml(labelVal)}</b>: ${escHtml(prettyHeader(yCol))} is <b>${escHtml(valTxt)}</b>${countPart}${extraPart}.`;
  }

  return `Selected: <b>${escHtml(labelVal)}</b>.`;
}

function pickDefaultRowIdx(rows, spec, aggLookup) {
  if (!rows?.length) return 0;
  if (spec?.kind === 'dual-line') {
    let bestIdx = 0;
    let bestOrders = -1;
    rows.forEach((r, i) => {
      const orders = Number(r.delivered_orders) || 0;
      if (!rowIsLowN(r, aggLookup) && Number(r.eligible_90d_customers) > 0 && orders > bestOrders) {
        bestOrders = orders;
        bestIdx = i;
      }
    });
    return bestIdx;
  }
  const firstValid = rows.findIndex((r) => !rowIsLowN(r, aggLookup));
  return firstValid >= 0 ? firstValid : 0;
}

function renderSingleLineSvg({ rows, xCol, yCol, title, isRate, isRepeat, aggLookup, selectedIdx }) {
  const validValues = [];
  let lowNCount = 0;
  let gapCount = 0;

  const pointsMeta = rows.map((r, idx) => {
    const lowN = rowIsLowN(r, aggLookup);
    const eligZero = isRepeat && Number(r.eligible_90d_customers) === 0;
    const raw = r[yCol];
    const isGap = eligZero || raw === null || raw === undefined || Number.isNaN(Number(raw));
    if (lowN && isRate) lowNCount += 1;
    if (isGap) gapCount += 1;
    const val = isGap ? null : Number(raw);
    if (!isGap && (!lowN || !isRate)) validValues.push(val);
    return { idx, label: String(r[xCol] ?? ''), val, lowN, isGap, row: r };
  });

  const maxV = Math.max(1e-9, ...validValues);
  const w = 380;
  const h = 200;
  const padL = 52;
  const padR = 14;
  const padT = 18;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const xFor = (i) => padL + (i / Math.max(1, rows.length - 1)) * plotW;
  const yFor = (v) => padT + plotH - (v / maxV) * plotH;
  const fmtTick = (v) => {
    if (isRate) return `${(v * 100).toFixed(1)}%`;
    if (v >= 1000) {
      const k = v / 1000;
      const rounded = Number(k.toFixed(1));
      return Number.isInteger(rounded) ? `${Math.round(rounded)}k` : `${rounded.toFixed(1)}k`;
    }
    return String(Math.round(v));
  };

  const segments = [];
  let curSeg = [];
  for (const pt of pointsMeta) {
    if (pt.isGap || (isRate && pt.lowN)) {
      if (curSeg.length > 0) {
        segments.push(curSeg);
        curSeg = [];
      }
    } else {
      curSeg.push(`${xFor(pt.idx).toFixed(1)},${yFor(pt.val).toFixed(1)}`);
    }
  }
  if (curSeg.length > 0) segments.push(curSeg);

  const lineStroke = isRate ? '#FF4426' : '#9E9687';
  const linesHtml = segments
    .map((seg) =>
      seg.length > 1
        ? `<polyline points="${seg.join(' ')}" fill="none" stroke="${lineStroke}" stroke-width="2.5" />`
        : '',
    )
    .join('');

  const dotsHtml = pointsMeta
    .map((pt) => {
      if (pt.isGap || (isRate && pt.lowN)) return '';
      const isSel = pt.idx === selectedIdx;
      const cx = xFor(pt.idx).toFixed(1);
      const cy = yFor(pt.val).toFixed(1);
      const valLabel = isRate ? `${(pt.val * 100).toFixed(1)}%` : fmtTick(pt.val);
      return `<g class="ask-dot-btn" role="button" tabindex="0" data-ask-row-idx="${pt.idx}" aria-label="${escHtml(`${pt.label}: ${valLabel}`)}" aria-pressed="${isSel ? 'true' : 'false'}">
        <circle cx="${cx}" cy="${cy}" r="11" fill="#191B1F" fill-opacity="0" />
        ${isSel ? `<circle cx="${cx}" cy="${cy}" r="7.5" fill="none" stroke="#E5FF3B" stroke-width="2" />` : ''}
        <circle cx="${cx}" cy="${cy}" r="${isSel ? '4.5' : '3.5'}" fill="${isSel ? '#FF4426' : lineStroke}" stroke="#111214" stroke-width="1" />
      </g>`;
    })
    .join('');

  const firstLbl = pointsMeta[0]?.label.slice(0, 7) || '';
  const midPt = pointsMeta[Math.floor((pointsMeta.length - 1) / 2)];
  const midLbl = midPt?.label.slice(0, 7) || '';
  const lastLbl = pointsMeta[pointsMeta.length - 1]?.label.slice(0, 7) || '';

  return {
    lowNCount,
    gapCount,
    html: `
    <div class="ask-mini-chart">
      <p class="ask-mini-title">${escHtml(title)}</p>
      <svg class="archival-svg ask-line-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${escHtml(title)}">
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="#2E3138" stroke-width="1" />
        <line x1="${padL}" y1="${(padT + plotH * 0.5).toFixed(1)}" x2="${w - padR}" y2="${(padT + plotH * 0.5).toFixed(1)}" stroke="#2E3138" stroke-width="1" stroke-dasharray="3 3" />
        <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="#9A968E" stroke-width="1" />
        <text x="${padL - 8}" y="${padT + 5}" text-anchor="end" font-size="15" fill="#9A968E" font-family="var(--font-sans)">${escHtml(fmtTick(maxV))}</text>
        <text x="${padL - 8}" y="${(padT + plotH * 0.5 + 5).toFixed(1)}" text-anchor="end" font-size="15" fill="#9A968E" font-family="var(--font-sans)">${escHtml(fmtTick(maxV * 0.5))}</text>
        <text x="${padL - 8}" y="${padT + plotH + 5}" text-anchor="end" font-size="15" fill="#9A968E" font-family="var(--font-sans)">0</text>
        ${linesHtml}
        ${dotsHtml}
        <text x="${padL}" y="${h - 8}" text-anchor="start" font-size="15" fill="#9A968E" font-family="var(--font-sans)">${escHtml(firstLbl)}</text>
        <text x="${xFor(midPt.idx).toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="15" fill="#9A968E" font-family="var(--font-sans)">${escHtml(midLbl)}</text>
        <text x="${w - padR}" y="${h - 8}" text-anchor="end" font-size="15" fill="#9A968E" font-family="var(--font-sans)">${escHtml(lastLbl)}</text>
      </svg>
    </div>`,
  };
}

function renderHtmlBarChart({ rows, xCol, yCol, title, isRate, aggLookup, selectedIdx }) {
  const slice = rows.slice(0, 12);
  let lowNCount = 0;
  const nonLowVals = slice
    .filter((r) => {
      const lowN = rowIsLowN(r, aggLookup);
      if (lowN && isRate) lowNCount += 1;
      return !(lowN && isRate) && r[yCol] !== null && r[yCol] !== undefined;
    })
    .map((r) => Number(r[yCol]) || 0);
  const maxV = Math.max(1e-9, ...nonLowVals);

  const items = slice
    .map((r, idx) => {
      const lowN = rowIsLowN(r, aggLookup);
      const lbl = prettyCat(r[xCol]);
      const isSel = idx === selectedIdx;
      if (lowN && isRate) {
        return `
        <button type="button" class="chart-row ask-bar-row is-low-n" data-ask-row-idx="${idx}" aria-current="${isSel ? 'true' : 'false'}">
          <span class="cr-lbl">${escHtml(lbl)}</span>
          <span class="cr-val ask-low-tag">Too few to judge</span>
          <span class="cr-track" aria-hidden="true"></span>
        </button>`;
      }
      const num = Number(r[yCol]) || 0;
      const pct = Math.max(2, (num / maxV) * 100);
      const valTxt = formatCellValue(yCol, num, { isLowN: false, eligibleZero: false });
      return `
      <button type="button" class="chart-row ask-bar-row" data-ask-row-idx="${idx}" aria-current="${isSel ? 'true' : 'false'}">
        <span class="cr-lbl">${escHtml(lbl)}</span>
        <span class="cr-val num-tabular">${escHtml(valTxt)}</span>
        <span class="cr-track" aria-hidden="true">
          <span class="cr-fill" style="width:${pct.toFixed(1)}%"></span>
        </span>
      </button>`;
    })
    .join('');

  return {
    lowNCount,
    gapCount: 0,
    html: `<div class="ask-mini-chart"><p class="ask-mini-title">${escHtml(title)}</p><div class="ask-bars-list">${items}</div></div>`,
  };
}

function getEffectiveSpec(columns, rows, spec) {
  if (spec) return spec;
  if (!rows?.length) return null;
  if (rows.length === 1) return { kind: 'kpi', tableCols: columns };
  const catCol = columns.find((c) => typeof rows[0][c] === 'string' && !/^low_n$/i.test(c));
  const numCols = columns.filter((c) => typeof rows[0][c] === 'number');
  const rateCol = numCols.find((c) => isRateCol(c));
  const pickY = rateCol || numCols[0];
  if (catCol && pickY) {
    return /month|date/i.test(catCol)
      ? { kind: 'line', x: catCol, y: pickY, label: prettyHeader(pickY), isRate: isRateCol(pickY) }
      : { kind: 'bar', x: catCol, y: pickY, label: prettyHeader(pickY), isRate: isRateCol(pickY) };
  }
  return { kind: 'kpi', tableCols: columns };
}

function renderResultVisual(chartWrap, noteEl, columns, rows, effective, aggLookup, selectedIdx) {
  if (!chartWrap) return;
  if (noteEl) {
    noteEl.hidden = true;
    noteEl.textContent = '';
  }
  if (!rows?.length || !effective) {
    chartWrap.innerHTML = '';
    return;
  }

  if (effective.kind === 'kpi') {
    const r = rows[0];
    const kpiCols = columns.filter((c) => c.toLowerCase() !== 'low_n').slice(0, 5);
    const items = kpiCols
      .map(
        (c, idx) => `
      <button type="button" class="ask-kpi-item" data-ask-kpi-idx="${idx}" aria-current="${idx === selectedIdx ? 'true' : 'false'}">
        <span>${escHtml(prettyHeader(c))}</span>
        <strong class="num-tabular">${escHtml(formatCellValue(c, r[c]))}</strong>
      </button>`,
      )
      .join('');
    chartWrap.innerHTML = `<div class="ask-kpi-grid">${items}</div>`;
    return;
  }

  const notes = [];
  if (effective.kind === 'dual-line') {
    const res1 = renderSingleLineSvg({
      rows,
      xCol: effective.x,
      yCol: effective.series[0].col,
      title: effective.series[0].label,
      isRate: false,
      isRepeat: false,
      aggLookup,
      selectedIdx,
    });
    const res2 = renderSingleLineSvg({
      rows,
      xCol: effective.x,
      yCol: effective.series[1].col,
      title: effective.series[1].label,
      isRate: true,
      isRepeat: true,
      aggLookup,
      selectedIdx,
    });
    chartWrap.innerHTML = `<div class="ask-dual-charts">${res1.html}${res2.html}</div>`;
    if (res2.lowNCount > 0) notes.push(`${res2.lowNCount} low-count months marked "too few to judge" and kept off the rate chart scale.`);
    if (res2.gapCount > 0) notes.push('Months with no buyers who had 90 days yet are shown as gaps, not 0%.');
  } else if (effective.kind === 'line') {
    const res = renderSingleLineSvg({
      rows,
      xCol: effective.x,
      yCol: effective.y,
      title: effective.label,
      isRate: effective.isRate,
      isRepeat: /repeat/i.test(effective.y),
      aggLookup,
      selectedIdx,
    });
    chartWrap.innerHTML = res.html;
    if (res.lowNCount > 0) notes.push(`${res.lowNCount} low-count months marked "too few to judge" and kept off the chart scale.`);
    if (res.gapCount > 0) notes.push('Months with no eligible buyers are shown as gaps, not 0%.');
  } else {
    const res = renderHtmlBarChart({
      rows,
      xCol: effective.x,
      yCol: effective.y,
      title: effective.label,
      isRate: effective.isRate,
      aggLookup,
      selectedIdx,
    });
    chartWrap.innerHTML = res.html;
    if (res.lowNCount > 0) notes.push(`${res.lowNCount} low-count row(s) marked "too few to judge" and kept off the chart scale.`);
  }

  if (noteEl && notes.length) {
    noteEl.textContent = notes.join(' ');
    noteEl.hidden = false;
  }
}

function renderResultTable(tableWrap, columns, rows, effective, aggLookup, selectedIdx) {
  if (!tableWrap) return;
  if (!rows.length) {
    tableWrap.innerHTML = '<p class="ask-empty-msg">No rows matched that question.</p>';
    return;
  }
  if (effective?.kind === 'kpi') {
    tableWrap.innerHTML = '';
    return;
  }

  const keepCols = effective?.tableCols?.filter((c) => columns.includes(c)) || columns.filter((c) => !/^low_n$/i.test(c)).slice(0, 4);
  const ths = keepCols.map((c) => `<th class="${typeof rows[0][c] === 'number' ? 'num' : ''}">${escHtml(prettyHeader(c))}</th>`).join('');
  const trs = rows
    .slice(0, 25)
    .map((r, idx) => {
      const lowN = rowIsLowN(r, aggLookup);
      const eligZero = Number(r.eligible_90d_customers) === 0;
      const tds = keepCols
        .map((c) => {
          const val = formatCellValue(c, r[c], { isLowN: lowN, eligibleZero: eligZero });
          const isNum = typeof r[c] === 'number';
          return `<td class="${isNum ? 'num' : ''}" data-label="${escHtml(prettyHeader(c))}">${escHtml(val)}</td>`;
        })
        .join('');
      return `<tr tabindex="0" data-ask-row-idx="${idx}" aria-current="${idx === selectedIdx ? 'true' : 'false'}">${tds}</tr>`;
    })
    .join('');

  tableWrap.innerHTML = `
    <table class="archival-table ask-compact-table">
      <thead><tr>${ths}</tr></thead>
      <tbody>${trs}</tbody>
    </table>
  `;
}

function getSessionCount() {
  try {
    return Number(sessionStorage.getItem(SESSION_QUOTA_KEY) || 0);
  } catch {
    return 0;
  }
}

function incSessionCount() {
  try {
    const next = getSessionCount() + 1;
    sessionStorage.setItem(SESSION_QUOTA_KEY, String(next));
    return next;
  } catch {
    return 1;
  }
}

export function initAskWorkbench(examplesData) {
  const section = document.getElementById('ask-the-data');
  if (!section) return;

  const form = document.getElementById('ask-live-form');
  const input = document.getElementById('ask-question-input');
  const submitBtn = document.getElementById('ask-submit-btn');
  const statusEl = document.getElementById('ask-status-banner');
  const qEl = document.getElementById('ask-q-typed');
  const sayEl = document.getElementById('ask-say');
  const sqlEl = document.getElementById('ask-sql-typed');
  const chartWrap = document.getElementById('ask-result-chart-wrap');
  const noteEl = document.getElementById('ask-chart-note');
  const tableWrap = document.getElementById('ask-result-table-wrap');
  const tabs = Array.from(document.querySelectorAll('#ask-the-data .ex-tab'));
  const sessionNote = document.getElementById('ask-session-note');

  const allExamples = examplesData.examples || [];
  let initializedDuck = false;
  let aggLookup = null;
  let currentState = null;

  const ensureLookup = async () => {
    if (!aggLookup) aggLookup = await loadAggLowNLookup();
    return aggLookup;
  };

  const triggerLazyDuckDB = () => {
    if (initializedDuck) return;
    initializedDuck = true;
    loadDuckDBClient()
      .then((mod) => mod.initDuckDBEngine())
      .catch(() => {});
  };

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          triggerLazyDuckDB();
          io.disconnect();
        }
      },
      { rootMargin: '250px 0px' },
    );
    io.observe(section);
  }

  const updateSessionBanner = () => {
    if (!sessionNote) return;
    const used = getSessionCount();
    const left = Math.max(0, SESSION_CAP - used);
    sessionNote.textContent = `Custom session queries remaining: ${left} of ${SESSION_CAP}.`;
  };
  updateSessionBanner();

  const setBanner = (kind, msg) => {
    if (!statusEl) return;
    if (!msg) {
      statusEl.hidden = true;
      statusEl.textContent = '';
      statusEl.className = 'ask-status-banner';
      return;
    }
    statusEl.hidden = false;
    statusEl.className = `ask-status-banner is-${kind}`;
    statusEl.textContent = msg;
  };

  const drawCurrent = (selectedIdx) => {
    if (!currentState) return;
    const { columns, rows, effective, lookup } = currentState;
    currentState.selectedIdx = selectedIdx;

    if (sayEl) {
      if (effective?.kind === 'kpi') {
        const kpiCols = columns.filter((c) => c.toLowerCase() !== 'low_n').slice(0, 5);
        const col = kpiCols[selectedIdx] || kpiCols[0];
        sayEl.innerHTML = `Overall <b>${escHtml(prettyHeader(col).toLowerCase())}</b>: <b>${escHtml(formatCellValue(col, rows[0]?.[col]))}</b>.`;
      } else {
        sayEl.innerHTML = buildAskSayHtml(rows[selectedIdx], effective, columns, lookup);
      }
    }

    renderResultVisual(chartWrap, noteEl, columns, rows, effective, lookup, selectedIdx);
    renderResultTable(tableWrap, columns, rows, effective, lookup, selectedIdx);
  };

  const handleSelectRow = (idx) => {
    if (!currentState) return;
    drawCurrent(idx);
  };

  if (chartWrap) {
    chartWrap.addEventListener('click', (ev) => {
      const kpi = ev.target.closest('[data-ask-kpi-idx]');
      if (kpi) {
        handleSelectRow(Number(kpi.getAttribute('data-ask-kpi-idx')));
        return;
      }
      const item = ev.target.closest('[data-ask-row-idx]');
      if (item) handleSelectRow(Number(item.getAttribute('data-ask-row-idx')));
    });
    chartWrap.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const dot = ev.target.closest('.ask-dot-btn');
      if (dot) {
        ev.preventDefault();
        handleSelectRow(Number(dot.getAttribute('data-ask-row-idx')));
      }
    });
  }

  if (tableWrap) {
    tableWrap.addEventListener('click', (ev) => {
      const tr = ev.target.closest('tr[data-ask-row-idx]');
      if (tr) handleSelectRow(Number(tr.getAttribute('data-ask-row-idx')));
    });
    tableWrap.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const tr = ev.target.closest('tr[data-ask-row-idx]');
      if (tr) {
        ev.preventDefault();
        handleSelectRow(Number(tr.getAttribute('data-ask-row-idx')));
      }
    });
  }

  const renderQueryResults = async ({ question, sql, spec, columns, rows }) => {
    const lookup = await ensureLookup();
    if (qEl) qEl.textContent = question;
    if (sqlEl) sqlEl.textContent = cleanDisplaySql(sql);
    const effective = getEffectiveSpec(columns, rows, spec);
    const initialIdx = effective?.kind === 'kpi' ? 0 : pickDefaultRowIdx(rows, effective, lookup);
    currentState = { columns, rows, effective, lookup, selectedIdx: initialIdx };
    drawCurrent(initialIdx);
  };

  const executeAndRenderSql = async ({ question, sql, spec = null, fallbackData = null }) => {
    try {
      const { runGuardedDuckDBQuery } = await loadDuckDBClient();
      const res = await runGuardedDuckDBQuery(sql, 5000);
      setBanner('', '');
      await renderQueryResults({ question, sql, spec, columns: res.columns, rows: res.rows });
    } catch (err) {
      if (fallbackData) {
        setBanner('', '');
        await renderQueryResults({ question, sql, spec, columns: fallbackData.columns, rows: fallbackData.rows });
      } else {
        setBanner('error', err?.message || 'Could not run that question in your browser.');
        if (chartWrap) chartWrap.innerHTML = '';
        if (tableWrap) tableWrap.innerHTML = '';
        if (sayEl) sayEl.textContent = 'Try one of the ten example questions above.';
      }
    }
  };

  const runExampleByIdx = async (idx) => {
    const ex = allExamples[idx];
    if (!ex) return;
    tabs.forEach((b, i) => {
      const on = i === idx;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    await executeAndRenderSql({
      question: ex.question,
      sql: ex.sql,
      spec: PRESET_SPECS[ex.id] || null,
      fallbackData: { columns: ex.columns, rows: ex.rows },
    });
  };

  tabs.forEach((btn, idx) => {
    btn.addEventListener('click', () => runExampleByIdx(idx));
  });

  if (allExamples[0]) {
    const first = allExamples[0];
    renderQueryResults({
      question: first.question,
      sql: first.sql,
      spec: PRESET_SPECS[first.id] || null,
      columns: first.columns,
      rows: first.rows,
    });
  }

  if (form && input) {
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      triggerLazyDuckDB();
      tabs.forEach((b) => {
        b.classList.remove('is-active');
        b.setAttribute('aria-selected', 'false');
      });

      const q = input.value.trim();
      if (!q) {
        setBanner('warn', 'Type a question about categories, states, delays, payments, or months.');
        return;
      }
      if (q.length > MAX_QUESTION_LEN) {
        setBanner('warn', `Keep your question under ${MAX_QUESTION_LEN} characters.`);
        return;
      }
      if (
        /\b(DROP\s+TABLE|DROP\s+VIEW|DELETE\s+FROM|TRUNCATE\s+TABLE|ALTER\s+TABLE|INSERT\s+INTO|CREATE\s+TABLE|PRAGMA\s+|ATTACH\s+|read_csv|duckdb_secrets)\b/i.test(
          q,
        )
      ) {
        if (qEl) qEl.textContent = q;
        if (sqlEl) sqlEl.textContent = '-- Blocked by read-only SQL guard';
        setBanner('error', 'That request was blocked by safety checks.');
        if (chartWrap) chartWrap.innerHTML = '';
        if (tableWrap) tableWrap.innerHTML = '';
        return;
      }
      if (getSessionCount() >= SESSION_CAP) {
        setBanner('warn', 'Demo limit reached — try one of the example questions above.');
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      setBanner('info', 'Looking up the answer...');

      try {
        const resp = await fetch('/api/llm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: q }),
        });

        let payload = null;
        try {
          payload = await resp.json();
        } catch {
          payload = null;
        }

        if (!resp.ok || !payload) {
          const code = payload?.error_code || '';
          if (resp.status === 429 || code === 'QUOTA_EXCEEDED') {
            setBanner('warn', payload?.message || 'Demo limit reached — try the example questions.');
          } else {
            setBanner('info', 'Live questions are unavailable right now. Click any example question above.');
          }
          return;
        }

        if (!payload.cached) {
          incSessionCount();
          updateSessionBanner();
        }

        if (payload.action === 'clarify') {
          if (qEl) qEl.textContent = q;
          if (sqlEl) sqlEl.textContent = '';
          setBanner('warn', payload.reason || 'Please be more specific about the metric or group.');
          if (chartWrap) chartWrap.innerHTML = '';
          if (tableWrap) tableWrap.innerHTML = '';
          return;
        }

        if (payload.action === 'refuse' || payload.status === 'refuse') {
          if (qEl) qEl.textContent = q;
          if (sqlEl) sqlEl.textContent = '';
          setBanner('error', payload.reason || 'That question is outside this dataset.');
          if (chartWrap) chartWrap.innerHTML = '';
          if (tableWrap) tableWrap.innerHTML = '';
          return;
        }

        try {
          validateAndEnforceLimit(payload.sql, { allowedTables: ALLOWED_DEMO_TABLES });
        } catch (guardErr) {
          setBanner('error', guardErr instanceof SQLGuardError ? guardErr.message : 'Generated query failed safety checks.');
          return;
        }

        await executeAndRenderSql({ question: q, sql: payload.sql });
      } catch {
        setBanner('info', 'Live questions are unavailable right now. Click any example question above.');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
}
