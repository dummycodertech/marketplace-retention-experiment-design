import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..');
const SHOTS_DIR = path.join(WEB_DIR, 'screenshots');
const CLAIMS_PATH = path.join(WEB_DIR, 'src', 'data', 'claims.json');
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

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.ws.close();
  }
}

async function sampleRafFrameTimes(cdp, count = 70) {
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: `new Promise(resolve => {
      const deltas = [];
      let prev = performance.now();
      function step(now) {
        deltas.push(now - prev);
        prev = now;
        if (deltas.length < ${count}) requestAnimationFrame(step);
        else {
          const valid = deltas.slice(2).sort((a, b) => a - b);
          resolve({
            samples: valid.length,
            medianMs: Number(valid[Math.floor(valid.length * 0.5)].toFixed(2)),
            p95Ms: Number(valid[Math.floor(valid.length * 0.95)].toFixed(2)),
            glPerf: window.__GL_PERF__ || null
          });
        }
      }
      requestAnimationFrame(step);
    })`,
    awaitPromise: true,
    returnByValue: true,
  });
  return result.value;
}

async function snap(cdp, name) {
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOTS_DIR, name), Buffer.from(shot.data, 'base64'));
}

async function scrollInto(cdp, selector, block = 'start') {
  await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return;
      if (window.__LENIS__ && ${JSON.stringify(block)} === 'start') {
        const y = el.getBoundingClientRect().top + window.scrollY - 16;
        window.__LENIS__.scrollTo(y, { immediate: true });
        window.scrollTo(0, y);
      } else {
        el.scrollIntoView({ behavior: 'instant', block: ${JSON.stringify(block)} });
      }
      window.__FUNNEL_DEBUG__?.refreshScroll?.();
    })()`,
  });
}

async function main() {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const claims = JSON.parse(fs.readFileSync(CLAIMS_PATH, 'utf8'));
  const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'olist-paper3d-'));

  const viteProc = spawn(
    process.execPath,
    [path.join(WEB_DIR, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'],
    { cwd: WEB_DIR, stdio: 'pipe' },
  );

  let chromeProc;
  let cdp;
  try {
    await waitForHttp(PREVIEW_URL, 15000);

    chromeProc = spawn(
      CHROME_EXE,
      [
        '--headless=new',
        '--use-gl=angle',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--no-first-run',
        '--no-default-browser-check',
        '--remote-debugging-port=9222',
        `--user-data-dir=${tmpProfile}`,
        PREVIEW_URL,
      ],
      { stdio: 'pipe' },
    );

    await waitForHttp('http://127.0.0.1:9222/json/list', 15000);
    const targets = await (await fetch('http://127.0.0.1:9222/json/list')).json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    cdp = new CDP(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    // =========================================================================
    // 1. DESKTOP 1440x900
    // =========================================================================
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.reload', { ignoreCache: true });
    await sleep(1000);

    // Sweep cursor across parametric obsidian hero field and test interactive horizon + anchor HUD transitions
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 520, y: 420 });
    await sleep(120);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 820, y: 440 });
    const desktopHeroPerf = await sampleRafFrameTimes(cdp, 65);

    const { result: hudInteractionCheck } = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const num = () => document.getElementById('hero-num')?.textContent;
        const rate = () => document.getElementById('hero-rate-val')?.textContent;
        const elig = () => document.getElementById('tele-eligible')?.textContent;
        document.querySelector('[data-horizon-days="30"]')?.click();
        const at30 = { num: num(), rate: rate(), elig: elig() };
        document.querySelector('[data-horizon-days="180"]')?.click();
        const at180 = { num: num(), rate: rate(), elig: elig() };
        document.getElementById('anchor-purchase-btn')?.click();
        const atPurch = { num: num(), rate: rate(), elig: elig() };
        document.querySelector('[data-horizon-days="90"]')?.click();
        const back90 = { num: num(), rate: rate(), elig: elig() };
        return { at30, at180, atPurch, back90 };
      })()`,
      returnByValue: true,
    });
    await sleep(450);

    const { result: desktopCheck } = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const tb = document.getElementById('hero-top-bar').getBoundingClientRect();
        const hl = document.getElementById('hero-thesis-block').getBoundingClientRect();
        const hr = document.getElementById('hero-telemetry-rail').getBoundingClientRect();
        const wm = document.getElementById('hero-wordmark').getBoundingClientRect();
        const noIntersect = (a, b) => (a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
        return {
          hasWebGL: document.documentElement.classList.contains('has-webgl'),
          hasCanvas2d: Boolean(document.getElementById('hero-ribbon-canvas')),
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          heroOverlap: !(noIntersect(tb, hl) && noIntersect(hl, wm) && noIntersect(hr, wm) && noIntersect(hl, hr)),
          hudInteractionCheck: ${JSON.stringify(null)} || undefined,
          stocks: {
            heroBg: getComputedStyle(document.getElementById('hero')).backgroundColor,
            funnelBg: getComputedStyle(document.getElementById('funnel')).backgroundColor,
            sageBg: getComputedStyle(document.getElementById('ab-hillstrom')).backgroundColor,
            pressBg: getComputedStyle(document.getElementById('peeking')).backgroundColor
          }
        };
      })()`,
      returnByValue: true,
    });
    desktopCheck.value.hudInteractionCheck = hudInteractionCheck;
    await snap(cdp, 'hero-1440.png');

    // Measure scroll frame times across Funnel -> Repeat -> Peeking
    const scrollPerfPromise = sampleRafFrameTimes(cdp, 70);
    for (let s = 1; s <= 6; s += 1) {
      await cdp.send('Runtime.evaluate', { expression: `window.scrollTo(0, ${s * 380})` });
      await sleep(110);
    }
    const desktopScrollPerf = await scrollPerfPromise;

    // Funnel mid-pin (Stage 3: 93,350 unique buyers inside #funnel-pin-area pin spacer)
    await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const el = document.getElementById('funnel-pin-area') || document.getElementById('funnel');
        const pinParent = el.parentElement?.classList.contains('pin-spacer') ? el.parentElement : el;
        const top = pinParent.getBoundingClientRect().top + window.scrollY;
        window.scrollTo(0, top + 1260);
      })()`,
    });
    await sleep(900);
    const { result: funnelCheck } = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const fh = document.getElementById('funnel-stage-heading').getBoundingClientRect();
        const fs = document.getElementById('funnel-bead-stage').getBoundingClientRect();
        return {
          title: document.getElementById('funnel-stage-heading')?.textContent?.trim(),
          funnelOverlap: !(fh.right <= fs.left || fh.left >= fs.right || fh.bottom <= fs.top || fh.top >= fs.bottom)
        };
      })()`,
      returnByValue: true,
    });
    const funnelMidTitle = funnelCheck;
    await snap(cdp, 'funnel-1440.png');

    // Repeat-windows wave ribbon
    await scrollInto(cdp, '#repeat-windows', 'start');
    await sleep(1400);
    await snap(cdp, 'ribbon-1440.png');

    // A/B Hillstrom
    await scrollInto(cdp, '#ab-hillstrom', 'start');
    await sleep(1800);
    await snap(cdp, 'ab-1440.png');

    // Peeking satin cloth + counter
    await scrollInto(cdp, '#peeking', 'start');
    await sleep(1600);
    const { result: peekingCheck } = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const bars = Array.from(document.querySelectorAll('#peeking-ladder .ladder-bar-fill')).map(el => Number(el.getAttribute('width')));
        return {
          counter: document.getElementById('peeking-counter')?.textContent,
          barWidths: bars,
          barsStrictlyDistinctAndEscalating: bars.length === 11 && bars[0] < bars[1] && bars[10] > bars[1] * 3
        };
      })()`,
      returnByValue: true,
    });
    const peekingVal = peekingCheck;
    await snap(cdp, 'peeking-1440.png');

    await scrollInto(cdp, '#ask-the-data', 'start');
    await sleep(1000);
    await snap(cdp, 'ask-1440.png');

    // =========================================================================
    // 2. MOBILE 390x844 + 4x CPU THROTTLED PROFILE
    // =========================================================================
    await cdp.send('Runtime.evaluate', { expression: 'history.scrollRestoration = "manual"; window.scrollTo(0, 0);' });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1.5,
      mobile: true,
    });
    await cdp.send('Page.reload', { ignoreCache: true });
    await sleep(900);
    await cdp.send('Runtime.evaluate', { expression: 'window.__LENIS__?.scrollTo(0, { immediate: true }); window.scrollTo(0, 0);' });
    await sleep(450);

    const mobileHeroPerf = await sampleRafFrameTimes(cdp, 50);
    await snap(cdp, 'hero-390.png');

    const { result: mobileCheck } = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const tb = document.getElementById('hero-top-bar').getBoundingClientRect();
        const hl = document.getElementById('hero-thesis-block').getBoundingClientRect();
        const wm = document.getElementById('hero-wordmark').getBoundingClientRect();
        const noIntersect = (a, b) => (a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
        return {
          scrollY: Math.round(window.scrollY),
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          mobileHeroOverlap: !(noIntersect(tb, hl) && noIntersect(hl, wm))
        };
      })()`,
      returnByValue: true,
    });

    const mobScrollPerfPromise = sampleRafFrameTimes(cdp, 50);
    for (let s = 1; s <= 5; s += 1) {
      await cdp.send('Runtime.evaluate', { expression: `window.scrollTo(0, ${s * 340})` });
      await sleep(110);
    }
    const mobileScrollPerf = await mobScrollPerfPromise;

    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

    // Mobile scenes
    await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const el = document.getElementById('funnel-pin-area') || document.getElementById('funnel');
        const pinParent = el.parentElement?.classList.contains('pin-spacer') ? el.parentElement : el;
        const top = pinParent.getBoundingClientRect().top + window.scrollY;
        window.scrollTo(0, top + 1180);
      })()`,
    });
    await sleep(700);
    await snap(cdp, 'funnel-390.png');

    await scrollInto(cdp, '#repeat-windows', 'start');
    await sleep(1300);
    await snap(cdp, 'ribbon-390.png');

    await scrollInto(cdp, '#ab-hillstrom', 'start');
    await sleep(1500);
    await snap(cdp, 'ab-390.png');

    await scrollInto(cdp, '#peeking', 'start');
    await sleep(1500);
    await snap(cdp, 'peeking-390.png');

    // =========================================================================
    // 3. REDUCED MOTION (1440x900)
    // =========================================================================
    await cdp.send('Runtime.evaluate', { expression: 'history.scrollRestoration = "manual"; window.scrollTo(0, 0);' });
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await cdp.send('Page.reload', { ignoreCache: true });
    await sleep(500);
    await cdp.send('Runtime.evaluate', { expression: 'window.scrollTo(0, 0);' });
    await sleep(350);
    await snap(cdp, 'reduced-motion.png');

    // =========================================================================
    // 4. NO-WEBGL FALLBACK (1440x900)
    // =========================================================================
    await cdp.send('Emulation.setEmulatedMedia', { features: [] });
    const { identifier: noGlScript } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        const orig = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(type, ...rest) {
          if (String(type).includes('webgl')) return null;
          return orig.call(this, type, ...rest);
        };
      })();`,
    });
    await cdp.send('Page.reload', { ignoreCache: true });
    await sleep(600);
    await cdp.send('Runtime.evaluate', { expression: 'window.__LENIS__?.scrollTo(0, { immediate: true }); window.scrollTo(0, 0);' });
    await sleep(250);
    const { result: noWebglCheck } = await cdp.send('Runtime.evaluate', {
      expression: `({
        noWebglClass: document.documentElement.classList.contains('no-webgl'),
        heroCanvasDisplay: getComputedStyle(document.getElementById('hero-ribbon-canvas')).display,
        funnelFrameDisplay: getComputedStyle(document.getElementById('funnel-bead-stage')).display
      })`,
      returnByValue: true,
    });
    await snap(cdp, 'no-webgl.png');
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: noGlScript });

    // =========================================================================
    // 5. NO-JS FALLBACK (1440x900)
    // =========================================================================
    await cdp.send('Emulation.setScriptExecutionDisabled', { value: true });
    await cdp.send('Page.reload', { ignoreCache: true });
    await sleep(500);
    await cdp.send('Runtime.evaluate', { expression: 'window.scrollTo(0, 0);' }).catch(() => {});
    await sleep(150);
    const { result: noJsCheck } = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const txt = document.body.innerText;
        const req = [
          ${JSON.stringify(claims.olist.c01_raw_orders.display)},
          ${JSON.stringify(claims.olist.c02_delivered_orders.display)},
          ${JSON.stringify(claims.olist.c04_eligible_customers.display)},
          ${JSON.stringify(claims.olist.c05_repeat_90d.repeaters_display)},
          ${JSON.stringify(claims.olist.c05_repeat_90d.rate_display)},
          ${JSON.stringify(claims.olist.c06_windows[0].rate_display)},
          ${JSON.stringify(claims.olist.c06_windows[1].rate_display)},
          ${JSON.stringify(claims.olist.c06_windows[3].rate_display)},
          ${JSON.stringify(claims.hillstrom.all_arms[0].rate_display)},
          ${JSON.stringify(claims.hillstrom.all_arms[1].rate_display)},
          ${JSON.stringify(claims.hillstrom.all_arms[2].rate_display)},
          ${JSON.stringify(claims.simulations.peeking.fp_rate_display)},
          ${JSON.stringify(claims.simulations.fixed_horizon.fp_rate_display)}
        ];
        return {
          allRequiredPresent: req.every(s => txt.includes(s)),
          missing: req.filter(s => !txt.includes(s)),
          heroFallbackDisplay: getComputedStyle(document.querySelector('.hero-fallback-svg')).display
        };
      })()`,
      returnByValue: true,
    });
    await snap(cdp, 'no-js.png');

    console.log(
      JSON.stringify(
        {
          desktopCheck,
          desktopHeroPerf,
          desktopScrollPerf,
          funnelMidTitle,
          peekingVal,
          mobileCheck,
          mobileHeroPerf,
          mobileScrollPerf,
          noWebglCheck,
          noJsCheck,
        },
        null,
        2,
      ),
    );
  } finally {
    try { cdp?.close(); } catch {}
    try { chromeProc?.kill('SIGKILL'); } catch {}
    try { viteProc?.kill('SIGKILL'); } catch {}
    await sleep(350);
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
