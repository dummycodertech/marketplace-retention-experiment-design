import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import {
  buildDelayCluesSvg,
  buildFooterLinksHtml,
  buildFunnelNoJsTableHtml,
  buildFunnelPlateHtml,
  buildFunnelRailHtml,
  buildFunnelStaticPanelsHtml,
  buildHeroFallbackSvg,
  buildHeroHorizonBtnsHtml,
  buildHillstromBarsSvg,
  buildHillstromCardsHtml,
  buildPeekingChartSvg,
  buildRepeatPer1kHtml,
  buildRepeatTableRows,
  buildRepeatWindowSvg,
  buildRevenueShareBarsHtml,
  buildReviewRepeatBarsHtml,
  esc,
} from './scripts/html_builders.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLAIMS_PATH = path.resolve(__dirname, 'src', 'data', 'claims.json');
const DERIVED_PATH = path.resolve(__dirname, 'src', 'data', 'derived.json');
const EXAMPLES_PATH = path.resolve(__dirname, 'src', 'data', 'examples.json');
const CONFIG_PATH = path.resolve(__dirname, 'src', 'config.json');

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

      const formatSql = (sql) =>
        sql
          .replace(/^SELECT \* FROM \(\n/, '')
          .replace(/\n\) AS _guarded_subq\nLIMIT \d+$/, '')
          .replace(/\s+(FROM|WHERE|ORDER BY|LIMIT)\s+/g, '\n$1 ');

      const tabsHtml = askPreview
        .map(
          (ex, i) =>
            `<button type="button" role="tab" aria-selected="${i === 0 ? 'true' : 'false'}" class="ex-tab ${i === 0 ? 'is-active' : ''}" data-ex-idx="${i}">${esc(ex.id)} · ${esc(ex.title)}</button>`,
        )
        .join('\n');

      const hillWomens = claims.hillstrom.all_arms[1];
      const hillMens = claims.hillstrom.all_arms[2];
      const minDelayN = Math.min(...claims.olist.c11_delay_buckets.map((b) => b.n));

      const tokens = {
        '{{C11_MIN_N}}': esc(minDelayN.toLocaleString('en-US')),
        '{{C25_STEP_N}}': esc(claims.simulations.ladder_looks[0].cumulative_display),
        '{{C01_RAW_ORDERS}}': esc(claims.olist.c01_raw_orders.display),
        '{{C02_DELIVERED_ORDERS}}': esc(claims.olist.c02_delivered_orders.display),
        '{{C02_EXCLUDED}}': esc(claims.olist.c02_delivered_orders.excluded_non_delivered_display),
        '{{C03_UNIQUE_BUYERS}}': esc(claims.olist.c03_unique_customers.display),
        '{{C03_REPEAT_ANY_PCT}}': esc(claims.olist.c03_unique_customers.repeat_customers_any_window_pct_display),
        '{{C04_ELIGIBLE}}': esc(claims.olist.c04_eligible_customers.display),
        '{{C04_EXCLUDED}}': esc(claims.olist.c04_eligible_customers.excluded_censored_display),
        '{{C05_REPEATERS}}': esc(claims.olist.c05_repeat_90d.repeaters_display),
        '{{C05_REPEAT_RATE}}': esc(claims.olist.c05_repeat_90d.rate_display),
        '{{C05_DOTS_IN_1K}}': esc(claims.olist.c05_repeat_90d.dots_in_thousand),
        '{{C05_CENSORED_90D}}': esc(claims.olist.c06_windows[2].censored_display),
        '{{HERO_PER_1K_PHRASE}}': esc(derived.per_1k_rates['90d'].phrase_int),
        '{{HERO_HORIZON_BTNS_HTML}}': buildHeroHorizonBtnsHtml(claims.olist.c06_windows),
        '{{HERO_FALLBACK_SVG}}': buildHeroFallbackSvg(claims.olist.c05_repeat_90d.rate_pct / 100),
        '{{FUNNEL_PLATE_HTML}}': buildFunnelPlateHtml(claims, derived),
        '{{FUNNEL_RAIL_HTML}}': buildFunnelRailHtml(derived.funnel_stages),
        '{{FUNNEL_STATIC_PANELS_HTML}}': buildFunnelStaticPanelsHtml(claims, derived),
        '{{FUNNEL_NOJS_TABLE_HTML}}': buildFunnelNoJsTableHtml(derived),
        '{{STAGE1_HEADING}}': esc(
          `${derived.funnel_stages[0].count_display} ${derived.funnel_stages[0].short_title.charAt(0).toLowerCase()}${derived.funnel_stages[0].short_title.slice(1)}`,
        ),
        '{{STAGE1_ARIA}}': esc(
          `Stage 1 of 5: ${derived.funnel_stages[0].count_display} ${derived.funnel_stages[0].short_title.toLowerCase()}. ${derived.funnel_stages[0].caption}`,
        ),
        '{{STAGE1_SCALE_NOTE}}': esc(derived.funnel_stages[0].scale_note),
        '{{STAGE1_CAPTION}}': esc(derived.funnel_stages[0].caption),
        '{{C06_30D}}': esc(claims.olist.c06_windows[0].rate_display),
        '{{C06_60D}}': esc(claims.olist.c06_windows[1].rate_display),
        '{{C06_90D}}': esc(claims.olist.c06_windows[2].rate_display),
        '{{C06_180D}}': esc(claims.olist.c06_windows[3].rate_display),
        '{{C06_180D_N}}': esc(claims.olist.c06_windows[3].n_display),
        '{{C06_PURCHASE_90D}}': esc(claims.olist.c06_purchase_anchored.rate_display),
        '{{C06_PURCHASE_90D_SHORT}}': esc(claims.olist.c06_purchase_anchored.rate_short_display),
        '{{C06_PURCHASE_90D_NUM}}': esc(claims.olist.c06_purchase_anchored.repeaters_display),
        '{{C06_PURCHASE_90D_DEN}}': esc(claims.olist.c06_purchase_anchored.n_display),
        '{{C06_PURCHASE_1K}}': esc(derived.per_1k_rates['90d_purchase'].phrase),
        '{{C07_90D_N}}': esc(claims.olist.c07_timing.repeat_90d_n_display),
        '{{C07_90D_MEDIAN}}': esc(claims.olist.c07_timing.repeat_90d_median_days),
        '{{C07_90D_P25}}': esc(claims.olist.c07_timing.repeat_90d_p25_days),
        '{{C07_90D_P75}}': esc(claims.olist.c07_timing.repeat_90d_p75_days),
        '{{C07_ALL_N}}': esc(claims.olist.c07_timing.all_repeaters_n_display),
        '{{C07_ALL_MEDIAN}}': esc(claims.olist.c07_timing.all_repeaters_median_days),
        '{{C07_ALL_P25}}': esc(claims.olist.c07_timing.all_repeaters_p25_days),
        '{{C07_ALL_P75}}': esc(claims.olist.c07_timing.all_repeaters_p75_days),
        '{{REPEAT_PER_1K_HTML}}': buildRepeatPer1kHtml(claims, derived),
        '{{REPEAT_WINDOW_SVG}}': buildRepeatWindowSvg(claims.olist.c06_windows),
        '{{REPEAT_TABLE_ROWS}}': buildRepeatTableRows(claims.olist),
        '{{C11_EARLY_BAD_PCT}}': esc(earlyBucket.share_1_2_star_display),
        '{{C11_LATE8_BAD_PCT}}': esc(d8Bucket.share_1_2_star_display),
        '{{CLUES_DELAY_RATIO}}': esc(derived.clues_comparisons.delay_8plus_vs_early_ratio.display),
        '{{CLUES_REVIEW_DIFF}}': esc(derived.clues_comparisons.review_45_vs_12_diff.display),
        '{{CLUES_VALUE_RATIO}}': esc(derived.clues_comparisons.value_share_vs_buyer_share_ratio.display),
        '{{C12_45_RATE}}': esc(claims.olist.c12_review_repeat.stars_4_5.rate_display),
        '{{C12_12_RATE}}': esc(claims.olist.c12_review_repeat.stars_1_2.rate_display),
        '{{C17_BUYER_PCT}}': esc(claims.olist.c17_revenue_share.repeat_customers_pct_display),
        '{{C17_VALUE_PCT}}': esc(claims.olist.c17_revenue_share.repeat_value_share_display),
        '{{C17_TOTAL_BRL}}': esc(claims.olist.c17_revenue_share.total_delivered_order_value_display),
        '{{DELAY_CLUES_SVG}}': buildDelayCluesSvg(claims.olist.c11_delay_buckets),
        '{{REVIEW_REPEAT_HTML}}': buildReviewRepeatBarsHtml(claims.olist.c12_review_repeat),
        '{{REVENUE_SHARE_HTML}}': buildRevenueShareBarsHtml(claims.olist.c17_revenue_share),
        '{{C13_COOL_STUFF_PCT}}': esc(claims.olist.context_notes.c13_cool_stuff_pct),
        '{{C18_MIDNIGHT_ORDERS}}': esc(claims.olist.context_notes.c18_midnight_boundary_orders),
        '{{C21_WEEKLY_TRAFFIC}}': esc(claims.olist.context_notes.c21_weekly_traffic),
        '{{C21_TOTAL_N}}': esc(claims.olist.context_notes.c21_total_n_05pp),
        '{{C21_ENROLL_WEEKS}}': esc(claims.olist.context_notes.c21_enrollment_weeks_05pp),
        '{{C21_FOLLOWUP_WEEKS}}': esc(claims.olist.context_notes.c21_followup_weeks_05pp),
        '{{C21_TOTAL_WEEKS}}': esc(claims.olist.context_notes.c21_total_weeks_05pp),
        '{{C22_SRM_N}}': esc(claims.hillstrom.srm_n),
        '{{C22_SRM_P}}': esc(claims.hillstrom.srm_p),
        '{{C22_MAX_SMD}}': esc(claims.hillstrom.max_abs_smd),
        '{{C23_CTRL_RATE}}': esc(claims.hillstrom.all_arms[0].rate_display),
        '{{C23_WOMENS_RATE}}': esc(hillWomens.rate_display),
        '{{C23_WOMENS_DIFF}}': esc(hillWomens.abs_diff_display),
        '{{C23_WOMENS_CI}}': esc(hillWomens.diff_ci_display),
        '{{C23_WOMENS_HOLM}}': esc(hillWomens.holm_p_display),
        '{{C23_WOMENS_MULT}}': esc(derived.ab_multiples.womens_vs_control.display),
        '{{C23_WOMENS_SPEND}}': esc(hillWomens.incr_spend_per_1k),
        '{{C23_WOMENS_SPEND_CI}}': esc(hillWomens.incr_spend_ci),
        '{{C23_WOMENS_BE}}': esc(hillWomens.break_even_per_email),
        '{{C23_MENS_RATE}}': esc(hillMens.rate_display),
        '{{C23_MENS_DIFF}}': esc(hillMens.abs_diff_display),
        '{{C23_MENS_CI}}': esc(hillMens.diff_ci_display),
        '{{C23_MENS_HOLM}}': esc(hillMens.holm_p_display),
        '{{C23_MENS_MULT}}': esc(derived.ab_multiples.mens_vs_control.display),
        '{{C23_MENS_SPEND}}': esc(hillMens.incr_spend_per_1k),
        '{{C23_MENS_SPEND_CI}}': esc(hillMens.incr_spend_ci),
        '{{C23_MENS_BE}}': esc(hillMens.break_even_per_email),
        '{{HILLSTROM_BARS_SVG}}': buildHillstromBarsSvg(claims.hillstrom, derived.ab_multiples),
        '{{HILLSTROM_CARDS_HTML}}': buildHillstromCardsHtml(claims.hillstrom, derived.ab_multiples),
        '{{C25_SIM_RUNS}}': esc(claims.simulations.n_simulations),
        '{{C25_SIM_N_ARM}}': esc(claims.simulations.n_per_arm),
        '{{C25_SIM_LOOKS}}': esc(claims.simulations.n_looks),
        '{{C25_PEEK_RATE}}': esc(claims.simulations.peeking.fp_rate_display),
        '{{C25_PEEK_CI}}': esc(claims.simulations.peeking.ci_display),
        '{{C25_PEEK_RATIO}}': esc(derived.peeking_phrasing.peeking_vs_fixed_ratio.display),
        '{{C25_PEEK_1_IN_N}}': esc(derived.peeking_phrasing.peeking_one_in_n.display),
        '{{C25_FIXED_RATE}}': esc(claims.simulations.fixed_horizon.fp_rate_display),
        '{{C25_FIXED_CI}}': esc(claims.simulations.fixed_horizon.ci_display),
        '{{PEEKING_CHART_SVG}}': buildPeekingChartSvg(claims.simulations),
        '{{C26_AI_A_PCT}}': esc(claims.ai_eval.cond_a_pct),
        '{{C26_AI_A_CNT}}': esc(`${claims.ai_eval.cond_a_correct}/${claims.ai_eval.n_questions}`),
        '{{C26_AI_B_PCT}}': esc(claims.ai_eval.cond_b_pct),
        '{{C26_AI_B_CNT}}': esc(`${claims.ai_eval.cond_b_correct}/${claims.ai_eval.n_questions}`),
        '{{C26_MCNEMAR_P}}': esc(claims.ai_eval.mcnemar_p_2dp),
        '{{C26_MCNEMAR_EXACT}}': esc(claims.ai_eval.mcnemar_p_exact),
        '{{ASK_TABS_HTML}}': tabsHtml,
        '{{ASK_DEFAULT_BADGE}}': esc('Pre-computed example. Not a live model call.'),
        '{{ASK_DEFAULT_Q}}': esc(firstEx.question),
        '{{ASK_DEFAULT_SQL}}': esc(formatSql(firstEx.sql)),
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
          // Load repo-root .env only inside local dev Node process (never bundled into client)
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
