import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..');

// Master 13-color archival palette for any NEW or CHANGED elements
export const MASTER_ALLOWLIST = [
  '#F2EEE6',
  '#E8E2D6',
  '#F7F4EE',
  '#CFC7B8',
  '#9E9687',
  '#1A1917',
  '#666158',
  '#C6492E',
  '#A83B24',
  '#2B4C65',
  '#2D6A58',
  '#8F2D22',
  '#A66E22',
];

// Existing owner-approved off-allowlist tones locked in prior sections (Obsidian hero, Lime, Sage, Press Black, Cobalt dots)
export const EXISTING_APPROVED_ALLOWLIST = [
  ...MASTER_ALLOWLIST,
  '#F5F1E8',
  '#ECE6DA',
  '#111110',
  '#57534B',
  '#CBC3B4',
  '#E83820',
  '#B82814',
  '#1D428A',
  '#1B6B54',
  '#D8D1C5',
  '#111214',
  '#191B1F',
  '#9A968E',
  '#2E3138',
  '#FF4426',
  '#E5FF3B',
  '#E3EAE1',
  '#D6E0D3',
  '#B2BFB0',
  '#090A0C',
  '#EFECE4',
  '#FF7A59',
  '#426694',
  '#4272B2',
];

export const ALLOWLIST = EXISTING_APPROVED_ALLOWLIST;
const MASTER_SET = new Set(MASTER_ALLOWLIST.map((h) => h.toUpperCase()));
const ALLOW_SET = new Set(ALLOWLIST.map((h) => h.toUpperCase()));

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r, g, b) {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function srgbToLinear(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

// OKLab perceptual coordinates for accurate palette distance
function rgbToOklab(r, g, b) {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

function oklabDist(rgb1, rgb2) {
  const a = rgbToOklab(...rgb1);
  const b = rgbToOklab(...rgb2);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function walkSourceFiles() {
  const files = [];
  const candidates = [
    path.join(WEB_DIR, 'index.html'),
    path.join(WEB_DIR, 'vite.config.js'),
    path.join(WEB_DIR, 'scripts', 'html_builders.mjs'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) files.push(c);
  }
  const walkDir = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkDir(full);
      } else if (/\.(js|mjs|css|glsl|vert|frag|svg|html)$/i.test(entry.name)) {
        files.push(full);
      }
    }
  };
  walkDir(path.join(WEB_DIR, 'src'));
  walkDir(path.join(WEB_DIR, 'public'));
  walkDir(path.join(WEB_DIR, 'type-test'));
  return files;
}

function normalizeHex(raw) {
  const clean = raw.toUpperCase();
  if (clean.length === 4) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  if (clean.length === 9) {
    return clean.slice(0, 7);
  }
  return clean;
}

function scanSources() {
  const files = walkSourceFiles();
  const violations = [];
  const offMasterReport = [];
  let totalChecked = 0;

  const hexRe = /#[0-9a-fA-F]{3,8}\b/g;
  const rgbRe = /rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})(?:\s*[,/]\s*[0-9.]+%?)?\s*\)/gi;
  const hslRe = /hsla?\([^)]+\)/gi;

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(WEB_DIR, file);
    const lines = content.split(/\r?\n/);

    lines.forEach((line, idx) => {
      const cleanLine = line.replace(/%23/g, '#');
      let m;
      while ((m = hexRe.exec(cleanLine)) !== null) {
        const raw = m[0];
        if (raw.length !== 4 && raw.length !== 7 && raw.length !== 9) continue;
        const norm = normalizeHex(raw);
        totalChecked += 1;
        if (!ALLOW_SET.has(norm)) {
          violations.push({ file: rel, line: idx + 1, token: raw, normalized: norm });
        } else if (!MASTER_SET.has(norm)) {
          offMasterReport.push({ file: rel, line: idx + 1, normalized: norm });
        }
      }
      while ((m = rgbRe.exec(cleanLine)) !== null) {
        const hex = rgbToHex(Number(m[1]), Number(m[2]), Number(m[3]));
        totalChecked += 1;
        if (!ALLOW_SET.has(hex)) {
          violations.push({ file: rel, line: idx + 1, token: m[0], normalized: hex });
        } else if (!MASTER_SET.has(hex)) {
          offMasterReport.push({ file: rel, line: idx + 1, normalized: hex });
        }
      }
      while ((m = hslRe.exec(cleanLine)) !== null) {
        totalChecked += 1;
        violations.push({ file: rel, line: idx + 1, token: m[0], normalized: 'HSL_DISALLOWED' });
      }
    });
  }

  return { filesScanned: files.length, totalChecked, violations, offMasterReport };
}

// Pure-Node PNG reader (supports standard 8-bit RGB/RGBA PNGs produced by Chrome)
function decodePng(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = buf.subarray(0, 8);
  if (!sig.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error(`Not a valid PNG: ${filePath}`);
  }
  let pos = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idatParts = [];

  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatParts.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  const raw = zlib.inflateSync(Buffer.concat(idatParts));
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!bpp) throw new Error(`Unsupported PNG colorType ${colorType}`);

  const stride = width * bpp;
  const recon = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const val = raw[rowIn + x];
      const left = x >= bpp ? recon[rowOut + x - bpp] : 0;
      const up = y > 0 ? recon[(y - 1) * stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? recon[(y - 1) * stride + x - bpp] : 0;
      let out;
      if (filter === 0) out = val;
      else if (filter === 1) out = (val + left) & 0xff;
      else if (filter === 2) out = (val + up) & 0xff;
      else if (filter === 3) out = (val + Math.floor((left + up) / 2)) & 0xff;
      else {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        out = (val + pr) & 0xff;
      }
      recon[rowOut + x] = out;
    }
  }
  return { width, height, bpp, data: recon };
}

function analyzeHeroPng(pngPath) {
  const { width, height, bpp, data } = decodePng(pngPath);
  const buckets = new Map();
  const sampleStep = 2;
  let totalSamples = 0;

  for (let y = 0; y < height; y += sampleStep) {
    for (let x = 0; x < width; x += sampleStep) {
      const i = (y * width + x) * bpp;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // Quantize to 12-unit bins so anti-aliased shades cluster cleanly without merging distinct accents
      const qr = Math.min(255, Math.round(r / 12) * 12);
      const qg = Math.min(255, Math.round(g / 12) * 12);
      const qb = Math.min(255, Math.round(b / 12) * 12);
      const key = `${qr},${qg},${qb}`;
      let entry = buckets.get(key);
      if (!entry) {
        entry = { sumR: 0, sumG: 0, sumB: 0, count: 0 };
        buckets.set(key, entry);
      }
      entry.sumR += r;
      entry.sumG += g;
      entry.sumB += b;
      entry.count += 1;
      totalSamples += 1;
    }
  }

  const allowRgbs = ALLOWLIST.map((hex) => ({ hex, rgb: hexToRgb(hex) }));
  const sorted = Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const dominant = sorted.map((c) => {
    const avgRgb = [c.sumR / c.count, c.sumG / c.count, c.sumB / c.count];
    const hex = rgbToHex(...avgRgb);
    let best = allowRgbs[0];
    let bestDist = Infinity;
    for (const cand of allowRgbs) {
      const d = oklabDist(avgRgb, cand.rgb);
      if (d < bestDist) {
        bestDist = d;
        best = cand;
      }
    }
    const rgbDist = Math.hypot(
      avgRgb[0] - best.rgb[0],
      avgRgb[1] - best.rgb[1],
      avgRgb[2] - best.rgb[2],
    );
    return {
      dominant_hex: hex,
      share_pct: Number(((c.count / totalSamples) * 100).toFixed(2)),
      nearest_allowlisted: best.hex,
      oklab_dist: Number(bestDist.toFixed(4)),
      rgb_dist: Number(rgbDist.toFixed(1)),
      flagged: bestDist > 0.08,
    };
  });

  return { pngPath: path.relative(WEB_DIR, pngPath), width, height, totalSamples, dominant };
}

function main() {
  const args = new Set(process.argv.slice(2));
  const scan = scanSources();
  console.log(`=== PALETTE SOURCE SCAN (${scan.filesScanned} files, ${scan.totalChecked} color literals) ===`);
  if (scan.violations.length > 0) {
    console.error('FAIL: Disallowed color literals found:');
    for (const v of scan.violations) {
      console.error(`  ${v.file}:${v.line} -> ${v.token} (${v.normalized})`);
    }
    process.exit(1);
  }
  console.log('PASS: 0 unapproved color literals. Report-only off-13-color matches in existing locked sections:', scan.offMasterReport.length);

  const heroFlagIdx = process.argv.indexOf('--hero-png');
  const heroPng =
    heroFlagIdx !== -1 && process.argv[heroFlagIdx + 1]
      ? path.resolve(process.argv[heroFlagIdx + 1])
      : path.join(WEB_DIR, 'screenshots', 'hero-1440.png');

  if (args.has('--hero') || heroFlagIdx !== -1) {
    if (!fs.existsSync(heroPng)) {
      console.error(`Hero screenshot not found: ${heroPng}`);
      process.exit(1);
    }
    const rep = analyzeHeroPng(heroPng);
    console.log(`\n=== HERO 1440px TOP-6 DOMINANT COLORS (${rep.pngPath}, ${rep.width}x${rep.height}) ===`);
    console.log('Rank | Dominant | Share%  | Nearest Allowlisted | OKLab dist | RGB dist | Flag');
    rep.dominant.forEach((d, idx) => {
      console.log(
        `  #${idx + 1} | ${d.dominant_hex}  | ${String(d.share_pct).padStart(5)}% | ${d.nearest_allowlisted}             | ${d.oklab_dist.toFixed(4)}     | ${String(d.rgb_dist).padStart(5)}    | ${d.flagged ? 'FLAGGED' : 'OK'}`,
      );
    });
    if (rep.dominant.some((d) => d.flagged)) {
      console.error('FAIL: Dominant hero color exceeds OKLab distance threshold (> 0.08).');
      process.exit(1);
    }
  }
}

main();
