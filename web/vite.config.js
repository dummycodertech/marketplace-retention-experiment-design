import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import {
  buildAnchorCompareHtml,
  buildCategoryClueCardChartHtml,
  buildDelayClueCardChartHtml,
  buildDelayTechnicalRows,
  buildDotMatrixPanelHtml,
  buildFooterLinksHtml,
  buildFunnelExactTableHtml,
  buildFunnelMobileBarsHtml,
  buildFunnelPlateHtml,
  buildFunnelRailHtml,
  buildFunnelSayHtml,
  buildHeroFallbackSvg,
  buildHillstromChartHtml,
  buildPeekingBarsHtml,
  buildRepeatTableRows,
  buildRepeatWindowChartHtml,
  buildReviewClueCardChartHtml,
  buildTestLengthChartHtml,
  buildValueClueCardChartHtml,
  esc,
} from './scripts/html_builders.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLAIMS_PATH = path.resolve(__dirname, 'src', 'data', 'claims.json');
const DERIVED_PATH = path.resolve(__dirname, 'src', 'data', 'derived.json');
const EXAMPLES_PATH = path.resolve(__dirname, 'src', 'data', 'examples.json');
const CONFIG_PATH = path.resolve(__dirname, 'src', 'config.json');

const PLAIN_EXAMPLE_LABELS = {
  EX01: 'Monthly orders & repeat rate',
  EX02: 'Months with highest late rate',
  EX03: 'Top categories by repeat rate',
  EX04: 'Top categories by sales',
  EX05: 'Late orders & bad reviews',
  EX06: 'Top states by repeat rate',
  EX07: 'States with highest late rate',
  EX08: 'Payment type & repeat rate',
  EX09: 'Overall baseline summary',
  EX10: 'Worst-reviewed categories',
};

function injectClaimsHtmlPlugin() {
  return {
    name: 'inject-paper-claims',
    transformIndexHtml(html, ctx) {
      if (ctx?.filename && ctx.filename.includes('type-test')) return html;

      const claims = JSON.parse(fs.readFileSync(CLAIMS_PATH, 'utf8'));
      const derived = JSON.parse(fs.readFileSync(DERIVED_PATH, 'utf8'));
      const examplesData = JSON.parse(fs.readFileSync(EXAMPLES_PATH, 'utf8'));
      const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));

      const askPreview = examplesData.examples;
      const firstEx = askPreview[0];
      const earlyBucket = claims.olist.c11_delay_buckets.find((b) => b.bucket === 'early');
      const d8Bucket = claims.olist.c11_delay_buckets.find((b) => b.bucket === '8+ days late');
      const hillCtrl = claims.hillstrom.all_arms[0];
      const hillWomens = claims.hillstrom.all_arms[1];
      const hillMens = claims.hillstrom.all_arms[2];
      const win90 = claims.olist.c06_windows.find((w) => w.window_days === 90);
      const purch90 = claims.olist.c06_purchase_anchored;
      const rev45 = claims.olist.c12_review_repeat.stars_4_5;
      const revShare = claims.olist.c17_revenue_share;
      const catExt = claims.olist.c13_category_extremes;
      const topCat = catExt.items[0];
      const sizingPrimary = derived.plain.testing.sizing.find((r) => r.power_pct === 80 && Math.abs(r.mde_abs_pp - 0.5) < 0.01);
      const sizing90 = derived.plain.testing.sizing.find((r) => r.power_pct === 90 && Math.abs(r.mde_abs_pp - 0.5) < 0.01);
      const exactSizing90 = claims.olist.c21_sizing_scenarios.find((r) => r.power_pct === 90 && Math.abs(r.mde_abs_pp - 0.5) < 0.01);
      const c20 = claims.olist.c20_logit;
      const peek10 = claims.simulations.ladder_looks[claims.simulations.ladder_looks.length - 1];

      const formatSql = (sql) =>
        sql
          .replace(/^SELECT \* FROM \(\n/, '')
          .replace(/\n\) AS _guarded_subq\nLIMIT \d+$/, '')
          .replace(/\s+(FROM|WHERE|ORDER BY|LIMIT)\s+/g, '\n$1 ');

      const tabsHtml = askPreview
        .map(
          (ex, i) =>
            `<button type="button" role="tab" aria-selected="${i === 0 ? 'true' : 'false'}" class="ex-tab ${i === 0 ? 'is-active' : ''}" data-ex-idx="${i}">${esc(PLAIN_EXAMPLE_LABELS[ex.id] || ex.title)}</button>`,
        )
        .join('\n');

      const tokens = {
        '{{HERO_PER_1K_INT}}': esc(derived.plain.hero_per_1k_int),
        '{{HERO_FALLBACK_SVG}}': buildHeroFallbackSvg(claims.olist.c05_repeat_90d.rate_pct / 100),
        // Short version rounded numbers
        '{{SHORT_PEEK_1_IN_N}}': esc(derived.peeking_phrasing.peeking_one_in_n.display),
        '{{SHORT_LOOKS}}': esc(derived.plain.testing.peeking_looks),
        '{{SHORT_AI_N}}': esc(derived.plain.ai.n_questions),
        '{{SHORT_WEEKS_INT}}': esc(sizingPrimary.total_weeks_int),
        '{{SHORT_BASE_1DP}}': esc(sizingPrimary.baseline_1dp),
        '{{SHORT_TARGET_1DP}}': esc(sizingPrimary.target_p1_1dp),
        '{{SHORT_REL_LIFT_INT}}': esc(sizingPrimary.rel_lift_pct_int),
        // Funnel
        '{{FUNNEL_PLATE_HTML}}': buildFunnelPlateHtml(claims, derived),
        '{{FUNNEL_RAIL_HTML}}': buildFunnelRailHtml(derived.funnel_stages, derived),
        '{{FUNNEL_MOBILE_BARS_HTML}}': buildFunnelMobileBarsHtml(derived),
        '{{FUNNEL_EXACT_TABLE_HTML}}': buildFunnelExactTableHtml(derived),
        '{{STAGE1_HEADING}}': esc(`All orders · ${claims.olist.c01_raw_orders.display}`),
        '{{STAGE1_ARIA}}': esc(`Step 1 of 5: All orders, ${claims.olist.c01_raw_orders.display}.`),
        '{{FUNNEL_DEFAULT_SAY}}': buildFunnelSayHtml(derived, 0),
        '{{FUNNEL_UNITS_PER_BEAD}}': esc(derived.funnel_stages[0].units_per_bead),
        '{{C01_RAW_ORDERS}}': esc(claims.olist.c01_raw_orders.display),
        '{{C02_EXCLUDED}}': esc(claims.olist.c02_delivered_orders.excluded_non_delivered_display),
        '{{C03_UNIQUE_BUYERS}}': esc(claims.olist.c03_unique_customers.display),
        '{{C04_ELIGIBLE}}': esc(claims.olist.c04_eligible_customers.display),
        '{{C04_EXCLUDED}}': esc(claims.olist.c04_eligible_customers.excluded_censored_display),
        '{{C05_REPEATERS}}': esc(claims.olist.c05_repeat_90d.repeaters_display),
        '{{C05_REPEAT_RATE}}': esc(claims.olist.c05_repeat_90d.rate_display),
        // Time windows
        '{{TW_DEFAULT_SAY}}': `Within <b>90 days</b> counted from delivery, about <b>${esc(derived.plain.windows['90d_per_1k_int'])} in 1,000</b> buyers (${esc(win90.repeaters_display)} of ${esc(win90.n_display)}) bought again.`,
        '{{MEDIAN_90D_DAYS_INT}}': esc(derived.plain.windows.median_90d_days_int),
        '{{TW_ANCHOR_COMPARE_HTML}}': buildAnchorCompareHtml(win90, purch90, derived),
        '{{REPEAT_CHART_HTML}}': buildRepeatWindowChartHtml(claims.olist.c06_windows, derived),
        '{{REPEAT_TABLE_ROWS}}': buildRepeatTableRows(claims.olist),
        '{{C06_PURCHASE_90D}}': esc(claims.olist.c06_purchase_anchored.rate_display),
        '{{C06_PURCHASE_90D_NUM}}': esc(claims.olist.c06_purchase_anchored.repeaters_display),
        '{{C06_PURCHASE_90D_DEN}}': esc(claims.olist.c06_purchase_anchored.n_display),
        '{{C07_90D_N}}': esc(claims.olist.c07_timing.repeat_90d_n_display),
        '{{C07_90D_MEDIAN}}': esc(claims.olist.c07_timing.repeat_90d_median_days),
        '{{C07_90D_P25}}': esc(claims.olist.c07_timing.repeat_90d_p25_days),
        '{{C07_90D_P75}}': esc(claims.olist.c07_timing.repeat_90d_p75_days),
        '{{C07_ALL_N}}': esc(claims.olist.c07_timing.all_repeaters_n_display),
        '{{C07_ALL_MEDIAN}}': esc(claims.olist.c07_timing.all_repeaters_median_days),
        // Clues
        '{{OVERALL_LATE_IN_100}}': esc(derived.plain.clues.overall_late_in_100),
        '{{DELAY_DEFAULT_SAY}}': `Of orders that were <b>8+ days late</b>, about <b>${Math.round(d8Bucket.share_1_2_star_pct)} in 100</b> (${esc(d8Bucket.low_star_count_display)} of ${esc(d8Bucket.n_display)}) got 1–2 stars.`,
        '{{REVIEW_DEFAULT_SAY}}': `Buyers leaving <b>4–5 stars</b> bought again at <b>${esc(derived.plain.clues.review_45_pct_1dp)}</b> (${esc(rev45.repeaters_display)} of ${esc(rev45.n_display)}) within 90 days — about ${esc(derived.plain.clues.review_diff_pp_1dp)} points above 1–2 stars.`,
        '{{VALUE_DEFAULT_SAY}}': `Repeat buyers brought <b>${esc(derived.plain.clues.value_share_pct_1dp)}</b> of delivered sales (<b>${esc(revShare.repeat_order_value_display)}</b> of ${esc(revShare.total_delivered_order_value_display)}).`,
        '{{CATEGORY_DEFAULT_SAY}}': `<b>Fashion bags &amp; accessories</b> had the highest rate: <b>${esc(topCat.rate_1dp)}</b> (${esc(topCat.repeaters_display)} of ${esc(topCat.n_display)} buyers).`,
        '{{DELAY_CARD_CHART_HTML}}': buildDelayClueCardChartHtml(claims.olist.c11_delay_buckets),
        '{{REVIEW_CARD_CHART_HTML}}': buildReviewClueCardChartHtml(claims.olist.c12_review_repeat),
        '{{VALUE_CARD_CHART_HTML}}': buildValueClueCardChartHtml(claims.olist.c17_revenue_share, derived.plain.clues),
        '{{CATEGORY_CARD_CHART_HTML}}': buildCategoryClueCardChartHtml(catExt),
        '{{DOT_MATRIX_PANEL_HTML}}': buildDotMatrixPanelHtml(Number(derived.plain.hero_per_1k_int)),
        '{{CLUES_DELAY_RATIO_PLAIN}}': esc(derived.plain.clues.delay_ratio_int),
        '{{CLUES_VALUE_RATIO_PLAIN}}': esc(derived.plain.clues.value_ratio_1dp),
        '{{DELAY_TECH_ROWS}}': buildDelayTechnicalRows(claims.olist.c11_delay_buckets),
        '{{C12_45_RATE}}': esc(claims.olist.c12_review_repeat.stars_4_5.rate_display),
        '{{C12_45_CI}}': esc(claims.olist.c12_review_repeat.stars_4_5.ci_display),
        '{{C12_45_N}}': esc(claims.olist.c12_review_repeat.stars_4_5.n_display),
        '{{C12_3_RATE}}': esc(claims.olist.c12_review_repeat.stars_3.rate_display),
        '{{C12_3_N}}': esc(claims.olist.c12_review_repeat.stars_3.n_display),
        '{{C12_12_RATE}}': esc(claims.olist.c12_review_repeat.stars_1_2.rate_display),
        '{{C12_12_CI}}': esc(claims.olist.c12_review_repeat.stars_1_2.ci_display),
        '{{C12_12_N}}': esc(claims.olist.c12_review_repeat.stars_1_2.n_display),
        '{{CLUES_REVIEW_DIFF}}': esc(derived.clues_comparisons.review_45_vs_12_diff.display),
        '{{C17_BUYER_PCT}}': esc(claims.olist.c17_revenue_share.repeat_customers_pct_display),
        '{{C17_BUYER_N}}': esc(claims.olist.c17_revenue_share.repeat_customers_display),
        '{{C17_VALUE_PCT}}': esc(claims.olist.c17_revenue_share.repeat_value_share_display),
        '{{C17_VALUE_BRL}}': esc(claims.olist.c17_revenue_share.repeat_order_value_display),
        '{{C17_TOTAL_BRL}}': esc(claims.olist.c17_revenue_share.total_delivered_order_value_display),
        '{{C20_N}}': esc(c20.n_display),
        '{{C20_EVENTS}}': esc(c20.events_display),
        '{{C20_AUC}}': esc(c20.cv_5fold_oof_auc),
        '{{C20_LATE_OR}}': esc(c20.is_late.odds_ratio),
        '{{C20_LATE_CI}}': esc(c20.is_late.ci_display),
        '{{C20_LATE_P}}': esc(c20.is_late.p_value),
        '{{C20_REV_OR}}': esc(c20.z_review_score.odds_ratio),
        '{{C20_REV_CI}}': esc(c20.z_review_score.ci_display),
        '{{C20_REV_P}}': esc(c20.z_review_score.p_value),
        '{{C21_BASE_PCT_INT}}': esc(derived.plain.clues.buyer_share_pct_int),
        '{{C21_VAL_PCT_1DP}}': esc(derived.plain.clues.value_share_pct_1dp),
        '{{C21_VAL_RATIO_PLAIN}}': esc(`${(claims.olist.c17_revenue_share.repeat_value_share_pct / claims.olist.c17_revenue_share.repeat_customers_pct).toFixed(1)} times`),
        // Email example
        '{{AB_DEFAULT_SAY}}': `With <b>the men’s-products email</b>, <b>${esc(hillMens.rate_2dp)}</b> (${esc(hillMens.events_display)} of ${esc(hillMens.n_display)}) bought within two weeks — ${esc(derived.plain.ab.mens_mult)} no email.`,
        '{{HILLSTROM_CHART_HTML}}': buildHillstromChartHtml(claims.hillstrom),
        '{{C23_MENS_MULT}}': esc(derived.plain.ab.mens_mult),
        '{{C23_WOMENS_MULT}}': esc(derived.plain.ab.womens_mult),
        '{{C22_SRM_N}}': esc(claims.hillstrom.srm_n),
        '{{C22_SRM_P}}': esc(claims.hillstrom.srm_p),
        '{{C22_MAX_SMD}}': esc(claims.hillstrom.max_abs_smd),
        '{{C23_CTRL_RATE}}': esc(hillCtrl.rate_display),
        '{{C23_CTRL_N}}': esc(hillCtrl.n_display),
        '{{C23_CTRL_EVENTS}}': esc(hillCtrl.events_display),
        '{{C23_CTRL_SPEND_EXACT}}': esc(hillCtrl.mean_spend_exact),
        '{{C23_MENS_RATE}}': esc(hillMens.rate_display),
        '{{C23_MENS_N}}': esc(hillMens.n_display),
        '{{C23_MENS_EVENTS}}': esc(hillMens.events_display),
        '{{C23_MENS_DIFF}}': esc(hillMens.abs_diff_display),
        '{{C23_MENS_CI}}': esc(hillMens.diff_ci_display),
        '{{C23_MENS_HOLM}}': esc(hillMens.holm_p_display),
        '{{C23_MENS_SPEND_EXACT}}': esc(hillMens.mean_spend_exact),
        '{{C23_MENS_SPEND}}': esc(hillMens.incr_spend_per_1k),
        '{{C23_MENS_SPEND_CI}}': esc(hillMens.incr_spend_ci),
        '{{C23_MENS_BE}}': esc(hillMens.break_even_per_email),
        '{{C23_WOMENS_RATE}}': esc(hillWomens.rate_display),
        '{{C23_WOMENS_N}}': esc(hillWomens.n_display),
        '{{C23_WOMENS_EVENTS}}': esc(hillWomens.events_display),
        '{{C23_WOMENS_DIFF}}': esc(hillWomens.abs_diff_display),
        '{{C23_WOMENS_CI}}': esc(hillWomens.diff_ci_display),
        '{{C23_WOMENS_HOLM}}': esc(hillWomens.holm_p_display),
        '{{C23_WOMENS_SPEND_EXACT}}': esc(hillWomens.mean_spend_exact),
        '{{C23_WOMENS_SPEND}}': esc(hillWomens.incr_spend_per_1k),
        '{{C23_WOMENS_SPEND_CI}}': esc(hillWomens.incr_spend_ci),
        '{{C23_WOMENS_BE}}': esc(hillWomens.break_even_per_email),
        // Testing & power sizing
        '{{PEEK_DEFAULT_SAY}}': `Stop at the first “win” within <b>${esc(peek10.look)} checks</b> and about <b>${Math.round(peek10.fp_rate_pct)} in 100</b> (${esc(peek10.fp_rate_display)}) no-effect tests look like winners.`,
        '{{PWR_DEFAULT_SAY}}': `To spot a rise from ${esc(sizingPrimary.baseline_1dp)} to <b>${esc(sizingPrimary.target_p1_1dp)}</b> (${esc(sizingPrimary.rel_lift_pct_int)}% more repeat buyers), plan for about <b>${esc(sizingPrimary.total_weeks_int)} weeks</b> and <b>${esc(sizingPrimary.total_n_round)}</b> buyers.`,
        '{{TEST_LENGTH_CHART_HTML}}': buildTestLengthChartHtml(derived.plain.testing.sizing),
        '{{PEEKING_BARS_HTML}}': buildPeekingBarsHtml(claims.simulations, derived.plain.testing),
        '{{C25_SIM_RUNS}}': esc(claims.simulations.n_simulations),
        '{{C25_SIM_N_ARM}}': esc(claims.simulations.n_per_arm),
        '{{C25_SIM_LOOKS}}': esc(claims.simulations.n_looks),
        '{{C25_STEP_N}}': esc(claims.simulations.ladder_looks[0].cumulative_display),
        '{{C25_PEEK_RATE}}': esc(claims.simulations.peeking.fp_rate_display),
        '{{C25_PEEK_CI}}': esc(claims.simulations.peeking.ci_display),
        '{{C25_PEEK_RATIO}}': esc(derived.peeking_phrasing.peeking_vs_fixed_ratio.display),
        '{{C25_FIXED_RATE}}': esc(claims.simulations.fixed_horizon.fp_rate_display),
        '{{C25_FIXED_CI}}': esc(claims.simulations.fixed_horizon.ci_display),
        '{{C21_TOTAL_N_ROUND}}': esc(sizingPrimary.total_n_round),
        '{{C21_WEEKLY_TRAFFIC}}': esc(claims.olist.context_notes.c21_weekly_traffic),
        '{{C21_TOTAL_N}}': esc(claims.olist.context_notes.c21_total_n_05pp),
        '{{C21_ENROLL_WEEKS}}': esc(claims.olist.context_notes.c21_enrollment_weeks_05pp),
        '{{C21_FOLLOWUP_WEEKS}}': esc(claims.olist.context_notes.c21_followup_weeks_05pp),
        '{{C21_TOTAL_WEEKS}}': esc(claims.olist.context_notes.c21_total_weeks_05pp),
        '{{C21_90_WEEKS_EXACT}}': esc(exactSizing90.total_calendar_weeks),
        '{{C21_90_WEEKS_INT}}': esc(sizing90.total_weeks_int),
        // Ask the data
        '{{ASK_TABS_HTML}}': tabsHtml,
        '{{ASK_DEFAULT_Q}}': esc(firstEx.question),
        '{{ASK_DEFAULT_SQL}}': esc(formatSql(firstEx.sql)),
        '{{C26_AI_A_PCT}}': esc(claims.ai_eval.cond_a_pct),
        '{{C26_AI_A_CNT}}': esc(`${claims.ai_eval.cond_a_correct}/${claims.ai_eval.n_questions}`),
        '{{C26_AI_B_PCT}}': esc(claims.ai_eval.cond_b_pct),
        '{{C26_AI_B_CNT}}': esc(`${claims.ai_eval.cond_b_correct}/${claims.ai_eval.n_questions}`),
        '{{C26_AI_A_ONLY_CNT}}': esc(String(claims.ai_eval.cond_a_correct)),
        '{{C26_AI_B_ONLY_CNT}}': esc(String(claims.ai_eval.cond_b_correct)),
        '{{C26_MCNEMAR_EXACT}}': esc(claims.ai_eval.mcnemar_p_exact),
        // Methods & footer
        '{{C18_MIDNIGHT_ORDERS}}': esc(claims.olist.context_notes.c18_midnight_boundary_orders),
        '{{VERIF_PYTEST}}': esc(claims.verification.pytest_passed),
        '{{VERIF_RUNTIME}}': esc(claims.verification.pytest_runtime_s),
        '{{VERIF_SQL_PASS}}': esc(claims.verification.sql_quality_passed),
        '{{VERIF_SQL_TOTAL}}': esc(claims.verification.sql_quality_total),
        '{{VERIF_SQL_FAIL}}': esc(claims.verification.sql_quality_failed_itemless_raw),
        '{{VERIF_RECOMP}}': esc(`${claims.verification.recompute_matched}/${claims.verification.recompute_total}`),
        '{{AUTHOR_NAME}}': esc(config.author),
        '{{FOOTER_LINKS_HTML}}': buildFooterLinksHtml(config),
      };

      let out = html;
      for (const [k, v] of Object.entries(tokens)) {
        out = out.split(k).join(v);
      }
      return out;
    },
  };
}

function preloadAboveFoldFontsPlugin() {
  const TARGET_BASENAMES = [
    'newsreader-latin-opsz-normal',
    'ibm-plex-sans-latin-400-normal',
    'ibm-plex-sans-latin-500-normal',
    'jetbrains-mono-latin-wght-normal',
  ];
  return {
    name: 'preload-above-fold-fonts',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const indexHtml = bundle['index.html'];
      if (!indexHtml || indexHtml.type !== 'asset') return;
      const preloadLinks = Object.keys(bundle)
        .filter((fileName) => fileName.endsWith('.woff2') && TARGET_BASENAMES.some((base) => fileName.includes(base)))
        .sort()
        .map(
          (fileName) =>
            `    <link rel="preload" as="font" type="font/woff2" crossorigin href="/${fileName}" />`,
        )
        .join('\n');
      if (preloadLinks) {
        indexHtml.source = String(indexHtml.source).replace('</head>', `${preloadLinks}\n  </head>`);
      }
    },
  };
}

function localDevApiMiddlewarePlugin() {
  return {
    name: 'local-dev-api-llm',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/llm', async (req, res, next) => {
        try {
          const envPath = path.resolve(__dirname, '..', '.env');
          if (fs.existsSync(envPath)) {
            for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
              const idx = line.indexOf('=');
              if (idx > 0 && !line.trimStart().startsWith('#')) {
                const k = line.slice(0, idx).trim();
                const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
                if (!process.env[k]) process.env[k] = v;
              }
            }
          }
          const mod = await import('../api/llm.js');
          await mod.default(req, res);
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [injectClaimsHtmlPlugin(), preloadAboveFoldFontsPlugin(), localDevApiMiddlewarePlugin()],
  build: {
    target: 'es2022',
    cssMinify: true,
    minify: 'esbuild',
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        typeTest: path.resolve(__dirname, 'type-test/index.html'),
        typeTestMono: path.resolve(__dirname, 'type-test/mono/index.html'),
      },
    },
  },
});
