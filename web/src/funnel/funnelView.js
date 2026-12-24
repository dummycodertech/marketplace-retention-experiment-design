import {
  FUNNEL_FATES,
  bandLocalToPlate,
  buildPrecomputedFunnelEnsemble,
  clamp01,
  computeBandRadii,
  computePlateGeometry,
  evaluateFunnelAtProgress,
} from './funnelModel.js';
import { PALETTE } from '../palette.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export const PLAIN_STAGE_NAMES = [
  'All orders',
  'Delivered orders',
  'Individual buyers',
  'Had 90 days to buy again',
  'Bought again',
];

export const PLAIN_ROUNDED_KEYS = [
  'all_orders_round',
  'delivered_round',
  'unique_buyers_round',
  'eligible_90d_round',
  'repeaters_90d_round',
];

export function sentenceCaseStageTitle(shortTitle) {
  const s = String(shortTitle || '').trim();
  if (!s) return '';
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function getFunnelChangeLabel(stage) {
  if (stage.stage === 1) return 'Starting total';
  if (stage.stage === 2) return 'Removed undelivered';
  if (stage.stage === 3) return 'Merged repeat orders';
  if (stage.stage === 4) return 'Too recent left out';
  return 'Bought again within 90 days';
}

export function getStageAriaLabel(stage, plan) {
  const idx = Math.max(0, Math.min(4, stage.stage - 1));
  const name = PLAIN_STAGE_NAMES[idx] || stage.short_title;
  if (stage.stage === 5) {
    return `Step 5 of 5: ${name}, ${stage.count_display} buyers (${plan.counts.returner} highlighted beads out of ${plan.targetTotal}).`;
  }
  return `Step ${stage.stage} of 5: ${name}, ${stage.count_display}.`;
}

export function createFunnelOverlayController({ stageEl, claims, derived, ensemble, useSvgBeadFallback = false }) {
  const svg = stageEl.querySelector('.funnel-plate-svg');
  const leftCol = stageEl.querySelector('.funnel-side-left');
  const rightCol = stageEl.querySelector('.funnel-side-right');
  const scaleTextEl = stageEl.querySelector('.funnel-scale-svg-txt');
  const bandEls = [];
  const latticeGroups = [];
  const ghostGroups = [];
  const indexTexts = [];
  const reasonTexts = [];
  const leftLeaders = [];
  const rightLeaders = [];
  let trayRect = null;
  let trayLabel = null;
  let zoomedTag = null;
  let transitionTag = null;
  let transitionTagText = null;
  let transitionTagBg = null;
  let svgBeadLayer = null;

  let currentLayout = null;
  let currentWidth = 0;
  let currentHeight = 0;

  const rebuildGeometryDom = () => {
    const w = Math.max(320, stageEl.clientWidth || 960);
    const h = Math.max(320, stageEl.clientHeight || 480);
    if (Math.abs(w - currentWidth) < 2 && Math.abs(h - currentHeight) < 2 && currentLayout) {
      return currentLayout;
    }
    currentWidth = w;
    currentHeight = h;
    currentLayout = computePlateGeometry(w, h, derived);
    const L = currentLayout;

    if (svg) {
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.innerHTML = '';
      bandEls.length = 0;
      latticeGroups.length = 0;
      ghostGroups.length = 0;
      indexTexts.length = 0;
      reasonTexts.length = 0;
      leftLeaders.length = 0;
      rightLeaders.length = 0;

      // Top metadata row ("Shapes not to scale")
      const notToScale = svgEl('text', {
        x: L.compact ? 8 : L.silLeftBound,
        y: 16,
        fill: PALETTE.inkChalkMuted,
        'font-size': 12,
        'font-family': 'var(--font-sans)',
      });
      notToScale.textContent = 'Shapes not to scale';
      svg.appendChild(notToScale);

      // Defs for soft hatch on Stage 3 ghost fallback
      const defs = svgEl('defs');
      const pat = svgEl('pattern', {
        id: 'funnel-hatch-pat',
        width: 5,
        height: 5,
        patternUnits: 'userSpaceOnUse',
        patternTransform: 'rotate(45)',
      });
      pat.appendChild(
        svgEl('line', {
          x1: 0,
          y1: 0,
          x2: 0,
          y2: 5,
          stroke: PALETTE.mMuted,
          'stroke-width': 1.2,
          'stroke-opacity': 0.45,
        }),
      );
      defs.appendChild(pat);
      svg.appendChild(defs);

      const radii = computeBandRadii(L, ensemble.plan.stageCounts);

      // Draw each of the 5 stylized trapezoid bands
      for (let i = 0; i < L.bands.length; i += 1) {
        const b = L.bands[i];
        const poly = svgEl('polygon', {
          points: `${b.topX1.toFixed(1)},${b.y0.toFixed(1)} ${b.topX2.toFixed(1)},${b.y0.toFixed(1)} ${b.botX2.toFixed(1)},${b.y1.toFixed(1)} ${b.botX1.toFixed(1)},${b.y1.toFixed(1)}`,
          fill: i === 0 ? PALETTE.stockPressCard : PALETTE.stockPress,
          'fill-opacity': '0.96',
          stroke: i === 0 ? PALETTE.risoSulfur : PALETTE.rulePress,
          'stroke-width': i === 0 ? '1.5' : '1.2',
        });
        svg.appendChild(poly);
        bandEls.push(poly);

        // Dotted lattice for unreached bands at clearly visible density
        const lg = svgEl('g', { class: 'funnel-lattice-g', 'data-band': i });
        for (const pt of ensemble.lattices[i] || []) {
          const p = bandLocalToPlate(b, pt.u, pt.v, 2);
          lg.appendChild(
            svgEl('circle', {
              cx: p.x.toFixed(1),
              cy: p.y.toFixed(1),
              r: i === 4 ? '2.8' : '2.1',
              fill: i === 4 ? PALETTE.risoHotRed : PALETTE.mRuleMuted,
              'fill-opacity': i === 4 ? '0.85' : '0.52',
            }),
          );
        }
        svg.appendChild(lg);
        latticeGroups.push(lg);

        // Faint passed-band ghost dots (guarantees Band 3 origin & fallback ghosts never look empty)
        const gg = svgEl('g', { class: 'funnel-ghost-g', 'data-band': i, style: 'opacity:0;' });
        if (i === 2) {
          const bandCensored = ensemble.beads.filter((bd) => bd.role === FUNNEL_FATES.CENSORED).slice(0, 32);
          for (const bd of bandCensored) {
            const p = bandLocalToPlate(b, bd.s3.u, bd.s3.v, radii[2]);
            gg.appendChild(
              svgEl('circle', {
                cx: p.x.toFixed(1),
                cy: p.y.toFixed(1),
                r: Math.max(2.1, radii[2] * 0.85).toFixed(1),
                fill: 'url(#funnel-hatch-pat)',
                stroke: PALETTE.mRuleMuted,
                'stroke-width': '0.8',
                'stroke-opacity': '0.55',
              }),
            );
          }
        }
        svg.appendChild(gg);
        ghostGroups.push(gg);

        // Passed-band small muted removal reason inside top band corner, clear of ghost dots
        const rLabels = L.compact
          ? ['undelivered', 'merged', 'too recent', '1 order only', '']
          : ['undelivered removed', 'repeat orders merged', 'too recent to judge', 'did not buy again', ''];
        const rt = svgEl('text', {
          x: (L.compact ? L.silCx : b.topX1 + 10).toFixed(1),
          y: (b.y0 + Math.min(13, Math.max(11, b.h * 0.24))).toFixed(1),
          'text-anchor': L.compact ? 'middle' : 'start',
          fill: PALETTE.inkChalkMuted,
          'font-size': '12',
          'font-family': 'var(--font-sans)',
          'paint-order': 'stroke',
          stroke: PALETTE.stockPress,
          'stroke-width': '4',
          'stroke-linejoin': 'round',
          opacity: '0',
        });
        rt.textContent = rLabels[i];
        svg.appendChild(rt);
        reasonTexts.push(rt);

        // Compact mobile (<700px) band stage index badge on left edge of trapezoid
        if (L.compact) {
          const ix = svgEl('text', {
            x: (L.silLeftBound - 16).toFixed(1),
            y: b.yMid.toFixed(1),
            'dominant-baseline': 'central',
            fill: PALETTE.mMuted,
            'font-size': '12',
            'font-weight': '600',
            'font-family': 'var(--font-sans)',
          });
          ix.textContent = String(i + 1);
          svg.appendChild(ix);
          indexTexts.push(ix);
        }

        // Hairline 1px #CFC7B8 horizontal leaders aligned precisely to b.yMid
        if (!L.compact) {
          const ll = svgEl('line', {
            x1: (L.leftColX + L.leftColW + 6).toFixed(1),
            y1: b.yMid.toFixed(1),
            x2: (b.midLeft - 4).toFixed(1),
            y2: b.yMid.toFixed(1),
            stroke: PALETTE.rulePress,
            'stroke-width': '1',
          });
          svg.appendChild(ll);
          leftLeaders.push(ll);
        }

        const rightEdgeStart = i === 2 ? L.tray.x + L.tray.w + 4 : b.midRight + 4;
        const rl = svgEl('line', {
          x1: rightEdgeStart.toFixed(1),
          y1: b.yMid.toFixed(1),
          x2: (L.rightColX - 6).toFixed(1),
          y2: b.yMid.toFixed(1),
          stroke: PALETTE.rulePress,
          'stroke-width': '1',
        });
        svg.appendChild(rl);
        rightLeaders.push(rl);
      }

      // "Can't judge yet" right tray at Band 3
      const trayGroup = svgEl('g', { class: 'funnel-tray-g' });
      trayRect = svgEl('rect', {
        x: L.tray.x.toFixed(1),
        y: L.tray.y.toFixed(1),
        width: L.tray.w.toFixed(1),
        height: L.tray.h.toFixed(1),
        rx: '2',
        fill: PALETTE.stockPressCard,
        'fill-opacity': '0.92',
        stroke: PALETTE.inkChalkMuted,
        'stroke-width': '1',
        'stroke-dasharray': '3 3',
        opacity: '0',
      });
      trayLabel = svgEl('text', {
        x: (L.tray.w < 130 ? L.tray.x + L.tray.w * 0.5 : L.tray.x + 8).toFixed(1),
        y: (L.tray.y + 15).toFixed(1),
        'text-anchor': L.tray.w < 130 ? 'middle' : 'start',
        fill: PALETTE.heroBone,
        'font-size': '12',
        'font-weight': '600',
        'font-family': 'var(--font-sans)',
        opacity: '0',
      });
      trayLabel.textContent = L.tray.w < 130 ? 'Too recent' : 'Bought too recently';
      trayGroup.append(trayRect, trayLabel);
      svg.appendChild(trayGroup);

      // SVG bead layer for non-WebGL / static / reduced-motion modes
      svgBeadLayer = svgEl('g', { class: 'funnel-svg-beads' });
      svg.appendChild(svgBeadLayer);

      // Band 5 "zoomed" tag
      zoomedTag = svgEl('g', { opacity: '0' });
      const b4 = L.bands[4];
      const zTagW = 62;
      const zTagX = Math.min(L.silRightBound - zTagW, b4.midRight + 10);
      zoomedTag.appendChild(
        svgEl('rect', {
          x: zTagX.toFixed(1),
          y: (b4.yMid - 11).toFixed(1),
          width: zTagW,
          height: '22',
          rx: '2',
          fill: PALETTE.stockPressCard,
          stroke: PALETTE.risoHotRed,
          'stroke-width': '1',
        }),
      );
      const zTxt = svgEl('text', {
        x: (zTagX + zTagW / 2).toFixed(1),
        y: b4.yMid.toFixed(1),
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        fill: PALETTE.risoHotRed,
        'font-size': '12',
        'font-weight': '600',
        'font-family': 'var(--font-sans)',
      });
      zTxt.textContent = 'zoomed';
      zoomedTag.appendChild(zTxt);
      svg.appendChild(zoomedTag);

      // Gutter floating removal tag (visible ONLY during active transition window)
      transitionTag = svgEl('g', { class: 'funnel-gutter-tag', opacity: '0' });
      transitionTagBg = svgEl('rect', {
        x: 0,
        y: 0,
        width: 120,
        height: 22,
        rx: '2',
        fill: PALETTE.stockPressCard,
        stroke: PALETTE.risoSulfur,
        'stroke-width': '1',
      });
      transitionTagText = svgEl('text', {
        x: 0,
        y: 0,
        'dominant-baseline': 'central',
        fill: PALETTE.risoSulfur,
        'font-size': '12',
        'font-weight': '600',
        'font-family': 'var(--font-sans)',
      });
      transitionTag.append(transitionTagBg, transitionTagText);
      svg.appendChild(transitionTag);
    }

    // Align HTML side columns to exact L.bands[i].yMid vertical midpoints
    if (leftCol) {
      leftCol.hidden = L.compact;
      leftCol.style.left = `${L.leftColX}px`;
      leftCol.style.width = `${L.leftColW}px`;
      const items = leftCol.querySelectorAll('.funnel-band-name');
      items.forEach((el, idx) => {
        if (L.bands[idx]) el.style.top = `${L.bands[idx].yMid.toFixed(1)}px`;
      });
    }
    if (rightCol) {
      rightCol.style.left = `${L.rightColX}px`;
      rightCol.style.width = `${L.rightColW}px`;
      const items = rightCol.querySelectorAll('.funnel-band-count');
      items.forEach((el, idx) => {
        if (L.bands[idx]) el.style.top = `${L.bands[idx].yMid.toFixed(1)}px`;
      });
    }

    return L;
  };

  const renderStaticSvgBeads = (prog, L) => {
    if (!svgBeadLayer) return;
    const evalState = evaluateFunnelAtProgress(ensemble, L, prog);
    const toneColor = (tone) => {
      if (tone === 'vermilion') return PALETTE.risoHotRed;
      if (tone === 'ghost_ochre' || tone === 'ghost_prussian' || tone === 'cool_recede') return PALETTE.mMuted;
      return PALETTE.mRuleMuted;
    };
    const frag = document.createDocumentFragment();
    for (const bd of evalState.beads) {
      frag.appendChild(
        svgEl('circle', {
          cx: bd.x.toFixed(1),
          cy: bd.y.toFixed(1),
          r: bd.r.toFixed(1),
          fill: bd.hatch > 0.4 ? 'url(#funnel-hatch-pat)' : toneColor(bd.tone),
          'fill-opacity': bd.alpha.toFixed(2),
          stroke: bd.hatch > 0.4 ? PALETTE.mMuted : 'none',
          'stroke-width': bd.hatch > 0.4 ? '0.7' : '0',
        }),
      );
    }
    svgBeadLayer.innerHTML = '';
    svgBeadLayer.appendChild(frag);
  };

  const updateProgress = (prog, activeIdx, skipSvgBeads = false) => {
    const L = rebuildGeometryDom();

    // Update scale note at stage 5
    const scaleNode = svg?.querySelector('.funnel-scale-svg-txt') || scaleTextEl;
    if (scaleNode) {
      if (currentLayout?.compact) {
        scaleNode.textContent =
          activeIdx === 4
            ? `${ensemble.plan.counts.returner} beads ~ ${claims.olist.c05_repeat_90d.repeaters_display} buyers`
            : `1 bead ~ ${ensemble.plan.unitsPerBead} (rounded)`;
      } else {
        scaleNode.textContent =
          activeIdx === 4
            ? `${ensemble.plan.counts.returner} beads is about ${claims.olist.c05_repeat_90d.repeaters_display} buyers (rounded)`
            : `1 bead is about ${ensemble.plan.unitsPerBead} orders/buyers; counts rounded`;
      }
    }

    // Active trapezoid tint — inactive bands stay clearly readable in dark shade A vs B
    bandEls.forEach((poly, i) => {
      const isAct = i === activeIdx;
      poly.setAttribute('fill', isAct ? PALETTE.stockPressCard : PALETTE.stockPress);
      poly.setAttribute('fill-opacity', '0.96');
      poly.setAttribute('stroke', isAct ? PALETTE.risoSulfur : PALETTE.rulePress);
      poly.setAttribute('stroke-width', isAct ? '1.5' : '1.2');
    });

    const maxReachedStage = Math.min(4, Math.floor(prog * 4 + 0.16));
    latticeGroups.forEach((lg, i) => {
      lg.style.display = i <= maxReachedStage ? 'none' : '';
    });

    const passedThreshold = [0.22, 0.47, 0.72, 0.96, 99];
    ghostGroups.forEach((gg, i) => {
      const passed = prog >= passedThreshold[i];
      gg.style.opacity = passed ? '1' : '0';
    });
    reasonTexts.forEach((rt, i) => {
      rt.setAttribute('opacity', prog >= passedThreshold[i] ? '0.88' : '0');
    });

    // Side column active styling + tick
    if (leftCol) {
      leftCol.querySelectorAll('.funnel-band-name').forEach((el, i) => {
        el.classList.toggle('is-active', i === activeIdx);
      });
    }
    if (rightCol) {
      rightCol.querySelectorAll('.funnel-band-count').forEach((el, i) => {
        el.classList.toggle('is-active', i === activeIdx);
      });
    }
    indexTexts.forEach((ix, i) => {
      ix.setAttribute('fill', i === activeIdx ? PALETTE.risoSulfur : PALETTE.inkChalkMuted);
    });

    // "Can't judge yet" tray appears during 3 -> 4 transition and stays through Stage 5
    const trayVis = clamp01((prog - 0.50) / 0.12);
    if (trayRect && trayLabel) {
      trayRect.setAttribute('opacity', String(trayVis));
      trayLabel.setAttribute('opacity', String(trayVis));
    }

    // Band 5 "zoomed" tag at Stage 5
    if (zoomedTag) {
      zoomedTag.setAttribute('opacity', String(clamp01((prog - 0.84) / 0.10)));
    }

    // Gutter transition removal note ONLY during that transition window
    if (transitionTag && transitionTagBg && transitionTagText) {
      const specs = [
        { lo: 0.03, hi: 0.24, band: 0, text: 'undelivered removed', stroke: PALETTE.risoSulfur, color: PALETTE.risoSulfur },
        { lo: 0.27, hi: 0.49, band: 1, text: 'orders merged', stroke: PALETTE.risoSulfur, color: PALETTE.risoSulfur },
        { lo: 0.52, hi: 0.74, band: 2, text: 'too recent to judge', stroke: PALETTE.inkChalkMuted, color: PALETTE.heroBone },
        { lo: 0.77, hi: 0.99, band: 3, text: 'did not buy again', stroke: PALETTE.risoSulfur, color: PALETTE.risoSulfur },
      ];
      const match = specs.find((sp) => prog >= sp.lo && prog <= sp.hi);
      if (match && !L.compact) {
        const b = L.bands[match.band];
        const tagW = Math.min(164, Math.max(108, L.silRightBound - b.midRight - 14));
        const tagX = Math.min(L.silRightBound - tagW, b.midRight + 10);
        const tagY = b.yMid - 11;
        transitionTagBg.setAttribute('x', tagX.toFixed(1));
        transitionTagBg.setAttribute('y', tagY.toFixed(1));
        transitionTagBg.setAttribute('width', tagW.toFixed(1));
        transitionTagBg.setAttribute('stroke', match.stroke);
        transitionTagText.setAttribute('x', (tagX + 7).toFixed(1));
        transitionTagText.setAttribute('y', b.yMid.toFixed(1));
        transitionTagText.setAttribute('fill', match.color);
        transitionTagText.textContent = match.text;
        transitionTag.setAttribute('opacity', '1');
      } else {
        transitionTag.setAttribute('opacity', '0');
      }
    }

    if (useSvgBeadFallback && !skipSvgBeads) {
      renderStaticSvgBeads(prog, L);
    }
  };

  return {
    rebuildGeometryDom,
    updateProgress,
    renderStaticSvgBeads,
    getLayout: () => currentLayout || rebuildGeometryDom(),
  };
}
