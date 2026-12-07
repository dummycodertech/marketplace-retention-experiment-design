import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..');

const CLAIMS_PATH = path.join(WEB_DIR, 'src', 'data', 'claims.json');
const DERIVED_PATH = path.join(WEB_DIR, 'src', 'data', 'derived.json');
const EXAMPLES_PATH = path.join(WEB_DIR, 'src', 'data', 'examples.json');
const METRICS_PATH = path.join(WEB_DIR, 'src', 'data', 'metrics.json');
const DIST_HTML_PATH = path.join(WEB_DIR, 'dist', 'index.html');

for (const p of [CLAIMS_PATH, DERIVED_PATH, EXAMPLES_PATH, METRICS_PATH, DIST_HTML_PATH]) {
  if (!fs.existsSync(p)) {
    throw new Error(`check_numbers missing required file: ${path.relative(WEB_DIR, p)}`);
  }
}

const allowedTokens = new Set();

function addNumericTokens(val) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    const abs = Math.abs(val);
    allowedTokens.add(String(abs));
    allowedTokens.add(String(Math.round(abs)));
    allowedTokens.add(abs.toFixed(1));
    allowedTokens.add(abs.toFixed(2));
    allowedTokens.add(abs.toFixed(4));
    allowedTokens.add(abs.toLocaleString('en-US'));
    return;
  }
  if (typeof val === 'string') {
    const matches = val.match(/\d[\d,]*(?:\.\d+)?/g) || [];
    for (const m of matches) {
      const clean = m.replace(/,/g, '');
      allowedTokens.add(m);
      allowedTokens.add(clean);
      const n = Number(clean);
      if (Number.isFinite(n)) {
        allowedTokens.add(String(n));
        allowedTokens.add(n.toFixed(1));
        allowedTokens.add(n.toFixed(2));
      }
    }
    return;
  }
  if (Array.isArray(val)) {
    val.forEach(addNumericTokens);
  } else if (val && typeof val === 'object') {
    Object.values(val).forEach(addNumericTokens);
  }
}

addNumericTokens(JSON.parse(fs.readFileSync(CLAIMS_PATH, 'utf8')));
addNumericTokens(JSON.parse(fs.readFileSync(DERIVED_PATH, 'utf8')));
addNumericTokens(JSON.parse(fs.readFileSync(EXAMPLES_PATH, 'utf8')));
addNumericTokens(JSON.parse(fs.readFileSync(METRICS_PATH, 'utf8')));

// Structural & technical UI whitelist ONLY (ordinals, dataset years, axis ticks, query/prompt caps, star scale 1-5)
const WHITELIST = [
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '12', '14', '15', '18', '20',
  '25', '26', '30', '60', '64', '90', '100', '180', '200', '250', '300', '500', '1000', '1,000',
  '0.0', '0.5', '1.0', '1.5', '2.0', '5.0', '2016', '2017', '2018', '2026',
  '1-2', '4-5', '1-5', '1-3', '4-7', '01', '02', '03', '04', '05', '06', '07', '08', '09',
  '11', // EX03/hero/ledger repeat count & 11-26 look labels
  '0.05', '10', // nominal alpha 0.05
];
WHITELIST.forEach((w) => allowedTokens.add(w));

// Extract visible HTML text from built index.html (strip head, styles, scripts, svg tags/attributes, and attributes)
const distHtml = fs.readFileSync(DIST_HTML_PATH, 'utf8');
const bodyMatch = distHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i);
const bodyHtml = bodyMatch ? bodyMatch[1] : distHtml;
const visibleText = bodyHtml
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<path\b[^>]*>/gi, ' ')
  .replace(/<rect\b[^>]*>/gi, ' ')
  .replace(/<line\b[^>]*>/gi, ' ')
  .replace(/<circle\b[^>]*>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&[a-z0-9#]+;/gi, ' ');

const foundNums = visibleText.match(/\d[\d,]*(?:\.\d+)?/g) || [];
const untraced = [];
for (const raw of foundNums) {
  const clean = raw.replace(/,/g, '');
  if (allowedTokens.has(raw) || allowedTokens.has(clean)) continue;
  // Also allow scientific-notation mantissa/exponent splits like 3.05e-13
  if (allowedTokens.has(String(Number(clean)))) continue;
  untraced.push(raw);
}

// Check interactive component/main source files for hard-coded headline numbers
const srcFilesToCheck = [
  path.join(WEB_DIR, 'index.html'),
  path.join(WEB_DIR, 'src', 'main.js'),
];
const forbiddenInline = /\b(99,441|96,470|82,502|1\.0994|0\.5303|0\.8548|1\.7442|1\.9201|1\.2531|0\.8837|0\.5726|19\.60|16,574|1467\.89|79\.29)\b/;
const sourceViolations = [];
for (const f of srcFilesToCheck) {
  if (!fs.existsSync(f)) continue;
  const txt = fs.readFileSync(f, 'utf8');
  const m = txt.match(forbiddenInline);
  if (m) sourceViolations.push(`${path.relative(WEB_DIR, f)} contains hard-coded metric ${m[0]}`);
}

if (untraced.length > 0 || sourceViolations.length > 0) {
  console.error('FAIL: check_numbers.mjs detected untraced or hard-coded numbers:');
  if (untraced.length) console.error('  Untraced tokens in dist/index.html:', [...new Set(untraced)]);
  if (sourceViolations.length) console.error('  Source hard-coding:', sourceViolations);
  process.exit(1);
}

console.log(`PASS: check_numbers.mjs verified ${foundNums.length} numeric tokens in dist/index.html against claims/derived/examples/metrics.`);
