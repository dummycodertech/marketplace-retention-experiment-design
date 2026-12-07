import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import claims from './data/claims.json';
import derived from './data/derived.json';
import examplesData from './data/examples.json';
import { HeroRibbonCanvas } from './canvas/HeroRibbonCanvas.js';
import { SceneManager } from './webgl/SceneManager.js';
import { initGlossaryAndSourcePopovers, initSectionIndexRail } from './components/editorialUi.js';
import { initPeekingAndPowerExplorer } from './components/peekingSim.js';
import { initFullLedgerSearch } from './components/methodsLedger.js';

gsap.registerPlugin(ScrollTrigger);

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches;

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function ndcRectForEl(el) {
  const r = el.getBoundingClientRect();
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const x0 = (r.left / w) * 2 - 1;
  const x1 = (r.right / w) * 2 - 1;
  const yTop = 1 - (r.top / h) * 2;
  const yBot = 1 - (r.bottom / h) * 2;
  return [x0, yBot, x1 - x0, yTop - yBot];
}

// 1. Accessible Fullscreen Paper Menu
function initMenuDrawer() {
  const openBtn = document.getElementById('menu-open-btn');
  const closeBtn = document.getElementById('menu-close-btn');
  const dialog = document.getElementById('paper-menu');
  if (!openBtn || !closeBtn || !dialog) return;

  const setOpen = (open) => {
    dialog.setAttribute('aria-hidden', open ? 'false' : 'true');
    openBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) closeBtn.focus();
    else openBtn.focus();
  };

  openBtn.addEventListener('click', () => setOpen(true));
  closeBtn.addEventListener('click', () => setOpen(false));
  dialog.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      dialog.setAttribute('aria-hidden', 'true');
      openBtn.setAttribute('aria-expanded', 'false');
    });
  });
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && dialog.getAttribute('aria-hidden') === 'false') {
      setOpen(false);
    }
  });
}

// 2. Custom Cursor (desktop hover pointer only)
function initCustomCursor() {
  const cursor = document.getElementById('custom-cursor');
  const label = document.getElementById('custom-cursor-label');
  if (!cursor || !label || REDUCED_MOTION || IS_TOUCH) return;

  let curX = -100;
  let curY = -100;
  let targetX = -100;
  let targetY = -100;
  let activeMag = null;

  window.addEventListener('pointermove', (ev) => {
    targetX = ev.clientX;
    targetY = ev.clientY;
    cursor.classList.toggle('is-hero', Boolean(ev.target && ev.target.closest && ev.target.closest('#hero')));
  });

  document.querySelectorAll('[data-cursor-label]').forEach((el) => {
    const maxPull = Math.min(12, Number(el.getAttribute('data-magnetic') || 0));
    el.addEventListener('mouseenter', () => {
      cursor.classList.add('is-expanded');
      label.textContent = el.getAttribute('data-cursor-label') || '';
      activeMag = maxPull > 0 ? el : null;
    });
    el.addEventListener('mousemove', (ev) => {
      if (!activeMag || maxPull <= 0) return;
      const r = el.getBoundingClientRect();
      const dx = clamp01((ev.clientX - r.left) / r.width) - 0.5;
      const dy = clamp01((ev.clientY - r.top) / r.height) - 0.5;
      el.style.transform = `translate(${(dx * maxPull * 2).toFixed(1)}px, ${(dy * maxPull * 2).toFixed(1)}px)`;
    });
    el.addEventListener('mouseleave', () => {
      cursor.classList.remove('is-expanded');
      label.textContent = '';
      el.style.transform = '';
      activeMag = null;
    });
  });

  function stepCursor() {
    curX += (targetX - curX) * 0.25;
    curY += (targetY - curY) * 0.25;
    cursor.style.transform = `translate3d(${curX.toFixed(1)}px, ${curY.toFixed(1)}px, 0)`;
    requestAnimationFrame(stepCursor);
  }
  requestAnimationFrame(stepCursor);
}

// 3. Interactive Obsidian Hero Parametric Canvas & HUD Switchers
function initHeroInstrument() {
  const hero = document.getElementById('hero');
  const heroCanvasEl = document.getElementById('hero-ribbon-canvas');
  if (!hero || !heroCanvasEl) return null;

  const winByDays = new Map(claims.olist.c06_windows.map((w) => [w.window_days, w]));
  const purch = claims.olist.c06_purchase_anchored;
  const dayWords = { 30: 'thirty', 60: 'sixty', 90: 'ninety', 180: 'one hundred eighty' };

  const heroCanvas = new HeroRibbonCanvas(heroCanvasEl, hero, {
    reducedMotion: REDUCED_MOTION,
    windows: claims.olist.c06_windows,
    initialRate: claims.olist.c05_repeat_90d.rate_pct / 100,
    initialDays: 90,
    initialAnchor: 'delivery',
  });
  heroCanvas.start();

  const horizonBtns = Array.from(document.querySelectorAll('[data-horizon-days]'));
  const deliveryBtn = document.getElementById('anchor-delivery-btn');
  const purchaseBtn = document.getElementById('anchor-purchase-btn');
  const leadEl = document.getElementById('hero-lead-copy');
  const teleEligible = document.getElementById('tele-eligible');
  const teleRepeaters = document.getElementById('tele-repeaters');
  const teleCensored = document.getElementById('tele-censored');
  const heroNum = document.getElementById('hero-num');
  const heroRateVal = document.getElementById('hero-rate-val');
  const heroPer1kCap = document.getElementById('hero-per1k-cap');
  const wordmarkEl = document.getElementById('hero-wordmark');

  let currentDays = 90;

  const applyView = ({ days, anchor }) => {
    currentDays = days;
    horizonBtns.forEach((btn) => {
      const match = Number(btn.getAttribute('data-horizon-days')) === days;
      btn.classList.toggle('is-active', match);
      btn.setAttribute('aria-pressed', match ? 'true' : 'false');
    });

    const isPurch = anchor === 'purchase';
    if (deliveryBtn) {
      deliveryBtn.classList.toggle('is-active', !isPurch);
      deliveryBtn.setAttribute('aria-pressed', !isPurch ? 'true' : 'false');
    }
    if (purchaseBtn) {
      purchaseBtn.classList.toggle('is-active', isPurch);
      purchaseBtn.setAttribute('aria-pressed', isPurch ? 'true' : 'false');
    }

    const datum = isPurch ? purch : winByDays.get(days) || winByDays.get(90);
    const p1kKey = isPurch ? '90d_purchase' : `${days}d`;
    const per1k = derived.per_1k_rates[p1kKey] || derived.per_1k_rates['90d'];

    if (leadEl) {
      leadEl.textContent = isPurch
        ? `Under a purchase-date anchor, ${datum.repeaters_display} of ${datum.n_display} eligible buyers placed a second order within ninety days of purchase (${per1k.phrase}).`
        : `Olist is a Brazilian e-commerce dataset with ${claims.olist.c01_raw_orders.display} orders from 2016 to 2018. Out of ${datum.n_display} eligible buyers tracked for ${dayWords[days] || days} days after delivery, only ${datum.repeaters_display} placed a second order — ${per1k.phrase}.`;
    }
    if (teleEligible) teleEligible.textContent = datum.n_display;
    if (teleRepeaters) teleRepeaters.textContent = datum.repeaters_display;
    if (teleCensored) teleCensored.textContent = datum.censored_display;
    if (heroNum) heroNum.textContent = String(datum.dots_in_thousand);
    if (heroRateVal) heroRateVal.textContent = datum.rate_display;
    if (heroPer1kCap) heroPer1kCap.textContent = per1k.phrase;
    if (wordmarkEl) wordmarkEl.setAttribute('aria-label', `${datum.dots_in_thousand} out of 1,000 repeat buyers`);

    heroCanvas.setTarget({
      rate: datum.rate_pct / 100,
      days: datum.window_days || days,
      anchor: isPurch ? 'purchase' : 'delivery',
    });
  };

  horizonBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const d = Number(btn.getAttribute('data-horizon-days')) || 90;
      applyView({ days: d, anchor: 'delivery' });
    });
  });

  if (deliveryBtn) {
    deliveryBtn.addEventListener('click', () => applyView({ days: currentDays, anchor: 'delivery' }));
  }
  if (purchaseBtn) {
    purchaseBtn.addEventListener('click', () => applyView({ days: 90, anchor: 'purchase' }));
  }

  return heroCanvas;
}

// 4. WebGL SceneManager + ScrollTrigger Scenes
function initWebGLAndScrollScenes(heroCanvas) {
  const canvas = document.getElementById('gl-canvas');
  const hero = document.getElementById('hero');
  const funnel = document.getElementById('funnel');
  const funnelStage = document.getElementById('funnel-bead-stage');
  const ribbonPanel = document.querySelector('#repeat-windows .ribbon-stage');
  const progressBar = document.querySelector('.scroll-progress-bar');

  const sceneMgr = new SceneManager(canvas, claims, {
    reducedMotion: REDUCED_MOTION,
    onReady: () => document.documentElement.classList.add('has-webgl'),
    onFail: () => document.documentElement.classList.add('no-webgl'),
  });

  if (progressBar) {
    gsap.to(progressBar, {
      scaleX: 1,
      ease: 'none',
      scrollTrigger: {
        trigger: document.body,
        start: 'top top',
        end: 'bottom bottom',
        scrub: true,
      },
    });
  }

  let funnelScrollProgress = REDUCED_MOTION ? 0.94 : 0.04;
  let ribbonMorphVal = REDUCED_MOTION ? 1 : 0;

  function updateSceneLayout() {
    const vh = Math.max(1, window.innerHeight);

    if (hero && heroCanvas) {
      const hr = hero.getBoundingClientRect();
      heroCanvas.setOffscreen(hr.bottom < 0);
    }

    let funnelMix = 0;
    let funnelRect = [-0.85, -0.45, 1.7, 0.7];
    if (funnel && funnelStage) {
      const fr = funnel.getBoundingClientRect();
      const visibleH = Math.min(fr.bottom, vh) - Math.max(fr.top, 0);
      funnelMix = clamp01(visibleH / (vh * 0.42));
      if (fr.bottom < vh * 0.08 || fr.top > vh * 0.92) funnelMix = 0;
      funnelRect = ndcRectForEl(funnelStage);
    }

    let ribbonAlpha = 0;
    let ribbonRect = [-0.8, -0.4, 1.6, 0.5];
    if (ribbonPanel) {
      const rr = ribbonPanel.getBoundingClientRect();
      const vis = Math.min(rr.bottom, vh) - Math.max(rr.top, 0);
      ribbonAlpha = clamp01(vis / Math.max(120, rr.height * 0.5));
      ribbonRect = ndcRectForEl(ribbonPanel);
    }

    sceneMgr.setSceneParams({
      heroMix: 0,
      funnelMix,
      funnelProgress: funnelScrollProgress,
      funnelRect,
      ribbonAlpha,
      ribbonMorph: ribbonMorphVal,
      ribbonRect,
    });
  }

  // Chapter 2: 5-Stage Scrubbed Filter Funnel + Clickable Stage Cards + Tweened Counters
  if (funnel) {
    const funnelHeading = document.getElementById('funnel-stage-heading');
    const funnelCap = document.getElementById('funnel-stage-caption');
    const funnelScale = document.getElementById('funnel-scale-note');
    const funnelLive = document.getElementById('funnel-live-readout');
    const stageBtns = Array.from(document.querySelectorAll('[data-funnel-stage]'));
    const stages = derived.funnel_stages;
    const STAGE_PROGS = [0.04, 0.25, 0.48, 0.70, 0.94];
    const countProxy = { val: stages[0].count };
    let activeStageIdx = -1;

    const applyFunnelStage = (prog, explicitIdx = null) => {
      funnelScrollProgress = prog;
      const idx = explicitIdx !== null ? explicitIdx : Math.min(stages.length - 1, Math.floor(prog * stages.length));
      const st = stages[idx];

      if (idx !== activeStageIdx) {
        activeStageIdx = idx;
        if (funnelCap) funnelCap.textContent = st.caption;
        if (funnelScale) funnelScale.textContent = st.scale_note;
        if (funnelLive) {
          const dropNote = st.drop_from_prev > 0 ? `(-${st.drop_display} narrowed)` : '(Baseline)';
          funnelLive.textContent = `${st.count_display} ${st.unit} ${dropNote}`;
        }

        if (funnelHeading) {
          if (REDUCED_MOTION) {
            funnelHeading.textContent = `${st.count_display} ${st.short_title}`;
          } else {
            gsap.killTweensOf(countProxy);
            gsap.to(countProxy, {
              val: st.count,
              duration: 0.35,
              ease: 'power2.out',
              onUpdate: () => {
                funnelHeading.textContent = `${Math.round(countProxy.val).toLocaleString('en-US')} ${st.short_title}`;
              },
              onComplete: () => {
                funnelHeading.textContent = `${st.count_display} ${st.short_title}`;
              },
            });
          }
        }

        stageBtns.forEach((b, i) => {
          const on = i === idx;
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
          b.closest('.funnel-chip')?.classList.toggle('is-active', on);
        });
      }

      updateSceneLayout();
    };

    stageBtns.forEach((btn, i) => {
      btn.addEventListener('click', () => {
        const p = STAGE_PROGS[i] ?? 0.94;
        applyFunnelStage(p, i);
        sceneMgr.renderSingleFrame(0.016);
      });
    });

    applyFunnelStage(REDUCED_MOTION ? 0.94 : 0.04, REDUCED_MOTION ? 4 : 0);

    if (!REDUCED_MOTION) {
      ScrollTrigger.create({
        trigger: funnel,
        start: 'top 10%',
        end: IS_TOUCH ? '+=820' : '+=1550',
        pin: true,
        scrub: 0.35,
        onUpdate: (self) => applyFunnelStage(self.progress),
      });
    }
  }

  // Chapter 3: Repeat windows wave-ribbon -> trajectory
  const repeatSec = document.getElementById('repeat-windows');
  if (repeatSec && !REDUCED_MOTION) {
    const axes = repeatSec.querySelector('.win-axes');
    const pts = repeatSec.querySelectorAll('.win-point');
    const fallbackPath = repeatSec.querySelector('.win-fallback-path');
    if (fallbackPath && document.documentElement.classList.contains('has-webgl')) {
      gsap.set(fallbackPath, { opacity: 0.14 });
    }
    gsap.set([axes, ...pts], { opacity: 0 });
    const proxy = { m: 0 };
    const tl = gsap.timeline({
      scrollTrigger: { trigger: repeatSec, start: 'top 65%', once: true },
    });
    tl.to(proxy, {
      m: 1,
      duration: 1.0,
      ease: 'power2.out',
      onUpdate: () => {
        ribbonMorphVal = proxy.m;
        updateSceneLayout();
      },
    })
      .to(axes, { opacity: 1, duration: 0.45 }, '-=0.15')
      .to(pts, { opacity: 1, duration: 0.4, stagger: 0.14 }, '-=0.2');
  }

  // Chapter 5: Hillstrom A/B bars + CIs (kept intact)
  const abPanel = document.getElementById('ab-chart-panel');
  if (abPanel && !REDUCED_MOTION) {
    const bars = abPanel.querySelectorAll('.ab-bar');
    const cis = abPanel.querySelectorAll('.ab-ci');
    const rates = abPanel.querySelectorAll('.ab-rate');
    const holms = abPanel.querySelectorAll('.ab-holm');
    gsap.set(bars, { scaleX: 0, transformOrigin: 'left center' });
    gsap.set(cis, { scaleX: 0, opacity: 0, transformOrigin: 'left center' });
    gsap.set(rates, { opacity: 0 });
    gsap.set(holms, { opacity: 0, y: 5 });

    const tl = gsap.timeline({
      scrollTrigger: { trigger: abPanel, start: 'top 76%', once: true },
    });
    tl.to(bars, { scaleX: 1, duration: 0.42, stagger: 0.08, ease: 'power2.out' })
      .to(cis, { scaleX: 1, opacity: 1, duration: 0.28, stagger: 0.08 }, '-=0.18')
      .to(rates, { opacity: 1, duration: 0.2, stagger: 0.06 }, '-=0.1')
      .to(holms, { opacity: 1, y: 0, duration: 0.25, stagger: 0.06 }, '+=0.08');
  }

  // Chapter 6: Peeking ladder animation
  const peekingEl = document.getElementById('peeking');
  if (peekingEl && !REDUCED_MOTION) {
    const counterEl = document.getElementById('peeking-counter');
    const steps = peekingEl.querySelectorAll('.ladder-step');
    const barFills = peekingEl.querySelectorAll('.ladder-bar-fill');
    const startVal = claims.simulations.fixed_horizon.fp_rate_pct;
    const endVal = claims.simulations.peeking.fp_rate_pct;
    const finalDisplay = claims.simulations.peeking.fp_rate_display;
    counterEl.textContent = claims.simulations.fixed_horizon.fp_rate_display;

    gsap.set(steps, { opacity: 0 });
    gsap.set(barFills, { scaleX: 0, transformOrigin: 'left center' });

    const proxy = { v: startVal };
    const tl = gsap.timeline({
      scrollTrigger: { trigger: peekingEl, start: 'top 72%', once: true },
    });
    tl.to(steps, { opacity: 1, duration: 0.25, stagger: 0.045 })
      .to(barFills, { scaleX: 1, duration: 0.42, stagger: 0.055, ease: 'power2.out' }, '<')
      .to(
        proxy,
        {
          v: endVal,
          duration: 1.15,
          ease: 'power2.out',
          onUpdate: () => {
            counterEl.textContent = `${proxy.v.toFixed(2)}%`;
          },
          onComplete: () => {
            counterEl.textContent = finalDisplay;
          },
        },
        '<',
      );
  }

  // Chapter 7: Ask the data cached example tabs
  const askSec = document.getElementById('ask-the-data');
  const qEl = document.getElementById('ask-q-typed');
  const sqlEl = document.getElementById('ask-sql-typed');
  const tabs = Array.from(document.querySelectorAll('.ex-tab'));
  if (askSec && qEl && sqlEl && tabs.length) {
    const examples = examplesData.examples.filter((e) => ['EX03', 'EX05', 'EX08'].includes(e.id));
    let timers = [];
    const clearT = () => {
      timers.forEach((id) => clearTimeout(id));
      timers = [];
    };
    const showEx = (idx, animate) => {
      clearT();
      tabs.forEach((b, i) => {
        b.classList.toggle('is-active', i === idx);
        b.setAttribute('aria-selected', i === idx ? 'true' : 'false');
      });
      const ex = examples[idx];
      const fullQ = ex.question;
      const fullSql = ex.sql
        .replace(/^SELECT \* FROM \(\n/, '')
        .replace(/\n\) AS _guarded_subq\nLIMIT \d+$/, '')
        .replace(/\s+(FROM|WHERE|ORDER BY|LIMIT)\s+/g, '\n$1 ');
      if (!animate || REDUCED_MOTION) {
        qEl.textContent = fullQ;
        sqlEl.textContent = fullSql;
        return;
      }
      qEl.textContent = '';
      sqlEl.textContent = '';
      let qi = 0;
      const typeQ = () => {
        qi += 2;
        qEl.textContent = fullQ.slice(0, qi);
        if (qi < fullQ.length) timers.push(setTimeout(typeQ, 16));
        else typeSql();
      };
      let si = 0;
      const typeSql = () => {
        si += 4;
        sqlEl.textContent = fullSql.slice(0, si);
        if (si < fullSql.length) timers.push(setTimeout(typeSql, 12));
      };
      typeQ();
    };
    tabs.forEach((b, i) => b.addEventListener('click', () => showEx(i, !REDUCED_MOTION)));
    if (!REDUCED_MOTION) {
      ScrollTrigger.create({
        trigger: askSec,
        start: 'top 76%',
        once: true,
        onEnter: () => showEx(0, true),
      });
    }
  }

  // Section headings line-split rise on enter
  if (!REDUCED_MOTION) {
    document.querySelectorAll('.section-heading').forEach((h) => {
      const lines = h.querySelectorAll('.split-line');
      gsap.set(lines, { opacity: 0, y: 24 });
      gsap.to(lines, {
        opacity: 1,
        y: 0,
        duration: 0.65,
        stagger: 0.1,
        ease: 'power3.out',
        scrollTrigger: { trigger: h, start: 'top 84%', once: true },
      });
    });
  }

  if (!REDUCED_MOTION) {
    const lenis = new Lenis({ duration: 1.05, smoothWheel: true });
    lenis.on('scroll', () => {
      ScrollTrigger.update();
      updateSceneLayout();
    });
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
    window.__LENIS__ = lenis;
  }

  window.addEventListener('scroll', updateSceneLayout, { passive: true });
  window.addEventListener('resize', updateSceneLayout);
  requestAnimationFrame(() => {
    updateSceneLayout();
    sceneMgr.start();
  });
}

initMenuDrawer();
initCustomCursor();
initGlossaryAndSourcePopovers(claims);
initSectionIndexRail();
initPeekingAndPowerExplorer(claims);
initFullLedgerSearch(claims);
const heroCanvas = initHeroInstrument();
initWebGLAndScrollScenes(heroCanvas);
