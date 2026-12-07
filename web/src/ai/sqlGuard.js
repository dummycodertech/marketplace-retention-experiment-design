export const MAX_LIMIT = 1000;

export const ALLOWED_DEMO_TABLES = [
  'agg_monthly',
  'agg_category',
  'agg_state',
  'agg_payment_type',
  'agg_delay_bucket',
];

export const FORBIDDEN_KEYWORDS = [
  'ALTER',
  'ATTACH',
  'CALL',
  'COPY',
  'CREATE',
  'DELETE',
  'DETACH',
  'DROP',
  'EXECUTE',
  'EXPORT',
  'GRANT',
  'IMPORT',
  'INSERT',
  'INSTALL',
  'LOAD',
  'MERGE',
  'PRAGMA',
  'REPLACE',
  'RESET',
  'REVOKE',
  'SET',
  'TRUNCATE',
  'UPDATE',
  'VACUUM',
];

export const FORBIDDEN_FUNCTIONS = [
  'duckdb_secrets',
  'glob',
  'httpfs',
  'parquet_scan',
  'postgres_scan',
  'read_blob',
  'read_csv',
  'read_csv_auto',
  'read_json',
  'read_json_auto',
  'read_parquet',
  'read_text',
  'sqlite_scan',
];

export class SQLGuardError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SQLGuardError';
  }
}

/**
 * Mask single-quoted and double-quoted identifiers/strings so literals inside
 * quotes (such as 'DROP TABLE') do not falsely trip structural checks while
 * preserving SQL comment visibility outside string literals.
 */
export function stripStringLiterals(sql) {
  let out = '';
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const ch = sql[i];
    if (ch === "'") {
      out += ' ';
      i += 1;
      while (i < n) {
        if (sql[i] === "'") {
          if (i + 1 < n && sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '"') {
      out += ' ';
      i += 1;
      while (i < n) {
        if (sql[i] === '"') {
          if (i + 1 < n && sql[i + 1] === '"') {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function extractCteNames(maskedUpper) {
  const ctes = new Set();
  const withMatches = maskedUpper.matchAll(/\b(?:WITH|,)\s*([A-Z_][A-Z0-9_]*)\s+AS\s*\(/g);
  for (const m of withMatches) {
    ctes.add(m[1].toLowerCase());
  }
  return ctes;
}

function validateAllowedTables(maskedSql, allowedTables) {
  const allowSet = new Set(allowedTables.map((t) => t.toLowerCase()));
  const ctes = extractCteNames(maskedSql.toUpperCase());

  // Catch table references after FROM or JOIN (excluding subquery '(' or CTE alias names)
  const fromJoinRe = /\b(?:FROM|JOIN)\s+([a-zA-Z_][a-zA-Z0-9_.]*)/gi;
  let m;
  while ((m = fromJoinRe.exec(maskedSql)) !== null) {
    const ident = m[1].toLowerCase();
    // Skip FROM VALUES or UNNEST or LATERAL subqueries
    if (ident === 'values' || ident === 'unnest' || ident === 'lateral') continue;
    if (ctes.has(ident)) continue;
    if (!allowSet.has(ident)) {
      throw new SQLGuardError(`Table or view '${m[1]}' is not in the allowlisted aggregated views.`);
    }
  }
}

export function validateAndEnforceLimit(sql, options = {}) {
  if (typeof sql !== 'string' || !sql.trim()) {
    throw new SQLGuardError('Empty SQL string.');
  }

  let cleaned = sql.trim();
  if (cleaned.endsWith(';')) {
    cleaned = cleaned.slice(0, -1).trim();
  }
  if (!cleaned) {
    throw new SQLGuardError('Empty SQL string.');
  }

  if (cleaned.includes('--') || cleaned.includes('/*') || cleaned.includes('*/')) {
    throw new SQLGuardError('SQL comments (-- or /* */) are disallowed by sql_guard.');
  }

  const masked = stripStringLiterals(cleaned);

  if (masked.includes(';')) {
    throw new SQLGuardError("Multiple SQL statements detected (';' inside query).");
  }

  if (!/^(?:SELECT|WITH)\b/i.test(masked.trimStart())) {
    throw new SQLGuardError('Query must start with SELECT or WITH.');
  }

  for (const kw of FORBIDDEN_KEYWORDS) {
    const kwRe = new RegExp(`\\b${kw}\\b`, 'i');
    if (kwRe.test(masked)) {
      throw new SQLGuardError(`Forbidden SQL keyword detected: ${kw}`);
    }
  }

  for (const fn of FORBIDDEN_FUNCTIONS) {
    const fnRe = new RegExp(`\\b${fn}\\s*\\(`, 'i');
    if (fnRe.test(masked)) {
      throw new SQLGuardError(`Forbidden file/network function detected: ${fn}`);
    }
  }

  // Also block dangerous DuckDB system/meta table functions if unallowed
  if (options.allowedTables) {
    const metaFnRe = /\b(?:duckdb_[a-z0-9_]+|sqlite_master|information_schema|pg_catalog)\b/i;
    const metaMatch = masked.match(metaFnRe);
    if (metaMatch) {
      throw new SQLGuardError(`System schema or catalog access '${metaMatch[0]}' is disallowed.`);
    }
    validateAllowedTables(masked, options.allowedTables);
  }

  const limitMatch = masked.match(/\bLIMIT\s+(\d+)\s*$/i);
  if (limitMatch) {
    const lim = Number.parseInt(limitMatch[1], 10);
    if (lim > MAX_LIMIT) {
      throw new SQLGuardError(`LIMIT ${lim} exceeds maximum allowed ${MAX_LIMIT}.`);
    }
    return cleaned;
  }

  return `SELECT * FROM (\n${cleaned}\n) AS _guarded_subq\nLIMIT ${MAX_LIMIT}`;
}
