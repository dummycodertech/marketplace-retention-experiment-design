/**
 * Unified click / tap / keyboard interactions for:
 * - Time windows (30 / 60 / 90 / 180 days from delivery) + separate 90d delivery-vs-purchase block
 * - Four Clues cards (5 delay groups, 3 review bands, 2 buyer/sales share rows, 4 category rows)
 * - Email example (Purchase rate vs Spend per customer toggle + 3 arm rows)
 *
 * Syncs with the sticky 1,000-dot side panel on >= 1200px viewports.
 * Zero causal wording. All values read from claims.json and derived.json.
 */

const DELAY_PLAIN_TEXT = {
  early: 'early',
  'on time': 'on time',
  '1-3 days late': '1–3 days late',
  '4-7 days late': '4–7 days late',
  '8+ days late': '8+ days late',
};

const FRIENDLY_CAT_NAME = {
  fashion_bags_accessories: 'Fashion bags & accessories',
  furniture_living_room: 'Furniture (living room)',
  computers_accessories: 'Computers & accessories',
  cool_stuff: 'Cool stuff',
};

function bindArrowNav(container, selector) {
  if (!container) return;
  container.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp' && ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
    const btns = Array.from(container.querySelectorAll(selector));
    const idx = btns.indexOf(document.activeElement);
    if (idx === -1 || !btns.length) return;
    ev.preventDefault();
    const delta = ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : -1;
    const next = btns[(idx + delta + btns.length) % btns.length];
    next.focus();
    next.click();
  });
}

function initTimeWindows(claims, derived, dotPanel) {
  const sayEl = document.getElementById('tw-say');
  const card = document.getElementById('tw-chart-card');
  const anchorSay = document.getElementById('tw-anchor-say');
  const anchorCard = document.getElementById('tw-anchor-card');
  const windowsByDays = new Map(claims.olist.c06_windows.map((w) => [w.window_days, w]));
  const purch = claims.olist.c06_purchase_anchored;

  if (card && sayEl) {
    const rows = Array.from(card.querySelectorAll('[data-window-days]'));
    const drawWindow = (days, userTriggered = false) => {
      rows.forEach((btn) => {
        btn.setAttribute('aria-current', Number(btn.getAttribute('data-window-days')) === days ? 'true' : 'false');
      });
      const w = windowsByDays.get(days);
      if (!w) return;
      const per1k = derived.plain.windows[`${days}d_per_1k_int`];
      sayEl.innerHTML = `Within <b>${days} days</b> counted from delivery, about <b>${per1k} in 1,000</b> buyers (${w.repeaters_display} of ${w.n_display}) bought again.`;
      dotPanel?.setState({ twDays: days }, userTriggered ? { focusChart: 'tw-main' } : undefined);
    };
    rows.forEach((btn) => {
      btn.addEventListener('click', () => drawWindow(Number(btn.getAttribute('data-window-days')) || 90, true));
    });
    bindArrowNav(card, '[data-window-days]');
    drawWindow(90, false);
  }

  if (anchorCard && anchorSay) {
    const cmpBtns = Array.from(anchorCard.querySelectorAll('[data-tw-compare]'));
    const win90 = windowsByDays.get(90);
    const drawCompare = (anchor, userTriggered = false) => {
      cmpBtns.forEach((btn) => {
        btn.setAttribute('aria-current', btn.getAttribute('data-tw-compare') === anchor ? 'true' : 'false');
      });
      if (anchor === 'purchase') {
        anchorSay.innerHTML = `Counted from <b>purchase</b>, 90-day repeat looks higher at <b>${derived.plain.windows['90d_purchase_pct_1dp']}</b> (${purch.repeaters_display} of ${purch.n_display}) because orders placed before delivery get counted.`;
      } else {
        anchorSay.innerHTML = `Counted from <b>delivery</b>, 90-day repeat is <b>${derived.plain.windows['90d_pct_1dp']}</b> (${win90.repeaters_display} of ${win90.n_display}) — only second orders placed after the first package arrived count.`;
      }
      dotPanel?.setState({ twAnchor: anchor }, userTriggered ? { focusChart: 'tw-anchor' } : undefined);
    };
    cmpBtns.forEach((btn) => {
      btn.addEventListener('click', () => drawCompare(btn.getAttribute('data-tw-compare'), true));
    });
    bindArrowNav(anchorCard, '[data-tw-compare]');
    drawCompare('purchase', false);
  }
}

function initCluesCards(claims, derived, dotPanel) {
  // Card focus tracking so side 1,000-dot panel mirrors whichever visible clue card the visitor picks
  const clueCards = Array.from(document.querySelectorAll('[data-clue-card]'));
  clueCards.forEach((cardEl) => {
    const key = cardEl.getAttribute('data-clue-card');
    cardEl.addEventListener('click', () => dotPanel?.setState({}, { focusChart: `clue-${key}` }));
    cardEl.addEventListener('focusin', () => dotPanel?.setState({}, { focusChart: `clue-${key}` }));
  });

  // Card 1: ALL 5 delay groups
  const delayChart = document.getElementById('clue-delay-chart');
  const delaySay = document.getElementById('clue-delay-say');
  if (delayChart && delaySay) {
    const buckets = claims.olist.c11_delay_buckets;
    const rows = Array.from(delayChart.querySelectorAll('[data-delay-idx]'));
    const drawDelay = (idx, userTriggered = false) => {
      const b = buckets[idx];
      if (!b) return;
      rows.forEach((r, i) => r.setAttribute('aria-current', i === idx ? 'true' : 'false'));
      const label = DELAY_PLAIN_TEXT[b.bucket] || b.bucket;
      const pctInt = Math.round(b.share_1_2_star_pct);
      delaySay.innerHTML = `Of orders that were <b>${label}</b>, about <b>${pctInt} in 100</b> (${b.low_star_count_display} of ${b.n_display}) got 1–2 stars. Average score: <b>${b.mean_review_score}</b>.`;
      dotPanel?.setState({ delayIdx: idx }, userTriggered ? { focusChart: 'clue-delay' } : undefined);
    };
    rows.forEach((r) => {
      r.addEventListener('click', () => drawDelay(Number(r.getAttribute('data-delay-idx')), true));
    });
    bindArrowNav(delayChart, '[data-delay-idx]');
    drawDelay(buckets.length - 1, false);
  }

  // Card 2: First-order rating vs 90-day repeat buying (3 bands)
  const reviewChart = document.getElementById('clue-review-chart');
  const reviewSay = document.getElementById('clue-review-say');
  if (reviewChart && reviewSay) {
    const rev = claims.olist.c12_review_repeat;
    const bands = [
      { key: '1–2', data: rev.stars_1_2 },
      { key: '3', data: rev.stars_3 },
      { key: '4–5', data: rev.stars_4_5 },
    ];
    const diff1dp = derived.plain.clues.review_diff_pp_1dp;
    const rows = Array.from(reviewChart.querySelectorAll('[data-review-idx]'));
    const drawRev = (idx, userTriggered = false) => {
      const b = bands[idx];
      if (!b) return;
      rows.forEach((r, i) => r.setAttribute('aria-current', i === idx ? 'true' : 'false'));
      const rate1dp = `${b.data.rate_pct.toFixed(1)}%`;
      if (idx === 0) {
        reviewSay.innerHTML = `Buyers leaving <b>1–2 stars</b> bought again at <b>${rate1dp}</b> (${b.data.repeaters_display} of ${b.data.n_display}) within 90 days — about ${diff1dp} points below 4–5 stars.`;
      } else if (idx === 1) {
        reviewSay.innerHTML = `Buyers leaving <b>3 stars</b> bought again at <b>${rate1dp}</b> (${b.data.repeaters_display} of ${b.data.n_display}) within 90 days — between the 1–2 and 4–5 star groups.`;
      } else {
        reviewSay.innerHTML = `Buyers leaving <b>4–5 stars</b> bought again at <b>${rate1dp}</b> (${b.data.repeaters_display} of ${b.data.n_display}) within 90 days — about ${diff1dp} points above 1–2 stars.`;
      }
      dotPanel?.setState({ reviewIdx: idx }, userTriggered ? { focusChart: 'clue-review' } : undefined);
    };
    rows.forEach((r) => {
      r.addEventListener('click', () => drawRev(Number(r.getAttribute('data-review-idx')), true));
    });
    bindArrowNav(reviewChart, '[data-review-idx]');
    drawRev(2, false);
  }

  // Card 3: Repeat buyer share vs order value share (fades dot panel out!)
  const valChart = document.getElementById('clue-value-chart');
  const valSay = document.getElementById('clue-value-say');
  if (valChart && valSay) {
    const share = claims.olist.c17_revenue_share;
    const ratio1dp = (share.repeat_value_share_pct / share.repeat_customers_pct).toFixed(1);
    const rows = Array.from(valChart.querySelectorAll('[data-value-idx]'));
    const drawVal = (idx, userTriggered = false) => {
      rows.forEach((r, i) => r.setAttribute('aria-current', i === idx ? 'true' : 'false'));
      if (idx === 0) {
        valSay.innerHTML = `<b>${derived.plain.clues.buyer_share_pct_int}</b> of delivered buyers (<b>${share.repeat_customers_display}</b> of ${claims.olist.c03_unique_customers.display}) bought more than once across all observed time.`;
      } else {
        valSay.innerHTML = `Repeat buyers brought <b>${derived.plain.clues.value_share_pct_1dp}</b> of delivered sales (<b>${share.repeat_order_value_display}</b> of ${share.total_delivered_order_value_display}) — ${ratio1dp} times their share of buyers.`;
      }
      if (userTriggered) dotPanel?.setState({}, { focusChart: 'clue-value' });
    };
    rows.forEach((r) => {
      r.addEventListener('click', () => drawVal(Number(r.getAttribute('data-value-idx')), true));
    });
    bindArrowNav(valChart, '[data-value-idx]');
    drawVal(1, false);
  }

  // Card 4: Highest & lowest repeat categories (>= 300 eligible buyers)
  const catChart = document.getElementById('clue-category-chart');
  const catSay = document.getElementById('clue-category-say');
  if (catChart && catSay) {
    const items = claims.olist.c13_category_extremes.items;
    const rows = Array.from(catChart.querySelectorAll('[data-category-idx]'));
    const drawCat = (idx, userTriggered = false) => {
      const it = items[idx];
      if (!it) return;
      rows.forEach((r, i) => r.setAttribute('aria-current', i === idx ? 'true' : 'false'));
      const lbl = FRIENDLY_CAT_NAME[it.category] || it.label;
      const rankWord = it.rank_group === 'highest' ? 'One of the highest' : 'One of the lowest';
      catSay.innerHTML = `${rankWord}: <b>${lbl}</b> at <b>${it.rate_1dp}</b> (${it.repeaters_display} of ${it.n_display} buyers).`;
      dotPanel?.setState({ categoryIdx: idx }, userTriggered ? { focusChart: 'clue-category' } : undefined);
    };
    rows.forEach((r) => {
      r.addEventListener('click', () => drawCat(Number(r.getAttribute('data-category-idx')), true));
    });
    bindArrowNav(catChart, '[data-category-idx]');
    drawCat(0, false);
  }
}

function initEmailExample(claims, derived, dotPanel) {
  const tabsWrap = document.getElementById('ab-metric-tabs');
  const panel = document.getElementById('ab-chart-panel');
  const sayEl = document.getElementById('ab-say');
  if (!tabsWrap || !panel || !sayEl) return;

  const metricBtns = Array.from(tabsWrap.querySelectorAll('[data-ab-metric]'));
  const rows = Array.from(panel.querySelectorAll('[data-ab-idx]'));
  const arms = [
    { sayName: 'no email', data: claims.hillstrom.all_arms[0], mult: null },
    { sayName: 'the women’s-products email', data: claims.hillstrom.all_arms[1], mult: derived.plain.ab.womens_mult },
    { sayName: 'the men’s-products email', data: claims.hillstrom.all_arms[2], mult: derived.plain.ab.mens_mult },
  ];

  let metric = 'rate';
  let activeIdx = 2;

  const draw = (userTriggered = false) => {
    metricBtns.forEach((b) => {
      b.setAttribute('aria-pressed', b.getAttribute('data-ab-metric') === metric ? 'true' : 'false');
    });

    const maxV = metric === 'rate' ? 1.6 : 1.8;

    rows.forEach((btn, idx) => {
      const arm = arms[idx];
      if (!arm) return;
      btn.setAttribute('aria-current', idx === activeIdx ? 'true' : 'false');
      const v = metric === 'rate' ? arm.data.rate_pct : arm.data.mean_spend;
      const fill = btn.querySelector('.cr-fill');
      const val = btn.querySelector('.cr-val');
      if (fill) fill.style.width = `${Math.min(100, (v / maxV) * 100).toFixed(1)}%`;
      if (val) val.textContent = metric === 'rate' ? arm.data.rate_2dp : arm.data.mean_spend_display;
    });

    const chosen = arms[activeIdx];
    if (metric === 'rate') {
      const tail = chosen.mult ? ` — ${chosen.mult} no email` : ' (comparison baseline)';
      sayEl.innerHTML = `With <b>${chosen.sayName}</b>, <b>${chosen.data.rate_2dp}</b> (${chosen.data.events_display} of ${chosen.data.n_display}) bought within two weeks${tail}.`;
    } else {
      const diffTxt = activeIdx === 0 ? ' (comparison baseline)' : ` — ${chosen.data.spend_diff_display} vs no email`;
      sayEl.innerHTML = `With <b>${chosen.sayName}</b>, average spend was <b>${chosen.data.mean_spend_display}</b> per customer over two weeks, counting people who bought nothing${diffTxt}.`;
    }

    dotPanel?.setState({ abMetric: metric, abIdx: activeIdx }, userTriggered ? { focusChart: 'ab' } : undefined);
  };

  metricBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      metric = btn.getAttribute('data-ab-metric') === 'spend' ? 'spend' : 'rate';
      draw(true);
    });
  });

  rows.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeIdx = Number(btn.getAttribute('data-ab-idx'));
      draw(true);
    });
  });

  bindArrowNav(panel, '[data-ab-idx]');
  draw(false);
}

export function initStudyInteractions(claims, derived, dotPanel) {
  initTimeWindows(claims, derived, dotPanel);
  initCluesCards(claims, derived, dotPanel);
  initEmailExample(claims, derived, dotPanel);
}
