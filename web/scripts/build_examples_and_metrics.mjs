import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOWED_DEMO_TABLES, validateAndEnforceLimit } from '../src/ai/sqlGuard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(WEB_DIR, '..');

const METRICS_YML_PATH = path.join(REPO_ROOT, 'ai', 'metrics.yml');
const AGG_JSON_PATH = path.join(WEB_DIR, 'public', 'data', 'agg_tables.json');

const EXAMPLES_OUT = path.join(WEB_DIR, 'src', 'data', 'examples.json');
const METRICS_OUT = path.join(WEB_DIR, 'src', 'data', 'metrics.json');

if (!fs.existsSync(AGG_JSON_PATH)) {
  throw new Error(`Aggregated browser dataset missing: ${AGG_JSON_PATH}`);
}
const aggCheck = JSON.parse(fs.readFileSync(AGG_JSON_PATH, 'utf8'));
for (const reqTable of ['agg_monthly', 'agg_category', 'agg_state', 'agg_payment_type', 'agg_delay_bucket']) {
  if (!aggCheck[reqTable]?.rows?.length) {
    throw new Error(`Aggregated browser dataset missing table ${reqTable}`);
  }
}

// Parse ai/metrics.yml (structured flat YAML mapping)
function parseMetricsYml(raw) {
  const lines = raw.split(/\r?\n/);
  const result = { version: '', dataset: '', primary_views: {}, metrics: [] };
  let section = null;
  let currentMetric = null;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indent = line.match(/^ */)[0].length;
    const kv = line.trim().match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    const val = kv[2].replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1').trim();

    if (indent === 0) {
      if (key === 'primary_views') section = 'primary_views';
      else if (key === 'metrics') section = 'metrics';
      else {
        section = null;
        result[key] = val;
      }
      currentMetric = null;
    } else if (section === 'primary_views' && indent === 2) {
      result.primary_views[key] = val;
    } else if (section === 'metrics') {
      if (indent === 2 && !val) {
        currentMetric = { key };
        result.metrics.push(currentMetric);
      } else if (indent === 4 && currentMetric) {
        currentMetric[key] = val;
      }
    }
  }
  return result;
}

function inferChartShape(columns, rows) {
  if (!columns || columns.length < 2 || !rows || rows.length <= 1) {
    return { chart_type: 'table', x_col: null, y_cols: [] };
  }
  const numCols = columns.filter((c) => typeof rows[0][c] === 'number');
  if (!numCols.length) {
    return { chart_type: 'table', x_col: null, y_cols: [] };
  }
  const dateCol = columns.find((c) => /month|date|week|year/i.test(c) && typeof rows[0][c] === 'string');
  if (dateCol) {
    return { chart_type: 'line', x_col: dateCol, y_cols: numCols };
  }
  const catCol = columns.find((c) => typeof rows[0][c] === 'string');
  if (catCol) {
    return { chart_type: 'bar', x_col: catCol, y_cols: numCols };
  }
  return { chart_type: 'table', x_col: null, y_cols: [] };
}

const metrics = parseMetricsYml(fs.readFileSync(METRICS_YML_PATH, 'utf8'));
if (!metrics.metrics.length) {
  throw new Error('Parsed 0 metrics from ai/metrics.yml');
}
fs.mkdirSync(path.dirname(METRICS_OUT), { recursive: true });
fs.writeFileSync(METRICS_OUT, `${JSON.stringify(metrics, null, 2)}\n`, 'utf8');

// Refresh and validate checked-in pre-computed examples alongside agg_tables.json & metrics.yml
if (!fs.existsSync(EXAMPLES_OUT)) {
  throw new Error(`Checked-in examples file missing: ${EXAMPLES_OUT}`);
}
const prev = JSON.parse(fs.readFileSync(EXAMPLES_OUT, 'utf8'));
const entries = (prev.examples || []).slice().sort((a, b) => a.id.localeCompare(b.id));
if (!entries.length) {
  throw new Error(`No pre-computed examples found in ${EXAMPLES_OUT}`);
}

const examples = entries.map((e) => {
  const guardedSql = validateAndEnforceLimit(e.sql, { allowedTables: ALLOWED_DEMO_TABLES });
  if (!Array.isArray(e.columns) || !Array.isArray(e.rows)) {
    throw new Error(`Example ${e.id} is missing verified columns/rows.`);
  }
  return {
    id: e.id,
    title: e.title,
    question: e.question,
    normalized_question: e.normalized_question,
    reason: e.reason,
    sql: guardedSql,
    row_count: e.rows.length,
    columns: e.columns,
    rows: e.rows,
    chart: inferChartShape(e.columns, e.rows),
    has_low_n: e.rows.some((r) => Boolean(r.LOW_N)),
  };
});

fs.writeFileSync(
  EXAMPLES_OUT,
  `${JSON.stringify({ generated_from: 'web/public/data/agg_tables.json + web/src/data/examples.json', examples }, null, 2)}\n`,
  'utf8',
);
console.log(`Built examples.json (${examples.length} examples) & metrics.json (${metrics.metrics.length} metrics) successfully.`);
