import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PALETTE } from '../src/palette.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..');
const CLAIMS_PATH = path.join(WEB_DIR, 'src', 'data', 'claims.json');

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const claims = JSON.parse(fs.readFileSync(CLAIMS_PATH, 'utf8'));
const rand = mulberry32(claims.olist.c05_repeat_90d.repeaters);

// Static fallback matte risograph dot cluster sized cleanly for the hero specimen stage box
const total = 320;
const highlightCount = claims.olist.c05_repeat_90d.dots_in_thousand;

const nonRepeatCircles = [];
const vermilionCircles = [];

for (let i = 0; i < total; i += 1) {
  const angle = i * 2.39996323;
  const dist = Math.sqrt((i + 0.5) / total);
  const cx = 400 + Math.cos(angle) * dist * 310 + (rand() - 0.5) * 28;
  const cy = 280 + Math.sin(angle) * dist * 205 + (rand() - 0.5) * 24;
  const isV = i < highlightCount;
  const r = isV ? (9.0 + rand() * 2.5).toFixed(1) : (5.0 + rand() * 3.8).toFixed(1);
  if (isV) {
    vermilionCircles.push(
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${PALETTE.risoVermilion}" stroke="${PALETTE.inkBlack}" stroke-width="1.3" />`,
    );
  } else {
    const fill = rand() < 0.55 ? PALETTE.risoCobalt : PALETTE.paperStone;
    nonRepeatCircles.push(
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${fill}" stroke="${PALETTE.inkBlack}" stroke-width="1" />`,
    );
  }
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 560" role="img" aria-label="Static risograph poster of 1,000 eligible buyer dots with 11 repeat buyers highlighted in vermilion">
  <rect width="800" height="560" fill="${PALETTE.stockBone}" fill-opacity="0" />
  ${nonRepeatCircles.join('\n  ')}
  ${vermilionCircles.join('\n  ')}
</svg>\n`;

const outPath = path.join(WEB_DIR, 'public', 'bead-poster.svg');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, svg, 'utf8');
console.log(`Generated ${outPath}: ${Buffer.byteLength(svg, 'utf8')} bytes`);
