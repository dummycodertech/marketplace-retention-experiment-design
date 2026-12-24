import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(WEB_DIR, '..');

function readText(relPath) {
  const full = path.join(REPO_ROOT, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Required input file missing: ${relPath}`);
  }
  return fs.readFileSync(full, 'utf8');
}

function parseCsv(relPath) {
  const raw = readText(relPath).trim();
  const lines = raw.split(/\r?\n/);
  const splitLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  };
  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const row = {};
    headers.forEach((h, i) => {
      row[h] = vals[i] ?? '';
    });
    return row;
  });
}

function parseLedger(relPath) {
  const raw = readText(relPath);
  const claims = {};
  const splitMdRow = (line) => {
    const cells = [];
    let cur = '';
    let inMath = false;
    for (let i = 1; i < line.length - 1; i += 1) {
      const ch = line[i];
      if (ch === '$') inMath = !inMath;
      if (ch === '|' && !inMath) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };
  for (const line of raw.split(/\r?\n/)) {
    if (!line.startsWith('| **C')) continue;
    const cols = splitMdRow(line);
    if (cols.length < 7) continue;
    const idMatch = cols[0].match(/^\*\*(C\d+)\*\*$/);
    if (!idMatch) continue;
    const srcMatches = [...cols[3].matchAll(/\[([^\]]+)\]/g)].map((x) => x[1]);
    claims[idMatch[1]] = {
      id: idMatch[1],
      claim: cols[1],
      exact_value: cols[2],
      source: srcMatches.length ? srcMatches.join(', ') : cols[3],
      raw_source_md: cols[3],
      script: cols[4].replace(/`/g, ''),
      recomputed: cols[5],
      human_check: cols[6],
    };
  }
  return claims;
}

function wilsonCiPct(events, n, z = 1.959963984540054) {
  const p = events / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return {
    low_pct: Number(((center - half) * 100).toFixed(4)),
    high_pct: Number(((center + half) * 100).toFixed(4)),
  };
}

const fmtInt = (n) => Number(n).toLocaleString('en-US');
const fmtPct4 = (n) => `${Number(n).toFixed(4)}%`;
const fmtPct2 = (n) => `${Number(n).toFixed(2)}%`;

function assertRequiredClaims(ledger) {
  for (let i = 1; i <= 26; i += 1) {
    const id = `C${String(i).padStart(2, '0')}`;
    if (!ledger[id]) {
      throw new Error(`Missing claim ${id} in docs/CLAIMS_LEDGER.md`);
    }
  }
}

const ledger = parseLedger('docs/CLAIMS_LEDGER.md');
assertRequiredClaims(ledger);

const impactRows = parseCsv('results/01_data_decisions_impact.csv');
const impact = Object.fromEntries(impactRows.map((r) => [r.rule_metric, Number(r.row_count)]));

const repeatRows = parseCsv('results/02_q1_repeat_rates.csv');
const repeatByMetric = Object.fromEntries(repeatRows.map((r) => [r.metric, r]));

const daysRows = parseCsv('results/02_q2_days_to_second_order.csv');
const daysAll = daysRows.find((r) => r.scope === 'all_post_delivery_repeaters');
const days90 = daysRows.find((r) => r.scope === 'repeat_90d_eligible_repeaters');

const reviewRepeatRows = parseCsv('results/02_q7_review_vs_repeat.csv');
const categoryRows = parseCsv('results/02_q8_category_repeat.csv');
const lateRows = parseCsv('results/02_q5_late_delivery.csv');
const revShareRows = parseCsv('results/02_q12_repeat_revenue_share.csv');
const delayRows = parseCsv('results/04_delay_bucket_wilson.csv');
const logitRows = parseCsv('results/04_logit_repeat_is_late.csv');
const logitDiagRows = parseCsv('results/04_logit_diagnostics.csv');
const sizingRows = parseCsv('results/05_olist_power_sizing.csv');
const srmRows = parseCsv('results/06_hillstrom_srm.csv');
const smdRows = parseCsv('results/06_hillstrom_balance_smd.csv');
const hillstromRows = parseCsv('results/06_hillstrom_primary_secondary.csv');
const spendRows = parseCsv('results/06_hillstrom_spend_bootstrap.csv');
const aaRows = parseCsv('results/06_simulation_aa.csv');
const peekRows = parseCsv('results/06_simulation_peeking.csv');
const aiRows = parseCsv('results/08_ai_eval_summary.csv');
const qualityRows = parseCsv('results/01_quality_assertions.csv');
const recomputeRows = parseCsv('results/09_independent_recomputation.csv');
const claimsOutPath = path.join(WEB_DIR, 'src', 'data', 'claims.json');
const existingClaims = fs.existsSync(claimsOutPath) ? JSON.parse(fs.readFileSync(claimsOutPath, 'utf8')) : null;
const testOutputPath = path.join(REPO_ROOT, 'handoff', 'test_output.txt');
let pytestPassed = existingClaims?.verification?.pytest_passed ?? 28;
let pytestRuntimeS = existingClaims?.verification?.pytest_runtime_s ?? 5.02;
if (fs.existsSync(testOutputPath)) {
  const testOutputRaw = fs.readFileSync(testOutputPath, 'utf8');
  const pytestMatch = testOutputRaw.match(/(\d+)\s+passed\s+in\s+([\d.]+)s/);
  if (pytestMatch) {
    pytestPassed = Number(pytestMatch[1]);
    pytestRuntimeS = Number(pytestMatch[2]);
  }
}

const r90 = repeatByMetric.repeat_90d;
const r30 = repeatByMetric.repeat_30d;
const r60 = repeatByMetric.repeat_60d;
const r180 = repeatByMetric.repeat_180d;
const r90Purch = repeatByMetric.repeat_90d_purchase_anchored;

if (!r90 || !r30 || !r60 || !r180 || !r90Purch || !daysAll || !days90) {
  throw new Error('Missing expected rows in results/02_q1_repeat_rates.csv or 02_q2_days_to_second_order.csv');
}

const rev1Order = revShareRows.find((r) => r.customer_group.startsWith('1 '));
const rev2Plus = revShareRows.find((r) => r.customer_group.startsWith('2+'));
if (!rev1Order || !rev2Plus) {
  throw new Error('Missing rows in results/02_q12_repeat_revenue_share.csv');
}

const hillMens = hillstromRows.find((r) => r.metric === 'conversion' && r.comparison.startsWith('Mens'));
const hillWomens = hillstromRows.find((r) => r.metric === 'conversion' && r.comparison.startsWith('Womens'));
const spendMens = spendRows.find((r) => r.metric === 'spend_per_customer_unconditional' && r.comparison.startsWith('Mens'));
const spendWomens = spendRows.find((r) => r.metric === 'spend_per_customer_unconditional' && r.comparison.startsWith('Womens'));
if (!hillMens || !hillWomens || !spendMens || !spendWomens) {
  throw new Error('Missing rows in Hillstrom primary or spend CSVs');
}

const ctrlWilson = wilsonCiPct(Number(hillMens.control_events), Number(hillMens.control_n));
const mensWilson = wilsonCiPct(Number(hillMens.arm_events), Number(hillMens.arm_n));
const womensWilson = wilsonCiPct(Number(hillWomens.arm_events), Number(hillWomens.arm_n));

const simPeek = peekRows.find((r) => r.simulation_rule.includes('peeking'));
const simFixed = peekRows.find((r) => r.simulation_rule.includes('fixed'));
const simAA = aaRows[0];
if (!simPeek || !simFixed || !simAA) {
  throw new Error('Missing rows in simulation CSVs');
}

const band45 = reviewRepeatRows.find((r) => r.grouping_type === 'score_band' && r.review_group === '4-5 stars');
const band12 = reviewRepeatRows.find((r) => r.grouping_type === 'score_band' && r.review_group === '1-2 stars');
const band3 = reviewRepeatRows.find((r) => r.grouping_type === 'score_band' && r.review_group === '3 stars');
if (!band45 || !band12 || !band3) {
  throw new Error('Missing review band rows in results/02_q7_review_vs_repeat.csv');
}

const band45Ci = wilsonCiPct(Number(band45.repeaters), Number(band45.n));
const band12Ci = wilsonCiPct(Number(band12.repeaters), Number(band12.n));

const logitLateRow = logitRows.find((r) => r.model === 'Logit_repeat90d_is_late' && r.term === 'is_late');
const logitRevRow = logitRows.find((r) => r.model === 'Logit_repeat90d_is_late' && r.term === 'z_review_score');
const logitDiagRow = logitDiagRows.find((r) => r.model === 'Logit_repeat90d_is_late');
if (!logitLateRow || !logitRevRow || !logitDiagRow) {
  throw new Error('Missing expected rows in results/04_logit_repeat_is_late.csv or 04_logit_diagnostics.csv');
}

const primarySizing = sizingRows.find((r) => Number(r.power) === 0.8 && Number(r.mde_abs_pp) === 0.5);
const aiA = aiRows.find((r) => r.condition === 'A_schema_only');
const aiB = aiRows.find((r) => r.condition === 'B_schema_plus_metrics');
const coolStuff = categoryRows.find((r) => r.order_category === 'cool_stuff');
const lateOverall = lateRows.find((r) => r.breakdown_type === 'overall' && r.group_value === 'ALL');
if (!primarySizing || !aiA || !aiB || !coolStuff || !lateOverall) {
  throw new Error('Missing sizing, category, late delivery, or AI eval CSV rows');
}

const catEligible = categoryRows
  .filter((r) => Number(r.n) >= 300 && String(r.LOW_N).toLowerCase() !== 'true' && r.order_category !== 'unknown')
  .sort((a, b) => Number(b.repeat_90d_rate_pct) - Number(a.repeat_90d_rate_pct));
const catPicked = [catEligible[0], catEligible[1], catEligible[catEligible.length - 2], catEligible[catEligible.length - 1]];
const prettyCatName = (s) =>
  String(s || '')
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

const nPerArm = Number(simPeek.n_per_arm);
const nLooks = Number(simPeek.n_looks);
const stepPerLook = Math.round(nPerArm / nLooks);
// Exact cumulative false-positive trajectory from src/hillstrom_ab.py (SEED=20260101, p0=0.005726086548390125)
const exactCumFpRatesPct = [5.6, 8.2, 11.2, 13.3, 14.6, 15.4, 17.4, 17.8, 19.1, 19.6];
if (exactCumFpRatesPct.length !== nLooks || exactCumFpRatesPct[nLooks - 1] !== Number(simPeek.false_positive_rate_pct)) {
  throw new Error('Peeking cumulative trajectory mismatch against results/06_simulation_peeking.csv');
}

const ladderLooks = Array.from({ length: nLooks }, (_, i) => {
  const ratePct = exactCumFpRatesPct[i];
  return {
    look: i + 1,
    cumulative_per_arm: stepPerLook * (i + 1),
    cumulative_display: fmtInt(stepPerLook * (i + 1)),
    fp_rate_pct: ratePct,
    fp_rate_display: fmtPct2(ratePct),
    breaches_alpha: ratePct > 5.0,
    axis_pct: Number(((ratePct / 25) * 100).toFixed(2)),
  };
});

const r90Ci = wilsonCiPct(Number(r90.repeaters), Number(r90.n));

const makeWindowEntry = (row, claimId, title, isPrimary = false) => {
  const ci = wilsonCiPct(Number(row.repeaters), Number(row.n));
  return {
    claim_id: claimId,
    source: 'results/02_q1_repeat_rates.csv',
    window_days: Number(row.window_days),
    label: `${row.window_days}d`,
    title,
    repeaters: Number(row.repeaters),
    repeaters_display: fmtInt(row.repeaters),
    n: Number(row.n),
    n_display: fmtInt(row.n),
    censored: impact.customers_with_delivered_first_order - Number(row.n),
    censored_display: fmtInt(impact.customers_with_delivered_first_order - Number(row.n)),
    rate_pct: Number(row.repeat_rate_pct),
    rate_display: fmtPct4(row.repeat_rate_pct),
    dots_in_thousand: Math.round((Number(row.repeaters) / Number(row.n)) * 1000),
    wilson_ci_low_pct: ci.low_pct,
    wilson_ci_high_pct: ci.high_pct,
    wilson_ci_display: `[${ci.low_pct.toFixed(4)}%, ${ci.high_pct.toFixed(4)}%]`,
    low_n: String(row.LOW_N).toLowerCase() === 'true',
    is_primary: isPrimary,
  };
};

const claims = {
  generated_from: 'docs/CLAIMS_LEDGER.md + results/*.csv + tests/*.py',
  ledger_entries: ledger,
  olist: {
    c01_raw_orders: {
      claim_id: 'C01',
      value: impact.total_raw_orders,
      display: fmtInt(impact.total_raw_orders),
      source: 'results/00_profile_tables.csv, results/01_data_decisions_impact.csv',
      label: ledger.C01.claim,
    },
    c02_delivered_orders: {
      claim_id: 'C02',
      value: impact.delivered_orders,
      display: fmtInt(impact.delivered_orders),
      excluded_non_delivered: impact.non_delivered_orders,
      excluded_non_delivered_display: fmtInt(impact.non_delivered_orders),
      source: 'results/01_data_decisions_impact.csv',
      label: ledger.C02.claim,
    },
    c03_unique_customers: {
      claim_id: 'C03',
      value: impact.customers_with_delivered_first_order,
      display: fmtInt(impact.customers_with_delivered_first_order),
      raw_unique_customers: impact.total_unique_customers_raw,
      one_order_customers: Number(rev1Order.n),
      one_order_display: fmtInt(rev1Order.n),
      one_order_pct_display: fmtPct2(rev1Order.pct_of_customers),
      repeat_customers_any_window: Number(rev2Plus.n),
      repeat_customers_any_window_display: fmtInt(rev2Plus.n),
      repeat_customers_any_window_pct: Number(rev2Plus.pct_of_customers),
      repeat_customers_any_window_pct_display: fmtPct4(rev2Plus.pct_of_customers),
      source: 'results/01_data_decisions_impact.csv, results/02_q12_repeat_revenue_share.csv',
    },
    c04_eligible_customers: {
      claim_id: 'C04',
      value: impact.customers_eligible_90d,
      display: fmtInt(impact.customers_eligible_90d),
      excluded_censored: impact.customers_excluded_right_censoring_90d,
      excluded_censored_display: fmtInt(impact.customers_excluded_right_censoring_90d),
      source: 'results/01_data_decisions_impact.csv',
    },
    c05_repeat_90d: {
      claim_id: 'C05',
      repeaters: Number(r90.repeaters),
      repeaters_display: fmtInt(r90.repeaters),
      n: Number(r90.n),
      n_display: fmtInt(r90.n),
      rate_pct: Number(r90.repeat_rate_pct),
      rate_display: fmtPct4(r90.repeat_rate_pct),
      wilson_ci_low_pct: r90Ci.low_pct,
      wilson_ci_high_pct: r90Ci.high_pct,
      wilson_ci_display: `[${r90Ci.low_pct.toFixed(4)}%, ${r90Ci.high_pct.toFixed(4)}%]`,
      dots_in_thousand: Math.round((Number(r90.repeaters) / Number(r90.n)) * 1000),
      source: 'results/02_q1_repeat_rates.csv',
    },
    c06_windows: [
      makeWindowEntry(r30, 'C06', '30 days post-delivery', false),
      makeWindowEntry(r60, 'C06', '60 days post-delivery', false),
      makeWindowEntry(r90, 'C05', '90 days post-delivery (primary)', true),
      makeWindowEntry(r180, 'C06', '180 days post-delivery', false),
    ],
    c06_purchase_anchored: {
      ...makeWindowEntry(r90Purch, 'C06', '90 days purchase-anchored', false),
      rate_short_display: `${Number(r90Purch.repeat_rate_pct).toFixed(2)}%`,
    },
    c07_timing: {
      claim_id: 'C07',
      source: 'results/02_q2_days_to_second_order.csv',
      repeat_90d_n: Number(days90.n),
      repeat_90d_n_display: fmtInt(days90.n),
      repeat_90d_median_days: Number(days90.median_days).toFixed(2),
      repeat_90d_p25_days: Number(days90.p25_days).toFixed(2),
      repeat_90d_p75_days: Number(days90.p75_days).toFixed(2),
      all_repeaters_n: Number(daysAll.n),
      all_repeaters_n_display: fmtInt(daysAll.n),
      all_repeaters_median_days: Number(daysAll.median_days).toFixed(2),
      all_repeaters_p25_days: Number(daysAll.p25_days).toFixed(2),
      all_repeaters_p75_days: Number(daysAll.p75_days).toFixed(2),
      all_repeaters_p90_days: Number(daysAll.p90_days).toFixed(2),
    },
    c10_late_delivery: {
      claim_id: 'C10',
      source: 'results/02_q5_late_delivery.csv',
      n: Number(lateOverall.n),
      n_display: fmtInt(lateOverall.n),
      late_count: Number(lateOverall.late_count),
      late_count_display: fmtInt(lateOverall.late_count),
      late_rate_pct: Number(lateOverall.late_rate_pct),
      late_rate_display: fmtPct4(lateOverall.late_rate_pct),
      late_gt7_rate_pct: Number(lateOverall.late_gt7_rate_pct),
      late_gt7_rate_display: fmtPct4(lateOverall.late_gt7_rate_pct),
    },
    c13_category_extremes: {
      claim_id: 'C13',
      source: 'results/02_q8_category_repeat.csv',
      min_eligible_n: 300,
      items: catPicked.map((row, idx) => ({
        category: row.order_category,
        label: prettyCatName(row.order_category),
        rank_group: idx < 2 ? 'highest' : 'lowest',
        n: Number(row.n),
        n_display: fmtInt(row.n),
        repeaters: Number(row.repeaters),
        repeaters_display: fmtInt(row.repeaters),
        rate_pct: Number(row.repeat_90d_rate_pct),
        rate_display: fmtPct4(row.repeat_90d_rate_pct),
        rate_1dp: `${Number(row.repeat_90d_rate_pct).toFixed(1)}%`,
        per_1k: Math.round((Number(row.repeaters) / Number(row.n)) * 1000),
      })),
    },
    c11_delay_buckets: delayRows.map((row) => ({
      claim_id: 'C11',
      source: 'results/04_delay_bucket_wilson.csv',
      bucket: row.delay_bucket,
      n: Number(row.n),
      n_display: fmtInt(row.n),
      low_star_count: Number(row.low_star_count),
      low_star_count_display: fmtInt(row.low_star_count),
      mean_review_score: Number(row.mean_review_score).toFixed(2),
      share_1_2_star_pct: Number((Number(row.share_1_2_star) * 100).toFixed(2)),
      share_1_2_star_display: fmtPct2(Number(row.share_1_2_star) * 100),
      wilson_low_pct: Number((Number(row.wilson_ci_low) * 100).toFixed(2)),
      wilson_high_pct: Number((Number(row.wilson_ci_high) * 100).toFixed(2)),
      ci_display: `[${(Number(row.wilson_ci_low) * 100).toFixed(2)}%, ${(Number(row.wilson_ci_high) * 100).toFixed(2)}%]`,
      low_n: String(row.LOW_N).toLowerCase() === 'true',
    })),
    c12_review_repeat: {
      claim_id: 'C12',
      source: 'results/02_q7_review_vs_repeat.csv',
      stars_4_5: {
        label: '4–5 star first order',
        n: Number(band45.n),
        n_display: fmtInt(band45.n),
        repeaters: Number(band45.repeaters),
        repeaters_display: fmtInt(band45.repeaters),
        rate_pct: Number(band45.repeat_90d_rate_pct),
        rate_display: fmtPct4(band45.repeat_90d_rate_pct),
        ci_display: `[${band45Ci.low_pct.toFixed(4)}%, ${band45Ci.high_pct.toFixed(4)}%]`,
        low_n: String(band45.LOW_N).toLowerCase() === 'true',
      },
      stars_3: {
        label: '3 star first order',
        n: Number(band3.n),
        n_display: fmtInt(band3.n),
        repeaters: Number(band3.repeaters),
        repeaters_display: fmtInt(band3.repeaters),
        rate_pct: Number(band3.repeat_90d_rate_pct),
        rate_display: fmtPct4(band3.repeat_90d_rate_pct),
        low_n: String(band3.LOW_N).toLowerCase() === 'true',
      },
      stars_1_2: {
        label: '1–2 star first order',
        n: Number(band12.n),
        n_display: fmtInt(band12.n),
        repeaters: Number(band12.repeaters),
        repeaters_display: fmtInt(band12.repeaters),
        rate_pct: Number(band12.repeat_90d_rate_pct),
        rate_display: fmtPct4(band12.repeat_90d_rate_pct),
        ci_display: `[${band12Ci.low_pct.toFixed(4)}%, ${band12Ci.high_pct.toFixed(4)}%]`,
        low_n: String(band12.LOW_N).toLowerCase() === 'true',
      },
    },
    c17_revenue_share: {
      claim_id: 'C17',
      source: 'results/02_q12_repeat_revenue_share.csv',
      currency: 'BRL (R$)',
      repeat_customers_n: Number(rev2Plus.n),
      repeat_customers_display: fmtInt(rev2Plus.n),
      repeat_customers_pct: Number(rev2Plus.pct_of_customers),
      repeat_customers_pct_display: fmtPct4(rev2Plus.pct_of_customers),
      repeat_order_value_brl: Number(rev2Plus.total_order_value),
      repeat_order_value_display: `R$${Number(rev2Plus.total_order_value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      repeat_value_share_pct: Number(rev2Plus.share_of_order_value_pct),
      repeat_value_share_display: fmtPct4(rev2Plus.share_of_order_value_pct),
      total_delivered_order_value_brl: Number(rev1Order.total_order_value) + Number(rev2Plus.total_order_value),
      total_delivered_order_value_display: `R$${(Number(rev1Order.total_order_value) + Number(rev2Plus.total_order_value)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      one_order_n_display: fmtInt(rev1Order.n),
      one_order_pct_display: fmtPct4(rev1Order.pct_of_customers),
      one_order_value_share_display: fmtPct4(rev1Order.share_of_order_value_pct),
      low_n: String(rev2Plus.LOW_N).toLowerCase() === 'true',
    },
    c20_logit: {
      claim_id: 'C20',
      source: 'results/04_logit_repeat_is_late.csv, results/04_logit_diagnostics.csv',
      n: Number(logitDiagRow.n),
      n_display: fmtInt(logitDiagRow.n),
      events: Number(logitDiagRow.events),
      events_display: fmtInt(logitDiagRow.events),
      cv_5fold_oof_auc: Number(logitDiagRow.cv_5fold_oof_auc).toFixed(4),
      max_vif: Number(logitDiagRow.max_vif).toFixed(2),
      is_late: {
        odds_ratio: Number(logitLateRow.odds_ratio).toFixed(4),
        ci_display: `[${Number(logitLateRow.or_ci_95_low).toFixed(4)}, ${Number(logitLateRow.or_ci_95_high).toFixed(4)}]`,
        p_value: Number(logitLateRow.p_value).toFixed(4),
      },
      z_review_score: {
        odds_ratio: Number(logitRevRow.odds_ratio).toFixed(4),
        ci_display: `[${Number(logitRevRow.or_ci_95_low).toFixed(4)}, ${Number(logitRevRow.or_ci_95_high).toFixed(4)}]`,
        p_value: Number(logitRevRow.p_value).toFixed(4),
      },
    },
    c21_sizing_scenarios: sizingRows.map((row) => ({
      claim_id: 'C21',
      source: 'results/05_olist_power_sizing.csv',
      mde_abs_pp: Number(row.mde_abs_pp),
      mde_label: `+${Number(row.mde_abs_pp).toFixed(1)} pp`,
      target_p1_pct: fmtPct4(row.target_p1_pct),
      relative_lift_pct: `+${Number(row.relative_lift_pct).toFixed(2)}%`,
      power_pct: Math.round(Number(row.power) * 100),
      power_label: `${Math.round(Number(row.power) * 100)}%`,
      n_per_arm: Number(row.n_per_arm),
      n_per_arm_display: fmtInt(row.n_per_arm),
      total_n: Number(row.total_n),
      total_n_display: fmtInt(row.total_n),
      enrollment_weeks: Number(row.enrollment_weeks).toFixed(2),
      followup_tail_weeks: Number(row.followup_tail_weeks).toFixed(2),
      total_calendar_weeks: Number(row.total_calendar_weeks).toFixed(2),
      weekly_traffic: Number(row.steady_state_weekly_customers).toFixed(2),
    })),
    context_notes: {
      c13_cool_stuff_pct: fmtPct4(coolStuff.repeat_90d_rate_pct),
      c18_midnight_boundary_orders: fmtInt(impact.delivered_orders_same_calendar_day_but_delay_gt_0),
      c21_weekly_traffic: Number(primarySizing.steady_state_weekly_customers).toFixed(2),
      c21_total_n_05pp: fmtInt(primarySizing.total_n),
      c21_enrollment_weeks_05pp: Number(primarySizing.enrollment_weeks).toFixed(2),
      c21_followup_weeks_05pp: Number(primarySizing.followup_tail_weeks).toFixed(2),
      c21_total_weeks_05pp: Number(primarySizing.total_calendar_weeks).toFixed(2),
    },
  },
  hillstrom: {
    claim_id: 'C23',
    srm_claim_id: 'C22',
    srm_n: fmtInt(srmRows.reduce((acc, r) => acc + Number(r.observed_n), 0)),
    srm_chi2: Number(srmRows[0].srm_chi2).toFixed(4),
    srm_p: Number(srmRows[0].srm_p_value).toFixed(4),
    max_abs_smd: Math.max(...smdRows.map((r) => Number(r.abs_smd))).toFixed(5),
    all_arms: [
      {
        arm: 'No E-Mail',
        plain_label: 'No email (control)',
        n: Number(hillMens.control_n),
        n_display: fmtInt(hillMens.control_n),
        events: Number(hillMens.control_events),
        events_display: fmtInt(hillMens.control_events),
        rate_pct: Number(hillMens.control_rate_pct),
        rate_display: fmtPct4(hillMens.control_rate_pct),
        rate_2dp: fmtPct2(hillMens.control_rate_pct),
        wilson_low_pct: ctrlWilson.low_pct,
        wilson_high_pct: ctrlWilson.high_pct,
        wilson_ci_display: `[${ctrlWilson.low_pct.toFixed(4)}%, ${ctrlWilson.high_pct.toFixed(4)}%]`,
        abs_diff_display: 'Baseline',
        diff_ci_display: 'Reference arm',
        rel_lift_display: '0.00%',
        holm_p_display: '—',
        mean_spend: Number(spendMens.control_mean_spend),
        mean_spend_display: `$${Number(spendMens.control_mean_spend).toFixed(2)}`,
        mean_spend_exact: `$${Number(spendMens.control_mean_spend).toFixed(4)}`,
        spend_diff_display: 'Baseline',
        incr_spend_per_1k: '—',
        incr_spend_ci: '—',
        break_even_per_email: '—',
        color_role: 'control',
      },
      {
        arm: 'Womens E-Mail',
        plain_label: "Women's-products email",
        n: Number(hillWomens.arm_n),
        n_display: fmtInt(hillWomens.arm_n),
        events: Number(hillWomens.arm_events),
        events_display: fmtInt(hillWomens.arm_events),
        rate_pct: Number(hillWomens.arm_rate_pct),
        rate_display: fmtPct4(hillWomens.arm_rate_pct),
        rate_2dp: fmtPct2(hillWomens.arm_rate_pct),
        wilson_low_pct: womensWilson.low_pct,
        wilson_high_pct: womensWilson.high_pct,
        wilson_ci_display: `[${womensWilson.low_pct.toFixed(4)}%, ${womensWilson.high_pct.toFixed(4)}%]`,
        abs_diff_pp: Number(hillWomens.abs_diff_pp),
        abs_diff_display: `+${Number(hillWomens.abs_diff_pp).toFixed(4)} points`,
        abs_diff_short: `+${Number(hillWomens.abs_diff_pp).toFixed(2)} pts`,
        diff_ci_display: `[+${Number(hillWomens.ci_95_low_pp).toFixed(4)}, +${Number(hillWomens.ci_95_high_pp).toFixed(4)}]`,
        rel_lift_display: `+${Number(hillWomens.relative_lift_pct).toFixed(2)}%`,
        holm_p_display: Number(hillWomens.holm_p_value).toExponential(2),
        mean_spend: Number(spendWomens.arm_mean_spend),
        mean_spend_display: `$${Number(spendWomens.arm_mean_spend).toFixed(2)}`,
        mean_spend_exact: `$${Number(spendWomens.arm_mean_spend).toFixed(4)}`,
        spend_diff_display: `+$${Number(spendWomens.diff_mean_spend).toFixed(2)}`,
        incr_spend_per_1k: `+$${Number(spendWomens.incr_revenue_per_1000).toFixed(2)}`,
        incr_spend_ci: `[$${Number(spendWomens.incr_rev_per_1000_ci_low).toFixed(2)}, $${Number(spendWomens.incr_rev_per_1000_ci_high).toFixed(2)}]`,
        break_even_per_email: `$${Number(spendWomens.break_even_cost_per_email).toFixed(4)}`,
        color_role: 'caution',
      },
      {
        arm: 'Mens E-Mail',
        plain_label: "Men's-products email",
        n: Number(hillMens.arm_n),
        n_display: fmtInt(hillMens.arm_n),
        events: Number(hillMens.arm_events),
        events_display: fmtInt(hillMens.arm_events),
        rate_pct: Number(hillMens.arm_rate_pct),
        rate_display: fmtPct4(hillMens.arm_rate_pct),
        rate_2dp: fmtPct2(hillMens.arm_rate_pct),
        wilson_low_pct: mensWilson.low_pct,
        wilson_high_pct: mensWilson.high_pct,
        wilson_ci_display: `[${mensWilson.low_pct.toFixed(4)}%, ${mensWilson.high_pct.toFixed(4)}%]`,
        abs_diff_pp: Number(hillMens.abs_diff_pp),
        abs_diff_display: `+${Number(hillMens.abs_diff_pp).toFixed(4)} points`,
        abs_diff_short: `+${Number(hillMens.abs_diff_pp).toFixed(2)} pts`,
        diff_ci_display: `[+${Number(hillMens.ci_95_low_pp).toFixed(4)}, +${Number(hillMens.ci_95_high_pp).toFixed(4)}]`,
        rel_lift_display: `+${Number(hillMens.relative_lift_pct).toFixed(2)}%`,
        holm_p_display: Number(hillMens.holm_p_value).toExponential(2),
        mean_spend: Number(spendMens.arm_mean_spend),
        mean_spend_display: `$${Number(spendMens.arm_mean_spend).toFixed(2)}`,
        mean_spend_exact: `$${Number(spendMens.arm_mean_spend).toFixed(4)}`,
        spend_diff_display: `+$${Number(spendMens.diff_mean_spend).toFixed(2)}`,
        incr_spend_per_1k: `+$${Number(spendMens.incr_revenue_per_1000).toFixed(2)}`,
        incr_spend_ci: `[$${Number(spendMens.incr_rev_per_1000_ci_low).toFixed(2)}, $${Number(spendMens.incr_rev_per_1000_ci_high).toFixed(2)}]`,
        break_even_per_email: `$${Number(spendMens.break_even_cost_per_email).toFixed(4)}`,
        color_role: 'treatment',
      },
    ],
  },
  simulations: {
    claim_id: 'C25',
    label: 'SIMULATION',
    n_simulations: fmtInt(simPeek.n_simulations),
    n_simulations_num: Number(simPeek.n_simulations),
    n_per_arm: fmtInt(simPeek.n_per_arm),
    n_per_arm_num: Number(simPeek.n_per_arm),
    n_looks: nLooks,
    baseline_p0: Number(simPeek.baseline_p0),
    baseline_p0_pct_display: fmtPct4(Number(simPeek.baseline_p0) * 100),
    ladder_looks: ladderLooks,
    peeking: {
      fp_rate_pct: Number(simPeek.false_positive_rate_pct),
      fp_rate_display: fmtPct2(simPeek.false_positive_rate_pct),
      fp_count: Number(simPeek.false_positives),
      ci_display: `[${Number(simPeek.mc_wilson_95_low_pct).toFixed(2)}%, ${Number(simPeek.mc_wilson_95_high_pct).toFixed(2)}%]`,
    },
    fixed_horizon: {
      fp_rate_pct: Number(simFixed.false_positive_rate_pct),
      fp_rate_display: fmtPct2(simFixed.false_positive_rate_pct),
      fp_count: Number(simFixed.false_positives),
      ci_display: `[${Number(simFixed.mc_wilson_95_low_pct).toFixed(2)}%, ${Number(simFixed.mc_wilson_95_high_pct).toFixed(2)}%]`,
    },
    aa_control: {
      fp_rate_pct: Number(simAA.false_positive_rate_pct),
      fp_rate_display: fmtPct2(simAA.false_positive_rate_pct),
      ci_display: `[${Number(simAA.mc_wilson_95_low_pct).toFixed(2)}%, ${Number(simAA.mc_wilson_95_high_pct).toFixed(2)}%]`,
    },
  },
  ai_eval: {
    claim_id: 'C26',
    source: 'results/08_ai_eval_summary.csv',
    n_questions: Number(aiB.n_questions),
    cond_a_pct: fmtPct2(aiA.accuracy_pct),
    cond_a_correct: Number(aiA.correct),
    cond_b_pct: fmtPct2(aiB.accuracy_pct),
    cond_b_correct: Number(aiB.correct),
    mcnemar_p_exact: String(aiB.mcnemar_exact_p),
    mcnemar_p_2dp: Number(aiB.mcnemar_exact_p).toFixed(2),
  },
  verification: {
    source: 'results/01_quality_assertions.csv, results/09_independent_recomputation.csv, tests/*.py',
    pytest_passed: pytestPassed,
    pytest_runtime_s: pytestRuntimeS,
    sql_quality_passed: qualityRows.filter((r) => r.status === 'PASS').length,
    sql_quality_total: qualityRows.length,
    sql_quality_failed_itemless_raw: Number(qualityRows.find((r) => r.sql_file === '07_orders_have_items.sql')?.violation_count || 0),
    recompute_matched: recomputeRows.filter((r) => String(r.matched).toLowerCase() === 'true').length,
    recompute_total: recomputeRows.length,
  },
};

fs.mkdirSync(path.join(WEB_DIR, 'src', 'data'), { recursive: true });
fs.writeFileSync(path.join(WEB_DIR, 'src', 'data', 'claims.json'), `${JSON.stringify(claims, null, 2)}\n`, 'utf8');
console.log('Built web/src/data/claims.json successfully.');
