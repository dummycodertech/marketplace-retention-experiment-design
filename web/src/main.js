import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import claims from './data/claims.json';
import derived from './data/derived.json';
import examplesData from './data/examples.json';
import siteConfig from './config.json';
import { HeroRibbonCanvas } from './canvas/HeroRibbonCanvas.js';
import { SceneManager } from './webgl/SceneManager.js';
import { buildPrecomputedFunnelEnsemble, TRANSITION_SPAN } from './funnel/funnelModel.js';
import {
  PLAIN_STAGE_NAMES,
  createFunnelOverlayController,
  getStageAriaLabel,
} from './funnel/funnelView.js';
import { initGlossaryAndSourcePopovers, initSectionIndexRail } from './components/editorialUi.js';
import { initPeekingAndPowerExplorer } from './components/peekingSim.js';
import { initFullLedgerSearch } from './components/methodsLedger.js';
import { initAskWorkbench } from './components/askWorkbench.js';
import { initStudyInteractions } from './components/studyInteractions.js';
import { createDotMatrixPanel } from './components/dotMatrixPanel.js';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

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
    if (heroNum) heroNum.textContent = String(datum.dots_in_thousand ?? Math.round((datum.repeaters / datum.n) * 1000));
    if (heroRateVal) heroRateVal.textContent = datum.rate_display;
    if (heroPer1kCap) heroPer1kCap.textContent = per1k.phrase;
    const labelDots = datum.dots_in_thousand ?? Math.round((datum.repeaters / datum.n) * 1000);
    if (wordmarkEl) wordmarkEl.setAttribute('aria-label', `${labelDots} out of 1,000 repeat buyers`);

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
  const funnelPinArea = document.getElementById('funnel-pin-area');
  const funnelStage = document.getElementById('funnel-bead-stage');
  const ribbonPanel = document.querySelector('#repeat-windows .ribbon-stage');
  const progressBar = document.querySelector('.scroll-progress-bar');

  const isShortViewport = () => window.innerHeight < 640;
  let webglAvailable = false;

  const sceneMgr = new SceneManager(canvas, claims, derived, {
    reducedMotion: REDUCED_MOTION,
    desktopMaxBeads: siteConfig.funnel?.desktopMaxBeads || 1000,
    mobileMaxBeads: siteConfig.funnel?.desktopMaxBeads || 1000,
    onReady: () => {
      webglAvailable = true;
      document.documentElement.classList.add('has-webgl');
    },
    onFail: () => {
      webglAvailable = false;
      document.documentElement.classList.add('no-webgl');
    },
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

  let funnelScrollProgress = REDUCED_MOTION ? 1.0 : 0.0;
  let ribbonMorphVal = REDUCED_MOTION ? 1 : 0;
  let funnelOverlay = null;
  let funnelTrigger = null;

  function syncShortViewportState() {
    const unpinned = REDUCED_MOTION || isShortViewport();
    document.documentElement.classList.toggle('funnel-unpinned-mode', unpinned);
    return unpinned;
  }

  function updateSceneLayout() {
    const vh = Math.max(1, window.innerHeight);

    if (hero && heroCanvas) {
      const hr = hero.getBoundingClientRect();
      heroCanvas.setOffscreen(hr.bottom < 0);
    }

    const unpinned = syncShortViewportState();

    let funnelMix = 0;
    let funnelDomRect = [0, 0, 800, 440];
    if (funnelStage) {
      const fr = funnelStage.getBoundingClientRect();
      funnelDomRect = [fr.left, fr.top, fr.width, fr.height];
      if (webglAvailable && !unpinned && fr.width > 40 && fr.height > 40) {
        const visibleH = Math.min(fr.bottom, vh) - Math.max(fr.top, 0);
        funnelMix = clamp01(visibleH / Math.min(fr.height * 0.45, vh * 0.24));
        if (fr.bottom < 16 || fr.top > vh - 16) funnelMix = 0;
      }
    }

    let ribbonAlpha = 0;
    let ribbonRect = [-0.8, -0.4, 1.6, 0.5];
    if (ribbonPanel) {
      const rr = ribbonPanel.getBoundingClientRect();
      const vis = Math.min(rr.bottom, vh) - Math.max(rr.top, 0);
      ribbonAlpha = clamp01(vis / Math.max(120, rr.height * 0.5));
      ribbonRect = ndcRectForEl(ribbonPanel);
    }

    // Skip WebGL ribbon behind the clean HTML bar chart in Time windows
    sceneMgr.setSceneParams({
      funnelMix,
      funnelProgress: funnelScrollProgress,
      funnelDomRect,
      ribbonAlpha: 0,
      ribbonMorph: 1,
      ribbonRect,
    });
  }

  // Chapter 2: 5-Stage Scrubbed Filter Funnel + Aligned Markers + Compact Stage Rail
  if (funnel && funnelPinArea && funnelStage) {
    const funnelSay = document.getElementById('funnel-say');
    const funnelSayMobile = document.getElementById('funnel-say-mobile');
    const funnelRail = document.getElementById('funnel-rail');
    const funnelHeadEl = funnelPinArea.querySelector('.funnel-pin-head');
    const stageBtns = Array.from(document.querySelectorAll('#funnel [data-funnel-stage]'));
    const stages = derived.funnel_stages;
    const STAGE_PROGS = [0.0, 0.25, 0.5, 0.75, 1.0];
    const ensemble =
      sceneMgr.ensemble ||
      buildPrecomputedFunnelEnsemble(
        claims,
        derived,
        siteConfig.funnel?.desktopMaxBeads || 1000,
        claims.olist.c05_repeat_90d.repeaters,
      );

    funnelOverlay = createFunnelOverlayController({
      stageEl: funnelStage,
      claims,
      derived,
      ensemble,
      useSvgBeadFallback: true,
    });

    const syncChromeVars = () => {
      const topPad = window.innerWidth <= 1380 ? 54 : 16;
      const headH = funnelHeadEl ? Math.ceil(funnelHeadEl.getBoundingClientRect().height) : 84;
      const railH = funnelRail ? Math.ceil(funnelRail.getBoundingClientRect().height) : 64;
      funnelPinArea.style.setProperty('--funnel-top-pad', `${topPad}px`);
      funnelPinArea.style.setProperty('--funnel-head-h', `${headH}px`);
      funnelPinArea.style.setProperty('--funnel-cap-h', '0px');
      funnelPinArea.style.setProperty('--funnel-rail-h', `${railH}px`);
    };

    let activeStageIdx = -1;

    const getStageSayHtml = (idx) => {
      const s = stages;
      if (idx === 0) return `<b>${s[0].count_display}</b> orders start the count — every order recorded from 2016 to 2018.`;
      if (idx === 1) return `<b>${s[1].count_display}</b> delivered orders remain after removing <b>${s[1].drop_display}</b> canceled, unavailable, or undated orders.`;
      if (idx === 2) return `<b>${s[2].count_display}</b> individual buyers remain after merging <b>${s[2].drop_display}</b> repeat orders into one row per person.`;
      if (idx === 3) return `<b>${s[3].count_display}</b> buyers remain after leaving out <b>${s[3].drop_display}</b> who bought too recently to judge.`;
      return `<b>${s[4].count_display}</b> buyers bought again within 90 days — <b>${s[4].drop_display}</b> did not.`;
    };

    const applyFunnelStage = (prog, explicitIdx = null) => {
      funnelScrollProgress = clamp01(prog);
      const nearestIdx = Math.min(stages.length - 1, Math.max(0, Math.round(funnelScrollProgress * 4)));
      const idx = explicitIdx !== null ? explicitIdx : nearestIdx;
      const st = stages[idx];
      const useSvgBeads = !webglAvailable || syncShortViewportState();

      funnelOverlay.updateProgress(funnelScrollProgress, idx, !useSvgBeads);

      if (idx !== activeStageIdx) {
        activeStageIdx = idx;
        funnelStage.setAttribute('aria-label', getStageAriaLabel(st, ensemble.plan));

        const htmlSay = getStageSayHtml(idx);
        if (funnelSay) funnelSay.innerHTML = htmlSay;
        if (funnelSayMobile) funnelSayMobile.innerHTML = htmlSay;

        stageBtns.forEach((b) => {
          const btnIdx = Number(b.getAttribute('data-funnel-stage'));
          const on = btnIdx === idx;
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
          b.setAttribute('aria-current', on ? 'true' : 'false');
          b.classList.toggle('is-active', on);
        });
      }

      window.__FUNNEL_DEBUG__ = {
        progress: Number(funnelScrollProgress.toFixed(4)),
        activeStage: idx + 1,
        pinned: Boolean(funnelTrigger),
        pinStart: funnelTrigger ? funnelTrigger.start : 0,
        pinEnd: funnelTrigger ? funnelTrigger.end : 0,
        refreshScroll: () => ScrollTrigger.update(),
        useSvgBeads,
        allocations: ensemble.plan.counts,
        stageCounts: ensemble.plan.stageCounts,
        layout: funnelOverlay.getLayout(),
      };

      updateSceneLayout();
    };

    const mountOrDestroyPin = () => {
      const unpinned = syncShortViewportState() || window.innerWidth < 700;
      syncChromeVars();
      funnelOverlay.rebuildGeometryDom();
      if (unpinned) {
        if (funnelTrigger) {
          funnelTrigger.kill();
          funnelTrigger = null;
        }
        applyFunnelStage(activeStageIdx >= 0 ? STAGE_PROGS[activeStageIdx] : REDUCED_MOTION ? 1.0 : 0.0, activeStageIdx >= 0 ? activeStageIdx : REDUCED_MOTION ? 4 : 0);
        return;
      }
      if (!funnelTrigger) {
        const snapEnabled = siteConfig.funnel?.snapEnabled !== false;
        funnelTrigger = ScrollTrigger.create({
          trigger: funnelPinArea,
          start: 'top top',
          end: () => `+=${Math.round(window.innerHeight * 2.8)}`, // 4 transitions * 70vh = 280vh
          pin: true,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          scrub: 0.25,
          snap: snapEnabled
            ? {
                snapTo: STAGE_PROGS,
                duration: { min: 0.16, max: 0.34 },
                delay: 0.55,
                ease: 'power2.inOut',
              }
            : false,
          onUpdate: (self) => applyFunnelStage(self.progress),
          onRefresh: () => {
            syncChromeVars();
            funnelOverlay.rebuildGeometryDom();
            updateSceneLayout();
          },
        });
      }
    };

    stageBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-funnel-stage')) || 0;
        const p = STAGE_PROGS[i] ?? 1.0;
        const unpinned = syncShortViewportState() || window.innerWidth < 700;
        if (!unpinned && funnelTrigger) {
          const targetY = funnelTrigger.start + (funnelTrigger.end - funnelTrigger.start) * p;
          if (window.__LENIS__) {
            window.__LENIS__.scrollTo(targetY, { immediate: true });
          } else {
            window.scrollTo({ top: targetY, behavior: 'auto' });
          }
          ScrollTrigger.update();
        }
        applyFunnelStage(p, i);
        sceneMgr.renderSingleFrame(0.016);
      });
    });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        syncChromeVars();
        funnelOverlay.rebuildGeometryDom();
        applyFunnelStage(funnelScrollProgress, activeStageIdx >= 0 ? activeStageIdx : 0);
        sceneMgr.renderSingleFrame(0);
      });
      ro.observe(funnelStage);
    }

    syncChromeVars();
    mountOrDestroyPin();
    applyFunnelStage(REDUCED_MOTION ? 1.0 : 0.0, REDUCED_MOTION ? 4 : 0);

    window.addEventListener('resize', () => {
      const hadPin = Boolean(funnelTrigger);
      mountOrDestroyPin();
      if (hadPin !== Boolean(funnelTrigger)) {
        ScrollTrigger.refresh();
      }
    });
  }

  // Chapter 7: Ask the data initialized via askWorkbench.js (lazy DuckDB-WASM + Live /api/llm)
  initAskWorkbench(examplesData);

  // Section headings line-split rise on enter (guarded for plain headings)
  if (!REDUCED_MOTION) {
    document.querySelectorAll('.section-heading').forEach((h) => {
      const lines = h.querySelectorAll('.split-line');
      if (!lines.length) return;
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
const dotPanel = createDotMatrixPanel(claims, derived);
initStudyInteractions(claims, derived, dotPanel);
initPeekingAndPowerExplorer(claims, dotPanel);
initFullLedgerSearch(claims);
const heroCanvas = initHeroInstrument();
initWebGLAndScrollScenes(heroCanvas);
