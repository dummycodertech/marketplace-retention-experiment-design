import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..');
const CHROME_EXE = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PREVIEW_URL = 'http://127.0.0.1:4173/';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function runCmd(cmd, args, env) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: WEB_DIR, env, shell: true, stdio: 'pipe' });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => { stdout += d.toString(); });
    p.stderr.on('data', (d) => { stderr += d.toString(); });
    p.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`Exit ${code}: ${stderr.slice(-800)}`));
    });
  });
}

function summarizeReport(jsonPath) {
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const cats = {};
  for (const [k, v] of Object.entries(data.categories || {})) {
    cats[k] = Math.round((v.score ?? 0) * 100);
  }
  const keyAudits = ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index', 'color-contrast'];
  const details = {};
  for (const id of keyAudits) {
    const a = data.audits?.[id];
    if (a) details[id] = { score: a.score, displayValue: a.displayValue };
  }
  const failing = Object.values(data.audits || {})
    .filter((a) => a.score !== null && a.score < 1 && a.scoreDisplayMode !== 'informative')
    .map((a) => ({ id: a.id, score: a.score, title: a.title, displayValue: a.displayValue }));
  return { scores: cats, metrics: details, nonPerfect: failing };
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'olist-lh-'));
  const mobJson = path.join(tmpDir, 'mobile.json');
  const deskJson = path.join(tmpDir, 'desktop.json');
  const env = { ...process.env, CHROME_PATH: CHROME_EXE };

  const viteProc = spawn(
    process.execPath,
    [path.join(WEB_DIR, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'],
    { cwd: WEB_DIR, stdio: 'pipe' },
  );

  try {
    await waitForHttp(PREVIEW_URL, 15000);
    const chromeFlags = '--chrome-flags="--headless=new --no-first-run --no-default-browser-check --disable-gpu"';

    await runCmd(
      'npx',
      [
        '--yes',
        'lighthouse',
        PREVIEW_URL,
        '--only-categories=performance,accessibility,best-practices,seo',
        '--output=json',
        `--output-path=${mobJson}`,
        '--quiet',
        chromeFlags,
      ],
      env,
    );

    await runCmd(
      'npx',
      [
        '--yes',
        'lighthouse',
        PREVIEW_URL,
        '--preset=desktop',
        '--only-categories=performance,accessibility,best-practices,seo',
        '--output=json',
        `--output-path=${deskJson}`,
        '--quiet',
        chromeFlags,
      ],
      env,
    );

    const mobile = summarizeReport(mobJson);
    const desktop = summarizeReport(deskJson);
    console.log(JSON.stringify({ mobile, desktop }, null, 2));
  } finally {
    try { viteProc.kill('SIGKILL'); } catch {}
    await sleep(300);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
