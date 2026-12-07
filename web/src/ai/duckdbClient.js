import duckdbWasmMvp from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';
import duckdbWorkerMvp from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import duckdbWasmEh from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import duckdbWorkerEh from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';
import { ALLOWED_DEMO_TABLES, validateAndEnforceLimit } from './sqlGuard.js';

const LOCAL_BUNDLES = {
  mvp: {
    mainModule: duckdbWasmMvp,
    mainWorker: duckdbWorkerMvp,
  },
  eh: {
    mainModule: duckdbWasmEh,
    mainWorker: duckdbWorkerEh,
  },
};

let activePromise = null;
let activeWorker = null;
let activeDb = null;

async function resetEngine() {
  try {
    await activeDb?.terminate?.();
  } catch {}
  try {
    activeWorker?.terminate?.();
  } catch {}
  activePromise = null;
  activeWorker = null;
  activeDb = null;
}

function sqlLiteral(val, colType) {
  if (val === null || val === undefined) return 'NULL';
  if (colType === 'BOOLEAN' || typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

export async function initDuckDBEngine() {
  if (activePromise) return activePromise;

  activePromise = (async () => {
    const duckdb = await import('@duckdb/duckdb-wasm');
    const bundle = await duckdb.selectBundle(LOCAL_BUNDLES);
    const worker = new Worker(bundle.mainWorker);
    activeWorker = worker;

    const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING);
    const db = new duckdb.AsyncDuckDB(logger, worker);
    activeDb = db;
    await db.instantiate(bundle.mainModule);

    const resp = await fetch('/data/agg_tables.json');
    if (!resp.ok) {
      throw new Error(`Failed to fetch /data/agg_tables.json (HTTP ${resp.status})`);
    }
    const tables = await resp.json();

    const conn = await db.connect();
    await conn.query('CREATE SCHEMA IF NOT EXISTS olist_demo;');
    await conn.query('USE olist_demo;');

    for (const [name, spec] of Object.entries(tables)) {
      if (!ALLOWED_DEMO_TABLES.includes(name)) continue;
      const colDefs = spec.columns.map((c) => `"${c.name}" ${c.type}`).join(', ');
      await conn.query(`CREATE OR REPLACE TABLE "${name}" (${colDefs});`);
      const batchSize = 50;
      for (let i = 0; i < spec.rows.length; i += batchSize) {
        const slice = spec.rows.slice(i, i + batchSize);
        const valuesSql = slice
          .map((row) => `(${spec.columns.map((c) => sqlLiteral(row[c.name], c.type)).join(', ')})`)
          .join(',\n');
        await conn.query(`INSERT INTO "${name}" VALUES ${valuesSql};`);
      }
    }

    await conn.close();

    return db;
  })();

  activePromise.catch(() => {
    resetEngine();
  });

  return activePromise;
}

function normalizeCell(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'bigint') return Number(val);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object' && typeof val.toNumber === 'function') return val.toNumber();
  return val;
}

export async function runGuardedDuckDBQuery(rawSql, timeoutMs = 5000) {
  const guardedSql = validateAndEnforceLimit(rawSql, {
    allowedTables: ALLOWED_DEMO_TABLES,
  });

  const db = await initDuckDBEngine();
  const conn = await db.connect();

  let timerId;
  try {
    const queryPromise = (async () => {
      await conn.query('USE olist_demo;');
      const arrowTable = await conn.query(guardedSql);
      const columns = arrowTable.schema.fields.map((f) => f.name);
      const rows = arrowTable.toArray().map((rowObj) => {
        const out = {};
        for (const col of columns) {
          out[col] = normalizeCell(rowObj[col]);
        }
        return out;
      });
      return {
        sql: guardedSql,
        columns,
        rows,
        row_count: rows.length,
      };
    })();

    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(async () => {
        await resetEngine();
        reject(new Error(`Query timed out after ${timeoutMs / 1000} seconds; worker was reset.`));
      }, timeoutMs);
    });

    return await Promise.race([queryPromise, timeoutPromise]);
  } finally {
    clearTimeout(timerId);
    try {
      await conn.close();
    } catch {}
  }
}
