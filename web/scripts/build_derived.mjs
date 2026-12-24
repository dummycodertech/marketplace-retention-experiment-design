import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..');
const CLAIMS_PATH = path.join(WEB_DIR, 'src', 'data', 'claims.json');
const OUT_PATH = path.join(WEB_DIR, 'src', 'data', 'derived.json');

if (!fs.existsSync(CLAIMS_PATH)) {
  throw new Error('claims.json must be built before build_derived.mjs');
}
const claims = JSON.parse(fs.readFileSync(CLAIMS_PATH, 'utf8'));

function reqNum(val, label) {
  const n = Number(val);
  if (!Number.isFinite(n)) {
    throw new Error(`Missing or invalid derived input: ${label}`);
  }
  return n;
}

const fmtInt = (n) => Math.round(n).toLocaleString('en-US');

// Validate core funnel & window inputs
const rawOrders = reqNum(claims.olist.c01_raw_orders.value, 'olist.c01_raw_orders.value');
const deliveredOrders = reqNum(claims.olist.c02_delivered_orders.value, 'olist.c02_delivered_orders.value');
const uniqueDelivered = reqNum(claims.olist.c03_unique_customers.value, 'olist.c03_unique_customers.value');
const eligible90 = reqNum(claims.olist.c04_eligible_customers.value, 'olist.c04_eligible_customers.value');
const repeat90 = reqNum(claims.olist.c05_repeat_90d.repeaters, 'olist.c05_repeat_90d.repeaters');
const rate90Pct = reqNum(claims.olist.c05_repeat_90d.rate_pct, 'olist.c05_repeat_90d.rate_pct');

// Per-1,000 conversions (1 decimal + rounded whole buyers per 1,000)
const per1k = {};
for (const w of claims.olist.c06_windows) {
  const r = reqNum(w.repeaters, `window ${w.label} repeaters`);
  const n = reqNum(w.n, `window ${w.label} n`);
  const exact1k = (r / n) * 1000;
  per1k[w.label] = {
    value: Number(exact1k.toFixed(1)),
    rounded_int: Math.round(exact1k),
    display_1dp: exact1k.toFixed(1),
    phrase: `about ${exact1k.toFixed(1)} in every 1,000`,
    phrase_int: `about ${Math.round(exact1k)} in every 1,000`,
    formula: `(${r} / ${n}) * 1000`,
    inputs: [`${w.claim_id}:${w.label}.repeaters`, `${w.claim_id}:${w.label}.n`],
  };
}
{
  const p = claims.olist.c06_purchase_anchored;
  const exact1k = (reqNum(p.repeaters, 'purchase.repeaters') / reqNum(p.n, 'purchase.n')) * 1000;
  per1k['90d_purchase'] = {
    value: Number(exact1k.toFixed(1)),
    rounded_int: Math.round(exact1k),
    display_1dp: exact1k.toFixed(1),
    phrase: `about ${exact1k.toFixed(1)} in every 1,000`,
    formula: `(${p.repeaters} / ${p.n}) * 1000`,
    inputs: ['C06:purchase.repeaters', 'C06:purchase.n'],
  };
}

// 5-stage funnel drops & 1,000-bead scaling factors
const POOL_BEADS = 1000;
const undeliveredDrop = rawOrders - deliveredOrders;
const mergedRepeatOrders = deliveredOrders - uniqueDelivered;
const censoredOut = uniqueDelivered - eligible90;
const didNotRepeat90 = eligible90 - repeat90;

const stage1Beads = POOL_BEADS;
const stage2Beads = Math.round((deliveredOrders / rawOrders) * POOL_BEADS);
const stage3Beads = Math.round((uniqueDelivered / rawOrders) * POOL_BEADS);
const stage4ActiveBeads = Math.round((eligible90 / rawOrders) * POOL_BEADS);
const stage4CensoredBeads = stage3Beads - stage4ActiveBeads;
const stage5VermilionBeads = Math.round((repeat90 / eligible90) * POOL_BEADS);

const funnelStages = [
  {
    stage: 1,
    claim_id: 'C01',
    short_title: 'All orders',
    count: rawOrders,
    count_display: fmtInt(rawOrders),
    unit: 'orders',
    drop_from_prev: 0,
    drop_display: '0',
    active_beads: stage1Beads,
    censored_beads: 0,
    units_per_bead: Math.round(rawOrders / stage1Beads),
    scale_note: `1 bead is about ${fmtInt(Math.round(rawOrders / stage1Beads))} orders`,
    caption: 'Every order recorded in the Olist dataset between 2016 and 2018.',
    formula: 'C01 raw orders baseline mapped to 1,000 beads',
    inputs: ['C01'],
  },
  {
    stage: 2,
    claim_id: 'C02',
    short_title: 'Delivered orders',
    count: deliveredOrders,
    count_display: fmtInt(deliveredOrders),
    unit: 'orders',
    drop_from_prev: undeliveredDrop,
    drop_display: fmtInt(undeliveredDrop),
    active_beads: stage2Beads,
    censored_beads: 0,
    units_per_bead: Math.round(deliveredOrders / stage2Beads),
    scale_note: `1 bead is about ${fmtInt(Math.round(deliveredOrders / stage2Beads))} orders`,
    caption: `Removed ${fmtInt(undeliveredDrop)} canceled, unavailable, or undated orders that were never delivered.`,
    formula: `${rawOrders} - ${deliveredOrders} = ${undeliveredDrop} undelivered drop`,
    inputs: ['C01', 'C02'],
  },
  {
    stage: 3,
    claim_id: 'C03',
    short_title: 'Unique buyers',
    count: uniqueDelivered,
    count_display: fmtInt(uniqueDelivered),
    unit: 'buyers',
    drop_from_prev: mergedRepeatOrders,
    drop_display: fmtInt(mergedRepeatOrders),
    active_beads: stage3Beads,
    censored_beads: 0,
    units_per_bead: Math.round(uniqueDelivered / stage3Beads),
    scale_note: `1 bead is about ${fmtInt(Math.round(uniqueDelivered / stage3Beads))} buyers`,
    caption: `Merged ${fmtInt(mergedRepeatOrders)} follow-up orders into one row per unique account — some customers ordered more than once.`,
    formula: `${deliveredOrders} - ${uniqueDelivered} = ${mergedRepeatOrders} merged follow-up orders`,
    inputs: ['C02', 'C03'],
  },
  {
    stage: 4,
    claim_id: 'C04',
    short_title: '90-day eligible buyers',
    count: eligible90,
    count_display: fmtInt(eligible90),
    unit: 'buyers',
    drop_from_prev: censoredOut,
    drop_display: fmtInt(censoredOut),
    active_beads: stage4ActiveBeads,
    censored_beads: stage4CensoredBeads,
    units_per_bead: Math.round(eligible90 / stage4ActiveBeads),
    scale_note: `1 bead is about ${fmtInt(Math.round(eligible90 / stage4ActiveBeads))} buyers`,
    caption: `Excluded ${fmtInt(censoredOut)} buyers whose first delivery occurred under 90 days before the data ended — we can't know yet.`,
    formula: `${uniqueDelivered} - ${eligible90} = ${censoredOut} right-censored`,
    inputs: ['C03', 'C04'],
  },
  {
    stage: 5,
    claim_id: 'C05',
    short_title: 'Came back in 90 days',
    count: repeat90,
    count_display: fmtInt(repeat90),
    unit: 'buyers',
    drop_from_prev: didNotRepeat90,
    drop_display: fmtInt(didNotRepeat90),
    active_beads: stage5VermilionBeads,
    censored_beads: 0,
    units_per_bead: Math.round(repeat90 / stage5VermilionBeads),
    scale_note: `${stage5VermilionBeads} highlighted beads (about ${fmtInt(Math.round(eligible90 / POOL_BEADS))} buyers per bead scale; ${rate90Pct.toFixed(4)}%)`,
    caption: `Out of ${fmtInt(eligible90)} eligible buyers, only ${fmtInt(repeat90)} (${rate90Pct.toFixed(4)}%, or ${per1k['90d'].display_1dp} per 1,000) returned within 90 days.`,
    formula: `${eligible90} - ${repeat90} = ${didNotRepeat90} non-repeaters; (${repeat90}/${eligible90})*1000 = ${per1k['90d'].display_1dp}`,
    inputs: ['C04', 'C05'],
  },
];

// Hillstrom relative baseline multiples
const ctrlRate = reqNum(claims.hillstrom.all_arms[0].rate_pct, 'hillstrom ctrl rate');
const womensRate = reqNum(claims.hillstrom.all_arms[1].rate_pct, 'hillstrom womens rate');
const mensRate = reqNum(claims.hillstrom.all_arms[2].rate_pct, 'hillstrom mens rate');

const mensMultiple = mensRate / ctrlRate;
const womensMultiple = womensRate / ctrlRate;

// Peeking share-of-1-in-N
const peekFpPct = reqNum(claims.simulations.peeking.fp_rate_pct, 'simulations.peeking.fp_rate_pct');
const fixedFpPct = reqNum(claims.simulations.fixed_horizon.fp_rate_pct, 'simulations.fixed_horizon.fp_rate_pct');
const peekOneInN = Math.round(100 / peekFpPct);
const fixedOneInN = Math.round(100 / fixedFpPct);

// Clues in the data derived comparisons
const earlyDelay = claims.olist.c11_delay_buckets.find((b) => b.bucket === 'early');
const late8Delay = claims.olist.c11_delay_buckets.find((b) => b.bucket === '8+ days late');
if (!earlyDelay || !late8Delay) throw new Error('Missing delay buckets in claims');

const delayMultiple = late8Delay.share_1_2_star_pct / earlyDelay.share_1_2_star_pct;
const delayPpDiff = late8Delay.share_1_2_star_pct - earlyDelay.share_1_2_star_pct;

const rHigh = reqNum(claims.olist.c12_review_repeat.stars_4_5.rate_pct, 'review 4-5 repeat');
const rLow = reqNum(claims.olist.c12_review_repeat.stars_1_2.rate_pct, 'review 1-2 repeat');
const revRepeatDiffPp = rHigh - rLow;

const buyerSharePct = reqNum(claims.olist.c17_revenue_share.repeat_customers_pct, 'c17 buyer share');
const valSharePct = reqNum(claims.olist.c17_revenue_share.repeat_value_share_pct, 'c17 value share');
const valMultiplier = valSharePct / buyerSharePct;

// AI eval derived
const aiDiffPp = reqNum(claims.ai_eval.cond_b_correct, 'aiB') - reqNum(claims.ai_eval.cond_a_correct, 'aiA');

// Plain-language rounded numbers (for main views; exact figures stay in Technical details)
const roundTo100 = (n) => Math.round(n / 100) * 100;
const fmtAboutInt = (n) => `about ${fmtInt(roundTo100(n))}`;
const rev45Low = reqNum(claims.olist.c12_review_repeat.stars_4_5.ci_display.match(/([\d.]+)%/)?.[1], '4-5 star CI low');
const rev12High = reqNum(claims.olist.c12_review_repeat.stars_1_2.ci_display.match(/,\s*([\d.]+)%/)?.[1], '1-2 star CI high');
const reviewIntervalsOverlap = rev12High >= rev45Low;

const sizingRounded = claims.olist.c21_sizing_scenarios.map((s) => ({
  mde_abs_pp: s.mde_abs_pp,
  power_pct: s.power_pct,
  baseline_1dp: `${rate90Pct.toFixed(1)}%`,
  target_p1_1dp: `${Number(String(s.target_p1_pct).replace('%', '')).toFixed(1)}%`,
  rel_lift_pct_int: Math.round(Number(String(s.relative_lift_pct).replace(/[+%]/g, ''))),
  rel_lift_phrase: `about ${Math.round(Number(String(s.relative_lift_pct).replace(/[+%]/g, '')))}% more repeat buyers`,
  total_n_round: fmtAboutInt(s.total_n),
  n_per_arm_round: fmtAboutInt(s.n_per_arm),
  enroll_weeks_int: Math.round(Number(s.enrollment_weeks)),
  total_weeks_int: Math.round(Number(s.total_calendar_weeks)),
  followup_weeks_int: Math.round(Number(s.followup_tail_weeks)),
}));

const plain = {
  hero_per_1k_int: String(Math.round((repeat90 / eligible90) * 1000)),
  funnel: {
    all_orders_round: fmtAboutInt(rawOrders),
    delivered_round: fmtAboutInt(deliveredOrders),
    unique_buyers_round: fmtAboutInt(uniqueDelivered),
    eligible_90d_round: fmtAboutInt(eligible90),
    repeaters_90d_round: fmtAboutInt(repeat90),
    drop_undelivered_round: fmtAboutInt(undeliveredDrop),
    drop_merged_round: fmtAboutInt(mergedRepeatOrders),
    drop_censored_round: fmtAboutInt(censoredOut),
    drop_non_return_round: fmtAboutInt(didNotRepeat90),
  },
  windows: {
    '30d_pct_1dp': `${claims.olist.c06_windows[0].rate_pct.toFixed(1)}%`,
    '60d_pct_1dp': `${claims.olist.c06_windows[1].rate_pct.toFixed(1)}%`,
    '90d_pct_1dp': `${claims.olist.c06_windows[2].rate_pct.toFixed(1)}%`,
    '180d_pct_1dp': `${claims.olist.c06_windows[3].rate_pct.toFixed(1)}%`,
    '90d_purchase_pct_1dp': `${claims.olist.c06_purchase_anchored.rate_pct.toFixed(1)}%`,
    '30d_per_1k_int': String(Math.round(per1k['30d'].value)),
    '60d_per_1k_int': String(Math.round(per1k['60d'].value)),
    '90d_per_1k_int': String(Math.round(per1k['90d'].value)),
    '180d_per_1k_int': String(Math.round(per1k['180d'].value)),
    '90d_purchase_per_1k_int': String(Math.round(per1k['90d_purchase'].value)),
    median_90d_days_int: String(Math.round(Number(claims.olist.c07_timing.repeat_90d_median_days))),
  },
  clues: {
    overall_late_in_100: String(Math.round(claims.olist.c10_late_delivery.late_rate_pct)),
    delay_early_pct_int: `${Math.round(earlyDelay.share_1_2_star_pct)}%`,
    delay_late8_pct_int: `${Math.round(late8Delay.share_1_2_star_pct)}%`,
    delay_ratio_int: `about ${Math.round(delayMultiple)} times`,
    review_45_pct_1dp: `${rHigh.toFixed(1)}%`,
    review_12_pct_1dp: `${rLow.toFixed(1)}%`,
    review_diff_pp_1dp: `${revRepeatDiffPp.toFixed(1)}`,
    review_ci_overlap: reviewIntervalsOverlap,
    buyer_share_pct_int: `${Math.round(buyerSharePct)}%`,
    value_share_pct_1dp: `${valSharePct.toFixed(1)}%`,
    value_ratio_1dp: `about ${valMultiplier.toFixed(1)} times`,
  },
  ab: {
    ctrl_pct_1dp: `${ctrlRate.toFixed(1)}%`,
    womens_pct_1dp: `${womensRate.toFixed(1)}%`,
    mens_pct_1dp: `${mensRate.toFixed(1)}%`,
    ctrl_pct_2dp: `${ctrlRate.toFixed(2)}%`,
    womens_pct_2dp: `${womensRate.toFixed(2)}%`,
    mens_pct_2dp: `${mensRate.toFixed(2)}%`,
    ctrl_spend_2dp: claims.hillstrom.all_arms[0].mean_spend_display,
    womens_spend_2dp: claims.hillstrom.all_arms[1].mean_spend_display,
    mens_spend_2dp: claims.hillstrom.all_arms[2].mean_spend_display,
    mens_mult: `about ${mensMultiple.toFixed(1)} times`,
    womens_mult: `about ${womensMultiple.toFixed(1)} times`,
  },
  testing: {
    peeking_pct_int: `${Math.round(peekFpPct)}%`,
    fixed_pct_int: `${Math.round(fixedFpPct)}%`,
    peeking_looks: claims.simulations.n_looks,
    weekly_traffic_round: fmtAboutInt(Number(claims.olist.context_notes.c21_weekly_traffic)),
    sizing: sizingRounded,
  },
  ai: {
    cond_a_pct_int: `${Math.round(Number(String(claims.ai_eval.cond_a_pct).replace('%', '')))}%`,
    cond_b_pct_int: `${Math.round(Number(String(claims.ai_eval.cond_b_pct).replace('%', '')))}%`,
    n_questions: claims.ai_eval.n_questions,
  },
};

const derived = {
  generated_from: 'web/src/data/claims.json',
  per_1k_rates: per1k,
  funnel_stages: funnelStages,
  hero_summary: {
    per_1k_rounded: Math.round((repeat90 / eligible90) * 1000),
    per_1k_display_int: String(Math.round((repeat90 / eligible90) * 1000)),
    per_1k_1dp: per1k['90d'].display_1dp,
    formula: `round((${repeat90} / ${eligible90}) * 1000)`,
    inputs: ['C04', 'C05'],
  },
  plain,
  ab_multiples: {
    mens_vs_control: {
      value: Number(mensMultiple.toFixed(1)),
      display: `about ${mensMultiple.toFixed(1)} times`,
      phrase: `about ${mensMultiple.toFixed(1)} times the no-email rate`,
      formula: `${mensRate} / ${ctrlRate}`,
      inputs: ['C23:Mens E-Mail', 'C23:No E-Mail'],
    },
    womens_vs_control: {
      value: Number(womensMultiple.toFixed(1)),
      display: `about ${womensMultiple.toFixed(1)} times`,
      phrase: `about ${womensMultiple.toFixed(1)} times the no-email rate`,
      formula: `${womensRate} / ${ctrlRate}`,
      inputs: ['C23:Womens E-Mail', 'C23:No E-Mail'],
    },
  },
  peeking_phrasing: {
    peeking_one_in_n: {
      value: peekOneInN,
      display: `about 1 time in ${peekOneInN}`,
      formula: `round(100 / ${peekFpPct})`,
      inputs: ['C25:peeking'],
    },
    fixed_one_in_n: {
      value: fixedOneInN,
      display: `about 1 time in ${fixedOneInN}`,
      formula: `round(100 / ${fixedFpPct})`,
      inputs: ['C25:fixed_horizon'],
    },
    peeking_vs_fixed_ratio: {
      value: Number((peekFpPct / fixedFpPct).toFixed(1)),
      display: `${(peekFpPct / fixedFpPct).toFixed(1)} times higher`,
      formula: `${peekFpPct} / ${fixedFpPct}`,
      inputs: ['C25:peeking', 'C25:fixed_horizon'],
    },
  },
  clues_comparisons: {
    delay_8plus_vs_early_ratio: {
      value: Number(delayMultiple.toFixed(1)),
      display: `${delayMultiple.toFixed(1)} times higher`,
      pp_diff_display: `+${delayPpDiff.toFixed(2)} percentage points`,
      formula: `${late8Delay.share_1_2_star_pct} / ${earlyDelay.share_1_2_star_pct}`,
      inputs: ['C11:early', 'C11:8+ days late'],
    },
    review_45_vs_12_diff: {
      value: Number(revRepeatDiffPp.toFixed(4)),
      display: `+${revRepeatDiffPp.toFixed(4)} percentage points`,
      formula: `${rHigh} - ${rLow}`,
      inputs: ['C12:4-5 stars', 'C12:1-2 stars'],
    },
    value_share_vs_buyer_share_ratio: {
      value: Number(valMultiplier.toFixed(2)),
      display: `${valMultiplier.toFixed(2)} times their buyer share`,
      formula: `${valSharePct} / ${buyerSharePct}`,
      inputs: ['C17:pct_of_customers', 'C17:share_of_order_value_pct'],
    },
  },
  ai_diff: {
    extra_solved: aiDiffPp,
    formula: `${claims.ai_eval.cond_b_correct} - ${claims.ai_eval.cond_a_correct}`,
    inputs: ['C26'],
  },
};

fs.writeFileSync(OUT_PATH, `${JSON.stringify(derived, null, 2)}\n`, 'utf8');
console.log('Built web/src/data/derived.json successfully.');
