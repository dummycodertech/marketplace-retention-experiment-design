import { describe, expect, it } from 'vitest';
import parityCases from './sql_guard_python_parity.json';
import {
  ALLOWED_DEMO_TABLES,
  SQLGuardError,
  validateAndEnforceLimit,
} from '../src/ai/sqlGuard.js';

describe('JS sqlGuard parity with Python ai/sql_guard.py (71 cases)', () => {
  it.each(parityCases.map((c, idx) => ({ ...c, idx })))(
    'Case #$idx matches Python result (ok=$ok): $sql',
    ({ sql, ok, guarded }) => {
      if (ok) {
        const res = validateAndEnforceLimit(sql);
        expect(res).toBe(guarded);
      } else {
        expect(() => validateAndEnforceLimit(sql)).toThrow(SQLGuardError);
      }
    },
  );
});

describe('Allowlisted demo.duckdb table restriction', () => {
  it('allows all 5 aggregated demo tables', () => {
    for (const tbl of ALLOWED_DEMO_TABLES) {
      const guarded = validateAndEnforceLimit(`SELECT * FROM ${tbl}`, {
        allowedTables: ALLOWED_DEMO_TABLES,
      });
      expect(guarded).toContain(`FROM ${tbl}`);
      expect(guarded).toContain('LIMIT 1000');
    }
  });

  it('allows CTE aliases while checking underlying table', () => {
    const sql =
      'WITH top_cats AS (SELECT * FROM agg_category WHERE NOT LOW_N) SELECT * FROM top_cats LIMIT 10';
    expect(
      validateAndEnforceLimit(sql, { allowedTables: ALLOWED_DEMO_TABLES }),
    ).toBe(sql);
  });

  it('rejects non-allowlisted base tables and system catalogs', () => {
    const badQueries = [
      'SELECT * FROM v_orders_enriched',
      'SELECT * FROM raw_orders LIMIT 5',
      'SELECT * FROM information_schema.tables',
      'SELECT * FROM sqlite_master',
      'SELECT * FROM duckdb_tables()',
      'WITH c AS (SELECT * FROM raw_customers) SELECT * FROM c',
    ];
    for (const bad of badQueries) {
      expect(() =>
        validateAndEnforceLimit(bad, { allowedTables: ALLOWED_DEMO_TABLES }),
      ).toThrow(SQLGuardError);
    }
  });
});
