import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildPrecomputedFunnelEnsemble,
  computeBandRadii,
  computeFunnelBeadPlan,
  computePlateGeometry,
  evaluateFunnelAtProgress,
} from '../src/funnel/funnelModel.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..');
const claims = JSON.parse(fs.readFileSync(path.join(WEB_DIR, 'src', 'data', 'claims.json'), 'utf8'));
const derived = JSON.parse(fs.readFileSync(path.join(WEB_DIR, 'src', 'data', 'derived.json'), 'utf8'));

describe('Funnel bead allocation & geometry model', () => {
  it('allocates 1,000 beads via Hamilton largest-remainder rounding matching Olist drops', () => {
    const plan = computeFunnelBeadPlan(claims, derived, 1000);
    expect(plan.counts).toEqual({
      undelivered: 30,
      merged: 31,
      censored: 109,
      non_return: 821,
      returner: 9,
    });
    const total = Object.values(plan.counts).reduce((a, b) => a + b, 0);
    expect(total).toBe(1000);
    expect(plan.stageCounts).toEqual([1000, 970, 939, 830, 9]);
  });

  it('maintains >= 24px gap between side columns and silhouette across all target widths', () => {
    for (const [w, h] of [
      [1440, 620],
      [1366, 510],
      [1280, 470],
      [1920, 760],
      [768, 720],
      [390, 560],
    ]) {
      const L = computePlateGeometry(w, h, derived);
      const wideMaxX = L.bands[0].topX2;
      expect(L.rightColX - wideMaxX).toBeGreaterThanOrEqual(24);
      if (!L.compact) {
        expect(L.bands[0].topX1 - (L.leftColX + L.leftColW)).toBeGreaterThanOrEqual(24);
      }
      expect(L.tray.x + L.tray.w).toBeLessThanOrEqual(L.rightColX - 24 + 0.5);
    }
  });

  it('keeps bands bounded and radiussed continuously from stage 1 to zoomed stage 5', () => {
    const ensemble = buildPrecomputedFunnelEnsemble(claims, derived, 1000, 907);
    const layout = computePlateGeometry(1080, 520, derived);
    const radii = computeBandRadii(layout, ensemble.plan.stageCounts);
    expect(radii[4]).toBeGreaterThan(radii[3]);

    for (const u of [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1.0]) {
      const state = evaluateFunnelAtProgress(ensemble, layout, u);
      expect(state.beads.length).toBe(1000);
      for (const b of state.beads) {
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x).toBeLessThanOrEqual(layout.rightColX - 18);
        expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.y).toBeLessThanOrEqual(layout.height);
      }
    }
  });
});
