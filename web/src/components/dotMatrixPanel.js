/**
 * Sticky 1,000-dot SVG side panel (>= 1200px).
 * Always matches a chart that is CURRENTLY visible on screen.
 * - Never displays values from a chart that is off screen.
 * - When a chart scrolls into view, shows that chart's current selection.
 * - When the visitor clicks/taps/focuses a chart or bar, locks onto that chart
 *   while it remains visibly on screen.
 * - Fades out for sales share, email spend, Next steps, Ask the data, Methods, and footer.
 * All counts derive directly from claims.json and derived.json.
 */

const FRIENDLY_CAT = {
  fashion_bags_accessories: 'fashion bags & accessories',
  furniture_living_room: 'furniture (living room)',
  computers_accessories: 'computers & accessories',
  cool_stuff: 'cool stuff',
};

const FRIENDLY_DELAY = {
  early: 'early',
  'on time': 'on time',
  '1-3 days late': '1–3 days late',
  '4-7 days late': '4–7 days late',
  '8+ days late': '8+ days late',
};

const R_UNLIT = '1.95';
const R_LIT = '2.9';
const R_TARGET = '2.8';
const COL_UNLIT = '#666158';
const COL_LIT = '#FF4426';
const COL_PICK = '#E5FF3B';
const COL_BG = '#111214';

// Ordered list of trackable zones/charts from top to bottom of the page
const CHART_DEFS = [
  { id: 'hero', elId: 'hero', group: 'overview' },
  { id: 'short-version', elId: 'short-version', group: 'overview' },
  { id: 'funnel', elId: 'funnel', group: 'overview' },
  { id: 'tw-main', elId: 'tw-chart-card', group: 'windows' },
  { id: 'tw-anchor', elId: 'tw-anchor-card', group: 'windows' },
  { id: 'clue-delay', sel: '[data-clue-card="delay"]', group: 'clues' },
  { id: 'clue-review', sel: '[data-clue-card="review"]', group: 'clues' },
  { id: 'clue-value', sel: '[data-clue-card="value"]', group: 'clues' },
  { id: 'clue-category', sel: '[data-clue-card="category"]', group: 'clues' },
  { id: 'ab', elId: 'ab-chart-panel', group: 'ab' },
  { id: 'peeking', elId: 'peeking-ladder', group: 'peeking' },
  { id: 'test-length', elId: 'test-length-chart', group: 'test-length' },
  { id: 'next-steps', elId: 'next-steps', group: 'hide' },
  { id: 'ask-the-data', elId: 'ask-the-data', group: 'hide' },
  { id: 'methods', elId: 'methods', group: 'hide' },
  { id: 'footer', elId: 'site-footer', group: 'hide' },
];

export function createDotMatrixPanel(claims) {
  const panel = document.getElementById('dot-matrix-panel');
  const svg = document.getElementById('dot-matrix-svg');
  const titleEl = document.getElementById('dot-panel-title');
  const capEl = document.getElementById('dot-panel-caption');
  if (!panel || !svg || !titleEl || !capEl) {
    return { setState: () => {}, refreshFromScroll: () => {} };
  }

  const dots = Array.from(svg.querySelectorAll('circle[data-dot-idx]'));
  const base90Per1k = Math.round((claims.olist.c05_repeat_90d.repeaters / claims.olist.c05_repeat_90d.n) * 1000);
  const windowsByDays = new Map(claims.olist.c06_windows.map((w) => [w.window_days, w]));
  const purch = claims.olist.c06_purchase_anchored;
  const delayBuckets = claims.olist.c11_delay_buckets;
  const revBands = [
    { lbl: '1–2 stars', data: claims.olist.c12_review_repeat.stars_1_2 },
    { lbl: '3 stars', data: claims.olist.c12_review_repeat.stars_3 },
    { lbl: '4–5 stars', data: claims.olist.c12_review_repeat.stars_4_5 },
  ];
  const catItems = claims.olist.c13_category_extremes.items;
  const abArms = [
    { lbl: 'no email', data: claims.hillstrom.all_arms[0] },
    { lbl: 'women’s email', data: claims.hillstrom.all_arms[1] },
    { lbl: 'men’s email', data: claims.hillstrom.all_arms[2] },
  ];

  const getOuter = (el) =>
    el?.parentElement?.classList?.contains('pin-spacer')
      ? el.parentElement
      : el?.querySelector?.('.pin-spacer')?.parentElement || el;

  const getDefEl = (def) => (def.elId ? document.getElementById(def.elId) : document.querySelector(def.sel));

  const visibilityOf = (def) => {
    const el = getDefEl(def);
    if (!el) return { visible: false, px: 0, frac: 0, distCenter: Infinity };
    const r = getOuter(el).getBoundingClientRect();
    const vh = window.innerHeight || 900;
    const visTop = Math.max(0, r.top);
    const visBot = Math.min(vh, r.bottom);
    const px = Math.max(0, visBot - visTop);
    const frac = r.height > 0 ? px / r.height : 0;
    const center = (visTop + visBot) * 0.5;
    const distCenter = Math.abs(center - vh * 0.44);
    // Count a chart as meaningfully on screen if at least 20% of it (or >= 90px) is inside the viewport
    const visible = px > 0 && (frac >= 0.2 || px >= 90);
    return { visible, px, frac, distCenter };
  };

  // Current selection stored per chart (never overwritten blindly by off-screen interactions)
  const state = {
    activeChart: 'hero',
    lastUserChart: null,
    twDays: 90,
    twAnchor: 'purchase',
    delayIdx: delayBuckets.length - 1,
    reviewIdx: 2,
    categoryIdx: 0,
    abMetric: 'rate',
    abIdx: 2,
    peekLook: 10,
    pwrPower: 80,
    pwrMde: 0.5,
  };

  let lastKey = '';

  const applyDots = (orangeCount, yellowCount = 0) => {
    const o = Math.max(0, Math.min(1000, Math.round(orangeCount)));
    const yEnd = Math.max(o, Math.min(1000, o + Math.round(yellowCount)));
    for (let i = 0; i < dots.length; i += 1) {
      const c = dots[i];
      if (i < o) {
        c.setAttribute('r', R_LIT);
        c.setAttribute('fill', COL_LIT);
        c.setAttribute('stroke', 'none');
        c.setAttribute('stroke-width', '0');
      } else if (i < yEnd) {
        c.setAttribute('r', R_TARGET);
        c.setAttribute('fill', COL_BG);
        c.setAttribute('stroke', COL_PICK);
        c.setAttribute('stroke-width', '1.4');
      } else {
        c.setAttribute('r', R_UNLIT);
        c.setAttribute('fill', COL_UNLIT);
        c.setAttribute('stroke', 'none');
        c.setAttribute('stroke-width', '0');
      }
    }
  };

  const viewForChart = (chartId) => {
    if (chartId === 'hero' || chartId === 'short-version' || chartId === 'funnel') {
      return {
        hidden: false,
        title: 'Out of 1,000 buyers',
        orange: base90Per1k,
        yellow: 0,
        caption: `1 dot = 1 buyer. <b>${base90Per1k}</b> of 1,000 bought again within 90 days.`,
        aria: `${base90Per1k} orange dots out of 1,000 buyers`,
      };
    }
    if (chartId === 'tw-main') {
      const w = windowsByDays.get(state.twDays) || windowsByDays.get(90);
      const lit = Math.round((w.repeaters / w.n) * 1000);
      return {
        hidden: false,
        title: 'Out of 1,000 buyers',
        orange: lit,
        yellow: 0,
        caption: `1 dot = 1 buyer. <b>${lit}</b> of 1,000 bought again within ${w.window_days} days.`,
        aria: `${lit} orange dots out of 1,000 buyers within ${w.window_days} days`,
      };
    }
    if (chartId === 'tw-anchor') {
      const src = state.twAnchor === 'purchase' ? purch : windowsByDays.get(90);
      const lit = Math.round((src.repeaters / src.n) * 1000);
      const lbl = state.twAnchor === 'purchase' ? '90 days from purchase' : '90 days from delivery';
      return {
        hidden: false,
        title: 'Out of 1,000 buyers',
        orange: lit,
        yellow: 0,
        caption: `1 dot = 1 buyer. <b>${lit}</b> of 1,000 bought again (${lbl}).`,
        aria: `${lit} orange dots out of 1,000 buyers for ${lbl}`,
      };
    }
    if (chartId === 'clue-delay') {
      const d = delayBuckets[state.delayIdx] || delayBuckets[delayBuckets.length - 1];
      const lit = Math.round(d.share_1_2_star_pct * 10);
      const name = FRIENDLY_DELAY[d.bucket] || d.bucket;
      return {
        hidden: false,
        title: 'Out of 1,000 orders',
        orange: lit,
        yellow: 0,
        caption: `1 dot = 1 order. <b>${lit}</b> of 1,000 got 1–2 stars (${name}).`,
        aria: `${lit} orange dots out of 1,000 orders rated 1–2 stars (${name})`,
      };
    }
    if (chartId === 'clue-review') {
      const b = revBands[state.reviewIdx] || revBands[2];
      const lit = Math.round(b.data.rate_pct * 10);
      return {
        hidden: false,
        title: 'Out of 1,000 buyers',
        orange: lit,
        yellow: 0,
        caption: `1 dot = 1 buyer. <b>${lit}</b> of 1,000 bought again (${b.lbl}).`,
        aria: `${lit} orange dots out of 1,000 buyers for ${b.lbl}`,
      };
    }
    if (chartId === 'clue-category') {
      const cat = catItems[state.categoryIdx] || catItems[0];
      const lit = Math.round(cat.rate_pct * 10);
      const name = FRIENDLY_CAT[cat.category] || cat.label.toLowerCase();
      return {
        hidden: false,
        title: 'Out of 1,000 buyers',
        orange: lit,
        yellow: 0,
        caption: `1 dot = 1 buyer. <b>${lit}</b> of 1,000 bought again (${name}).`,
        aria: `${lit} orange dots out of 1,000 buyers for ${name}`,
      };
    }
    if (chartId === 'clue-value') {
      return { hidden: true };
    }
    if (chartId === 'ab') {
      if (state.abMetric === 'spend') return { hidden: true };
      const arm = abArms[state.abIdx] || abArms[2];
      const lit = Math.round(arm.data.rate_pct * 10);
      return {
        hidden: false,
        title: 'Out of 1,000 customers',
        orange: lit,
        yellow: 0,
        caption: `1 dot = 1 customer. <b>${lit}</b> of 1,000 bought in two weeks (${arm.lbl}).`,
        aria: `${lit} orange dots out of 1,000 customers (${arm.lbl})`,
      };
    }
    if (chartId === 'peeking') {
      const fx = claims.simulations.fixed_horizon;
      const lit =
        state.peekLook === 0
          ? Math.round(fx.fp_rate_pct * 10)
          : Math.round(claims.simulations.ladder_looks[state.peekLook - 1].fp_rate_pct * 10);
      const lbl =
        state.peekLook === 0
          ? 'checking once at the end'
          : state.peekLook === 1
            ? '1 check'
            : `within ${state.peekLook} checks`;
      return {
        hidden: false,
        title: 'Out of 1,000 no-effect tests',
        orange: lit,
        yellow: 0,
        caption: `1 dot = 1 simulated test. <b>${lit}</b> of 1,000 gave a false win (${lbl}).`,
        aria: `${lit} orange dots out of 1,000 no-effect tests falsely flagged`,
      };
    }
    if (chartId === 'test-length') {
      const sc = claims.olist.c21_sizing_scenarios.find(
        (r) => r.power_pct === state.pwrPower && Math.abs(r.mde_abs_pp - state.pwrMde) < 0.01,
      );
      const target1k = sc ? Math.round(Number(String(sc.target_p1_pct).replace('%', '')) * 10) : base90Per1k + 5;
      const extra = Math.max(0, target1k - base90Per1k);
      return {
        hidden: false,
        title: 'Out of 1,000 buyers',
        orange: base90Per1k,
        yellow: extra,
        caption: `1 dot = 1 buyer. <b>${base90Per1k}</b> baseline (orange) + <b>${extra}</b> extra target buyers (yellow outline).`,
        aria: `${base90Per1k} orange baseline dots plus ${extra} yellow-outlined target dots out of 1,000 buyers`,
      };
    }
    return { hidden: true };
  };

  const render = () => {
    const view = viewForChart(state.activeChart);
    const key = view.hidden ? 'HIDDEN' : `${state.activeChart}|${view.title}|${view.orange}|${view.yellow}|${view.caption}`;
    if (key === lastKey) return;
    lastKey = key;

    panel.classList.toggle('is-hidden', Boolean(view.hidden));
    panel.setAttribute('aria-hidden', view.hidden ? 'true' : 'false');
    if (view.hidden) return;

    titleEl.textContent = view.title;
    capEl.innerHTML = view.caption;
    svg.setAttribute('aria-label', view.aria);
    applyDots(view.orange, view.yellow);
  };

  const pickBestChartOnScreen = () => {
    const statuses = CHART_DEFS.map((def) => ({ def, ...visibilityOf(def) }));
    const visible = statuses.filter((s) => s.visible);
    if (!visible.length) return 'hero';

    // 1. If the chart the visitor explicitly tapped/focused is STILL meaningfully on screen, honor it
    if (state.lastUserChart) {
      const hit = visible.find((s) => s.def.id === state.lastUserChart);
      if (hit && hit.frac >= 0.35) {
        return hit.def.id;
      }
      // Scrolled off screen: clear the sticky user pick so we never show an off-screen chart!
      state.lastUserChart = null;
    }

    // 2. Otherwise pick the visible chart closest to the viewport reading zone (44% height),
    //    preferring interactive dot-charts over generic hide bands only if they actually occupy the focal zone.
    //    For side-by-side pairs (Clues row 1: delay/review, row 2: value/category), DOM order prefers delay & category
    //    on natural scroll so the user never sees sales-share fade out before reading row 2.
    const score = (s) => {
      // Strongly prefer charts covering the focal probe line (44% vh)
      const el = getDefEl(s.def);
      const r = getOuter(el).getBoundingClientRect();
      const probeY = (window.innerHeight || 900) * 0.44;
      const containsProbe = r.top <= probeY && r.bottom >= probeY;
      // Tie-break: avoid fading out on clue-value unless explicitly clicked/focused
      const valuePenalty = s.def.id === 'clue-value' ? 1000 : 0;
      const probeBonus = containsProbe ? -500 : 0;
      return probeBonus + s.distCenter + valuePenalty;
    };

    // Prioritize concrete interactive charts if one clearly covers the focal line alongside its parent hide band
    const nonOverview = visible.filter((s) => s.def.id !== 'short-version');
    const pool = nonOverview.length ? nonOverview : visible;
    pool.sort((a, b) => score(a) - score(b));
    return pool[0].def.id;
  };

  const refreshFromScroll = () => {
    const nextChart = pickBestChartOnScreen();
    if (nextChart !== state.activeChart) {
      state.activeChart = nextChart;
      render();
    }
  };

  const setState = (patch, { focusChart = null } = {}) => {
    Object.assign(state, patch);
    if (focusChart) {
      const def = CHART_DEFS.find((d) => d.id === focusChart);
      if (def && visibilityOf(def).visible) {
        state.lastUserChart = focusChart;
        state.activeChart = focusChart;
      }
    }
    render();
  };

  window.addEventListener('scroll', refreshFromScroll, { passive: true });
  window.addEventListener('resize', refreshFromScroll);

  refreshFromScroll();
  render();

  return { setState, refreshFromScroll };
}
