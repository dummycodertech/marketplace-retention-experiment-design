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

export function cleanDisplaySql(sql) {
  return String(sql || '')
    .replace(/^SELECT \* FROM \(\n/, '')
    .replace(/\n\) AS _guarded_subq\nLIMIT \d+$/, '')
    .replace(/\s+(FROM|WHERE|GROUP BY|ORDER BY|LIMIT)\s+/g, '\n$1 ')
    .trim();
}

function inferChartConfig(columns, rows, presetChart = null) {
  if (!columns?.length || !rows?.length || rows.length < 2) return null;
  if (presetChart && columns.includes(presetChart.x) && columns.includes(presetChart.y)) {
    return presetChart;
  }
  const numCols = columns.filter((c) => typeof rows[0][c] === 'number');
  const catCols = columns.filter((c) => typeof rows[0][c] === 'string' && !/^low_n$/i.test(c));
  if (!numCols.length || !catCols.length) return null;
  const xCol = catCols[0];
  const yCol = numCols.find((c) => /rate|share|value|orders|score/i.test(c)) || numCols[0];
  const isTime = /month|date/i.test(xCol);
  return { type: isTime ? 'line' : 'bar', x: xCol, y: yCol };
}

function formatCellValue(col, val) {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') {
    if (/(^|_)rate$|share_1_2_star/i.test(col) && Math.abs(val) <= 1.0) {
      return `${(val * 100).toFixed(2)}%`;
    }
    if (/value$/i.test(col)) {
      return `R$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (!Number.isInteger(val)) {
      return val.toLocaleString('en-US', { maximumFractionDigits: 4 });
    }
    return val.toLocaleString('en-US');
  }
  return String(val);
}

function renderResultChart(svgEl, columns, rows, presetChart) {
  if (!svgEl) return;
  const spec = inferChartConfig(columns, rows, presetChart);
  if (!spec) {
    svgEl.hidden = true;
    svgEl.innerHTML = '';
    return;
  }

  const slice = rows.slice(0, 15);
  const w = 560;
  const vals = slice.map((r) => Number(r[spec.y]) || 0);
  const maxV = Math.max(1e-9, ...vals);
  const isRate = /(^|_)rate$|share_1_2_star/i.test(spec.y) && maxV <= 1.0;
  const fmtAxis = (v) => (isRate ? `${(v * 100).toFixed(1)}%` : v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v.toFixed(1));

  if (spec.type === 'line') {
    const h = 210;
    const padL = 56;
    const padR = 20;
    const padT = 22;
    const padB = 38;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const pts = slice
      .map((r, i) => {
        const x = padL + (i / Math.max(1, slice.length - 1)) * plotW;
        const y = padT + plotH - ((Number(r[spec.y]) || 0) / maxV) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    const circles = slice
      .map((r, i) => {
        const x = padL + (i / Math.max(1, slice.length - 1)) * plotW;
        const y = padT + plotH - ((Number(r[spec.y]) || 0) / maxV) * plotH;
        const lbl = i === 0 || i === slice.length - 1 || i === Math.floor(slice.length / 2) ? String(r[spec.x]).slice(0, 10) : '';
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="#C6492E" stroke="#F7F4EE" stroke-width="1" />
          ${lbl ? `<text x="${x.toFixed(1)}" y="${h - 10}" text-anchor="middle" class="svg-sans-muted">${lbl}</text>` : ''}`;
      })
      .join('');
    svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svgEl.innerHTML = `
      <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="#CFC7B8" stroke-width="1" />
      <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="#1A1917" stroke-width="1" />
      <text x="${padL - 8}" y="${padT + 4}" text-anchor="end" class="svg-sans-muted">${fmtAxis(maxV)}</text>
      <text x="${padL - 8}" y="${padT + plotH + 4}" text-anchor="end" class="svg-sans-muted">0</text>
      <polyline points="${pts}" fill="none" stroke="#2B4C65" stroke-width="2" />
      ${circles}
    `;
    svgEl.hidden = false;
    return;
  }

  const rowH = 26;
  const top = 16;
  const h = top + slice.length * rowH + 22;
  const labelW = 164;
  const trackW = 296;
  const bars = slice
    .map((r, i) => {
      const y = top + i * rowH;
      const v = Number(r[spec.y]) || 0;
      const bw = Math.max(2, (v / maxV) * trackW);
      const lowN = r.LOW_N === true || r.low_n === true;
      const fill = lowN ? '#9E9687' : i === 0 ? '#C6492E' : '#2B4C65';
      const labelTxt = String(r[spec.x] ?? '').slice(0, 22);
      const valTxt = formatCellValue(spec.y, v);
      return `
        <text x="${labelW - 8}" y="${y + 13}" text-anchor="end" class="svg-sans-muted">${labelTxt.replace(/</g, '&lt;')}</text>
        <rect x="${labelW}" y="${y + 2}" width="${trackW}" height="14" fill="#F2EEE6" stroke="#CFC7B8" stroke-width="1" rx="1" />
        <rect x="${labelW}" y="${y + 2}" width="${bw.toFixed(1)}" height="14" fill="${fill}" rx="1" />
        <text x="${labelW + trackW + 8}" y="${y + 13}" class="svg-sans-val" fill="#1A1917">${valTxt}</text>`;
    })
    .join('');

  svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svgEl.innerHTML = bars;
  svgEl.hidden = false;
}

function escHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderResultTable(tableWrap, columns, rows) {
  if (!tableWrap) return;
  if (!rows.length) {
    tableWrap.innerHTML = '<p class="ask-empty-msg">Query executed cleanly inside browser DuckDB — 0 rows matched this filter.</p>';
    return;
  }
  const hasLowN = rows.some((r) => r.LOW_N === true || r.low_n === true);
  const ths = columns.map((c) => `<th>${escHtml(c.replace(/_/g, ' '))}</th>`).join('');
  const trs = rows
    .slice(0, 100)
    .map((r) => {
      const tds = columns
        .map((c) => {
          const val = formatCellValue(c, r[c]);
          const cls = typeof r[c] === 'number' ? 'num' : '';
          return `<td class="${cls}">${escHtml(val)}</td>`;
        })
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('');

  tableWrap.innerHTML = `
    ${hasLowN ? '<p class="ask-low-n-warn">Notice: at least one row carries <strong>LOW_N = Yes</strong> (fewer than 100 observations).</p>' : ''}
    <div class="table-scroll">
      <table class="archival-table ask-result-table">
        <thead><tr>${ths}</tr></thead>
        <tbody>${trs}</tbody>
      </table>
    </div>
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
  const charCountEl = document.getElementById('ask-char-count');
  const submitBtn = document.getElementById('ask-submit-btn');
  const badgeEl = document.getElementById('ask-mode-badge');
  const statusEl = document.getElementById('ask-status-banner');
  const qEl = document.getElementById('ask-q-typed');
  const sqlEl = document.getElementById('ask-sql-typed');
  const chartSvg = document.getElementById('ask-result-svg');
  const tableWrap = document.getElementById('ask-result-table-wrap');
  const tabs = Array.from(document.querySelectorAll('#ask-the-data .ex-tab'));
  const sessionNote = document.getElementById('ask-session-note');

  const allExamples = examplesData.examples || [];
  let initializedDuck = false;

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
    sessionNote.textContent = `Custom session queries remaining: ${left} of ${SESSION_CAP} (pre-computed examples are unlimited and run offline in browser).`;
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

  const executeAndRenderSql = async ({ question, sql, modeBadge, reason, presetChart = null, fallbackData = null }) => {
    if (qEl) qEl.textContent = question;
    if (sqlEl) sqlEl.textContent = cleanDisplaySql(sql);
    if (badgeEl) badgeEl.textContent = modeBadge;

    try {
      const t0 = performance.now();
      const { runGuardedDuckDBQuery } = await loadDuckDBClient();
      const res = await runGuardedDuckDBQuery(sql, 5000);
      const elapsed = Math.round(performance.now() - t0);
      setBanner('ok', `${reason ? `${reason} ` : ''}Executed locally inside browser DuckDB-WASM (${elapsed} ms · ${res.row_count} rows).`);
      renderResultChart(chartSvg, res.columns, res.rows, presetChart);
      renderResultTable(tableWrap, res.columns, res.rows);
    } catch (err) {
      if (fallbackData) {
        setBanner('info', `${reason || ''} Loaded cached verified table (${fallbackData.rows.length} rows).`.trim());
        renderResultChart(chartSvg, fallbackData.columns, fallbackData.rows, presetChart);
        renderResultTable(tableWrap, fallbackData.columns, fallbackData.rows);
      } else {
        setBanner('error', err?.message || 'Could not run SQL inside browser DuckDB.');
        if (chartSvg) chartSvg.hidden = true;
        if (tableWrap) tableWrap.innerHTML = '';
      }
    }
  };

  // Pre-computed example pills: ZERO calls to /api/llm, executed cleanly in DuckDB-WASM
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
      modeBadge: 'Pre-computed example · Running locally in DuckDB (0 API calls)',
      reason: ex.reason,
      presetChart: ex.chart,
      fallbackData: { columns: ex.columns, rows: ex.rows },
    });
  };

  tabs.forEach((btn, idx) => {
    btn.addEventListener('click', () => runExampleByIdx(idx));
  });

  // Render initial example table + chart cleanly on first entry
  if (allExamples[0]) {
    const first = allExamples[0];
    renderResultChart(chartSvg, first.columns, first.rows, first.chart);
    renderResultTable(tableWrap, first.columns, first.rows);
  }

  if (input && charCountEl) {
    input.addEventListener('input', () => {
      charCountEl.textContent = `${input.value.length} / ${MAX_QUESTION_LEN}`;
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
        setBanner('warn', 'Please enter a question about Olist categories, states, delays, payments, or monthly trends.');
        return;
      }
      if (q.length > MAX_QUESTION_LEN) {
        setBanner('warn', `Please shorten your question below ${MAX_QUESTION_LEN} characters.`);
        return;
      }

      // Fast fail-closed client guard for obvious malicious DDL/DML injection attempts (never hits API or DB)
      if (
        /\b(DROP\s+TABLE|DROP\s+VIEW|DELETE\s+FROM|TRUNCATE\s+TABLE|ALTER\s+TABLE|INSERT\s+INTO|CREATE\s+TABLE|PRAGMA\s+|ATTACH\s+|read_csv|duckdb_secrets)\b/i.test(
          q,
        )
      ) {
        if (qEl) qEl.textContent = q;
        if (sqlEl) sqlEl.textContent = '-- Blocked by read-only SQL guard';
        if (badgeEl) badgeEl.textContent = 'Blocked · Safety guard';
        setBanner('error', 'Request blocked: destructive, file-reading, or system commands are disallowed.');
        if (chartSvg) chartSvg.hidden = true;
        if (tableWrap) tableWrap.innerHTML = '';
        return;
      }

      if (getSessionCount() >= SESSION_CAP) {
        setBanner('warn', 'Demo quota reached, try the example questions.');
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      if (badgeEl) badgeEl.textContent = 'Querying server model...';
      setBanner('info', 'Translating your question into guarded DuckDB SQL...');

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
            setBanner('warn', payload?.message || 'Demo quota reached, try the example questions.');
          } else if (resp.status === 503 || resp.status === 404 || code === 'LIVE_UNAVAILABLE') {
            setBanner(
              'info',
              payload?.message ||
                'Live AI endpoint is disabled in this environment. Click any pre-computed example tab above to run queries directly inside browser DuckDB.',
            );
          } else {
            setBanner('error', payload?.message || 'Could not generate a query right now. Try one of the pre-computed examples above.');
          }
          if (badgeEl) badgeEl.textContent = 'Live query unavailable · Try examples';
          return;
        }

        if (!payload.cached) {
          incSessionCount();
          updateSessionBanner();
        }

        if (payload.action === 'clarify') {
          if (qEl) qEl.textContent = q;
          if (sqlEl) sqlEl.textContent = '';
          if (badgeEl) badgeEl.textContent = 'Needs clarification';
          setBanner('warn', `Clarification needed: ${payload.reason || 'Please specify a valid Olist metric or grouping.'}`);
          if (chartSvg) chartSvg.hidden = true;
          if (tableWrap) tableWrap.innerHTML = '';
          return;
        }

        if (payload.action === 'refuse' || payload.status === 'refuse') {
          if (qEl) qEl.textContent = q;
          if (sqlEl) sqlEl.textContent = '';
          if (badgeEl) badgeEl.textContent = 'Refused · Out of scope';
          setBanner('error', payload.reason || 'Question is outside the read-only Olist aggregated schema.');
          if (chartSvg) chartSvg.hidden = true;
          if (tableWrap) tableWrap.innerHTML = '';
          return;
        }

        // Client-side second verification of SQL before DuckDB execution
        try {
          validateAndEnforceLimit(payload.sql, { allowedTables: ALLOWED_DEMO_TABLES });
        } catch (guardErr) {
          if (badgeEl) badgeEl.textContent = 'Blocked · Client SQL guard';
          setBanner('error', guardErr instanceof SQLGuardError ? guardErr.message : 'Generated SQL failed client validation.');
          return;
        }

        await executeAndRenderSql({
          question: q,
          sql: payload.sql,
          modeBadge: payload.cached
            ? 'Cached live SQL · Executed locally in DuckDB-WASM'
            : 'Live Groq SQL · Executed locally in DuckDB-WASM',
          reason: payload.reason,
        });
      } catch {
        setBanner(
          'info',
          'Live AI endpoint could not be reached. Click any pre-computed example tab above to run SQL directly inside browser DuckDB.',
        );
        if (badgeEl) badgeEl.textContent = 'Offline · Try pre-computed examples';
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
}
