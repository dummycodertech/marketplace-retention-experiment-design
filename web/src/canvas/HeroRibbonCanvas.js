import { PALETTE } from '../palette.js';

const STRANDS = 64;
const SAMPLES = 110;

export class HeroRibbonCanvas {
  constructor(canvas, hostEl, opts = {}) {
    this.canvas = canvas;
    this.hostEl = hostEl;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.reducedMotion = Boolean(opts.reducedMotion);
    this.windows = opts.windows || [];

    this.state = {
      width: 1440,
      height: 900,
      dpr: 1,
      time: 0,
      activeHorizonRate: opts.initialRate ?? 0.010994,
      smoothedRate: opts.initialRate ?? 0.010994,
      targetDays: opts.initialDays ?? 90,
      anchorMode: opts.initialAnchor ?? 'delivery',
      mouseX: -999,
      mouseY: -999,
      smoothMouseX: -999,
      smoothMouseY: -999,
      pointerActive: false,
      pointerPull: 0,
    };

    this.rafId = 0;
    this.lastTs = 0;
    this.offscreen = false;
    this.paused = false;
    this.frameTimes = [];

    this._onResize = () => this.resize();
    this._onPointerMove = (ev) => {
      const rect = this.hostEl.getBoundingClientRect();
      this.state.mouseX = ev.clientX - rect.left;
      this.state.mouseY = ev.clientY - rect.top;
      if (!this.state.pointerActive) {
        this.state.smoothMouseX = this.state.mouseX;
        this.state.smoothMouseY = this.state.mouseY;
      }
      this.state.pointerActive = true;
    };
    this._onPointerLeave = () => {
      this.state.pointerActive = false;
    };
    this._onVisibility = () => {
      this.paused = document.hidden;
      if (!this.paused && !this.offscreen && !this.rafId && !this.reducedMotion) {
        this.lastTs = performance.now();
        this._tick();
      }
    };

    window.addEventListener('resize', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibility);
    if (!this.reducedMotion) {
      this.hostEl.addEventListener('pointermove', this._onPointerMove, { passive: true });
      this.hostEl.addEventListener('pointerleave', this._onPointerLeave, { passive: true });
    }

    this.resize();
  }

  resize() {
    if (!this.ctx || !this.hostEl) return;
    const rect = this.hostEl.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || window.innerWidth));
    const h = Math.max(480, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.state.width = w;
    this.state.height = h;
    this.state.dpr = dpr;

    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (this.reducedMotion) {
      this.drawFrame(0);
    }
  }

  setTarget({ rate, days, anchor }) {
    if (typeof rate === 'number') this.state.activeHorizonRate = rate;
    if (typeof days === 'number') this.state.targetDays = days;
    if (anchor) this.state.anchorMode = anchor;
    if (this.reducedMotion) {
      this.state.smoothedRate = this.state.activeHorizonRate;
      this.drawFrame(0);
    }
  }

  setOffscreen(offscreen) {
    const prev = this.offscreen;
    this.offscreen = Boolean(offscreen);
    if (prev && !this.offscreen && !this.paused && !this.rafId && !this.reducedMotion) {
      this.lastTs = performance.now();
      this._tick();
    }
  }

  _interpolateCohortRateAtU(u) {
    if (this.state.anchorMode === 'purchase') {
      return this.state.smoothedRate * Math.pow(u, 0.72);
    }
    const day = u * this.state.targetDays;
    // Piecewise-linear trajectory across real measured delivery checkpoints (0d -> 30d -> 60d -> 90d -> 180d)
    const pts = [
      { d: 0, r: 0 },
      ...this.windows.map((w) => ({ d: w.window_days, r: w.rate_pct / 100 })),
    ];
    for (let i = 0; i < pts.length - 1; i += 1) {
      if (day <= pts[i + 1].d) {
        const span = Math.max(1, pts[i + 1].d - pts[i].d);
        const f = Math.max(0, (day - pts[i].d) / span);
        return pts[i].r + (pts[i + 1].r - pts[i].r) * f;
      }
    }
    return pts[pts.length - 1]?.r ?? this.state.smoothedRate;
  }

  drawFrame(dt) {
    const ctx = this.ctx;
    if (!ctx) return;

    const sState = this.state;
    sState.time += dt;
    sState.smoothedRate += (sState.activeHorizonRate - sState.smoothedRate) * (this.reducedMotion ? 1 : 0.08);

    const targetPull = sState.pointerActive ? 1 : 0;
    sState.pointerPull += (targetPull - sState.pointerPull) * 0.06;
    if (sState.pointerActive) {
      sState.smoothMouseX += (sState.mouseX - sState.smoothMouseX) * 0.14;
      sState.smoothMouseY += (sState.mouseY - sState.smoothMouseY) * 0.14;
    }

    const W = sState.width;
    const H = sState.height;
    const t = sState.time;
    const rate = sState.smoothedRate;
    const pull = sState.pointerPull;

    ctx.clearRect(0, 0, W, H);

    // Subtle vertical horizon reference ticks at 25%, 50%, 75%
    ctx.strokeStyle = PALETTE.heroBone;
    ctx.globalAlpha = 0.05;
    ctx.lineWidth = 1;
    for (const frac of [0.25, 0.5, 0.75]) {
      const gx = Math.round(W * frac) + 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, 64);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }

    // Highlighted survival strands scale strictly with smoothedRate (min 2, max 5)
    const survivorCount = Math.max(2, Math.round((rate / 0.02) * 5));
    const centerY = H * 0.76;
    const hasPull = pull > 0.01 && sState.smoothMouseX >= 0;

    let markerY = centerY - 24;

    for (let s = 0; s < STRANDS; s += 1) {
      const norm = s / (STRANDS - 1);
      const isSurvivor = s < survivorCount;

      ctx.beginPath();
      for (let i = 0; i <= SAMPLES; i += 1) {
        const u = i / SAMPLES;
        const x = u * W;

        const wave1 = Math.sin(u * 5.2 + t * (0.55 + norm * 0.25) + norm * 4.0) * (18 + norm * 28);
        const wave2 = Math.sin(u * 10.5 - t * 0.42 + norm * 7.2) * (6 + norm * 10);

        const entrySpread = (norm - 0.5) * 90;
        const decayDrop = isSurvivor
          ? -24 + s * 3.5 - u * 18 - ((rate - 0.005) * 4200) * Math.pow(u, 0.85) * 0.012
          : Math.pow(u, 1.45) * (norm * H * 0.48) + entrySpread * (1 - u * 0.35);

        let y = centerY + decayDrop + (wave1 + wave2) * (0.35 + u * 0.65);

        if (hasPull) {
          // Smooth lens: zero at the cursor, fading out in every direction, so strands bend without kinks or crossing.
          const dx = (x - sState.smoothMouseX) / 90;
          const dy = (y - sState.smoothMouseY) / 70;
          y += dy * Math.exp(0.5 - (dx * dx + dy * dy) / 2) * 22 * pull;
        }

        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);

        if (s === 0 && hasPull && Math.abs(x - sState.smoothMouseX) < W / SAMPLES) {
          markerY = y;
        }
      }

      if (isSurvivor) {
        ctx.strokeStyle = s === 0 ? PALETTE.heroCoreVermilion : PALETTE.risoHotRed;
        ctx.globalAlpha = s === 0 ? 0.95 : 0.72;
        ctx.lineWidth = s === 0 ? 2.0 : 1.25;
      } else {
        const alpha = Math.max(0.05, (1 - norm) * 0.24);
        if (s % 3 === 0) {
          ctx.strokeStyle = PALETTE.mRuleMuted;
          ctx.globalAlpha = alpha * 1.15;
        } else {
          ctx.strokeStyle = PALETTE.heroBone;
          ctx.globalAlpha = alpha * 0.72;
        }
        ctx.lineWidth = 0.85;
      }
      ctx.stroke();
    }

    // Interactive vertical timeline scrubber when hovering across canvas
    if (pull > 0.02 && sState.smoothMouseX >= 0 && sState.smoothMouseX <= W) {
      const sx = Math.round(sState.smoothMouseX) + 0.5;
      const uCursor = Math.max(0, Math.min(1, sx / W));
      const dayVal = Math.round(uCursor * sState.targetDays);
      const depthPct = (this._interpolateCohortRateAtU(uCursor) * 100).toFixed(2);
      const label = `DAY ${dayVal} · ${depthPct}% DEPTH`;

      ctx.globalAlpha = Math.min(0.28, pull * 0.28);
      ctx.strokeStyle = PALETTE.heroBone;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, 64);
      ctx.lineTo(sx, H);
      ctx.stroke();

      ctx.globalAlpha = Math.min(0.95, pull);
      ctx.fillStyle = PALETTE.risoHotRed;
      ctx.beginPath();
      ctx.arc(sx, markerY, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '500 12px "IBM Plex Sans", sans-serif';
      const labelW = ctx.measureText(label).width + 14;
      const boxX = sx + 10 + labelW > W - 16 ? sx - labelW - 10 : sx + 10;
      const boxY = Math.max(74, Math.min(H - 120, markerY - 12));

      ctx.fillStyle = PALETTE.heroObsidian;
      ctx.globalAlpha = Math.min(0.88, pull * 0.88);
      ctx.fillRect(boxX, boxY, labelW, 20);
      ctx.strokeStyle = PALETTE.risoSulfur;
      ctx.globalAlpha = Math.min(0.45, pull * 0.45);
      ctx.strokeRect(boxX + 0.5, boxY + 0.5, labelW - 1, 19);

      ctx.fillStyle = PALETTE.heroBone;
      ctx.globalAlpha = Math.min(0.95, pull);
      ctx.fillText(label, boxX + 7, boxY + 13);
    }

    ctx.globalAlpha = 1;
  }

  start() {
    if (!this.ctx) return;
    if (this.reducedMotion) {
      this.drawFrame(0);
      return;
    }
    if (!this.rafId && !this.offscreen && !this.paused) {
      this.lastTs = performance.now();
      this._tick();
    }
  }

  _tick = () => {
    if (this.paused || this.offscreen || this.reducedMotion) {
      this.rafId = 0;
      return;
    }
    const now = performance.now();
    const dtMs = now - this.lastTs;
    this.lastTs = now;

    if (dtMs > 0 && dtMs < 150) {
      this.frameTimes.push(dtMs);
      if (this.frameTimes.length > 180) this.frameTimes.shift();
      const sorted = [...this.frameTimes].sort((a, b) => a - b);
      window.__HERO_PERF__ = {
        samples: sorted.length,
        medianMs: Number(sorted[Math.floor(sorted.length * 0.5)].toFixed(2)),
        p95Ms: Number(sorted[Math.floor(sorted.length * 0.95)].toFixed(2)),
      };
    }

    this.drawFrame(Math.min(dtMs / 1000, 0.05));
    this.rafId = requestAnimationFrame(this._tick);
  };

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibility);
    if (this.hostEl) {
      this.hostEl.removeEventListener('pointermove', this._onPointerMove);
      this.hostEl.removeEventListener('pointerleave', this._onPointerLeave);
    }
  }
}
