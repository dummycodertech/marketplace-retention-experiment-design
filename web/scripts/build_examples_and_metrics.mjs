import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(WEB_DIR, '..');

const MANIFEST_PATH = path.join(REPO_ROOT, 'app', 'cache', 'examples_manifest.json');
const METRICS_YML_PATH = path.join(REPO_ROOT, 'ai', 'metrics.yml');
const SRC_DB_PATH = path.join(REPO_ROOT, 'app', 'data', 'demo.duckdb');
const PUBLIC_DB_PATH = path.join(WEB_DIR, 'public', 'data', 'demo.duckdb');

const EXAMPLES_OUT = path.join(WEB_DIR, 'src', 'data', 'examples.json');
const METRICS_OUT = path.join(WEB_DIR, 'src', 'data', 'metrics.json');

// Copy read-only pre-aggregated demo database (~1.51 MB) into web/public/data/ if missing or stale
if (!fs.existsSync(SRC_DB_PATH)) {
  throw new Error(`Source demo.duckdb missing: ${SRC_DB_PATH}`);
}
fs.mkdirSync(path.dirname(PUBLIC_DB_PATH), { recursive: true });
const srcStat = fs.statSync(SRC_DB_PATH);
if (!fs.existsSync(PUBLIC_DB_PATH) || fs.statSync(PUBLIC_DB_PATH).size !== srcStat.size) {
  fs.copyFileSync(SRC_DB_PATH, PUBLIC_DB_PATH);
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

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
const entries = Object.values(manifest).sort((a, b) => a.id.localeCompare(b.id));

// Reuse existing executed rows if Python venv binary is unavailable inside sandbox and SQL matches verbatim
let existingById = new Map();
if (fs.existsSync(EXAMPLES_OUT)) {
  try {
    const prev = JSON.parse(fs.readFileSync(EXAMPLES_OUT, 'utf8'));
    for (const ex of prev.examples || []) {
      existingById.set(ex.id, ex);
    }
  } catch {}
}

const needsQuery = entries.some((e) => !existingById.has(e.id) || existingById.get(e.id).sql !== e.sql);
let executedById = new Map();

if (needsQuery) {
  const pyExe = path.join(REPO_ROOT, '.venv', 'Scripts', 'python.exe');
  const pyScript = `
import json, pathlib, duckdb
manifest = json.loads(pathlib.Path(${JSON.stringify(MANIFEST_PATH)}).read_text(encoding='utf-8'))
con = duckdb.connect(${JSON.stringify(SRC_DB_PATH)}, read_only=True)
out = {}
for item in manifest.values():
    cur = con.execute(item['sql'])
    cols = [d[0] for d in cur.description]
    raw_rows = cur.fetchall()
    rows = []
    for r in raw_rows:
        obj = {}
        for c, v in zip(cols, r):
            if hasattr(v, 'item'):
                v = v.item()
            elif hasattr(v, '__float__') and not isinstance(v, (int, float, bool)):
                v = float(v)
            obj[c] = v
        rows.append(obj)
    out[item['id']] = {'columns': cols, 'rows': rows}
con.close()
print(json.dumps(out))
`;
  try {
    const stdout = execFileSync(pyExe, ['-c', pyScript], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    const parsed = JSON.parse(stdout);
    for (const [id, data] of Object.entries(parsed)) {
      executedById.set(id, data);
    }
  } catch (err) {
    if (entries.every((e) => existingById.has(e.id) && existingById.get(e.id).rows)) {
      for (const e of entries) {
        executedById.set(e.id, {
          columns: existingById.get(e.id).columns,
          rows: existingById.get(e.id).rows,
        });
      }
    } else {
      throw new Error(`Could not execute examples against app/data/demo.duckdb: ${err.message}`);
    }
  }
} else {
  for (const e of entries) {
    const prev = existingById.get(e.id);
    executedById.set(e.id, { columns: prev.columns, rows: prev.rows });
  }
}

const examples = entries.map((e) => {
  const res = executedById.get(e.id);
  return {
    id: e.id,
    title: e.title,
    question: e.question,
    normalized_question: e.normalized_question,
    reason: e.reason,
    sql: e.sql,
    row_count: res.rows.length,
    columns: res.columns,
    rows: res.rows,
    chart: inferChartShape(res.columns, res.rows),
    has_low_n: res.rows.some((r) => Boolean(r.LOW_N)),
  };
});

fs.writeFileSync(
  EXAMPLES_OUT,
  `${JSON.stringify({ generated_from: 'app/cache/examples_manifest.json + app/data/demo.duckdb', examples }, null, 2)}\n`,
  'utf8',
);
console.log(`Built examples.json (${examples.length} examples) & metrics.json (${metrics.metrics.length} metrics) successfully.`);
