import './type-test.css';

const STACK_DESCS = {
  a: 'Stack A active: Source Serif 4 Variable (opsz, 246.6 KB Latin WOFF2) + IBM Plex Sans (93.2 KB Latin WOFF2) · License: OFL-1.1.',
  b: 'Stack B active: Spectral (400/600, 43.6 KB Latin WOFF2) + Public Sans Variable (26.2 KB Latin WOFF2) · License: OFL-1.1.',
  c: 'Stack C active (Site Default): Newsreader Variable (opsz, 272.3 KB Latin WOFF2) + IBM Plex Sans (93.2 KB) + JetBrains Mono Variable (39.5 KB) · License: OFL-1.1.',
};

function updateMeta(stackKey) {
  const el = document.getElementById('stack-meta-summary');
  if (el) el.textContent = STACK_DESCS[stackKey] || STACK_DESCS.c;
}

document.addEventListener('DOMContentLoaded', () => {
  const body = document.body;
  const stackBtns = Array.from(document.querySelectorAll('[data-stack-btn]'));
  const weightBtns = Array.from(document.querySelectorAll('[data-weight-btn]'));
  const wordmark = document.getElementById('preview-wordmark');

  const params = new URLSearchParams(window.location.search);
  const initialStack = ['a', 'b', 'c'].includes(params.get('stack')) ? params.get('stack') : 'c';
  body.setAttribute('data-stack', initialStack);
  stackBtns.forEach((b) => {
    const active = b.getAttribute('data-stack-btn') === initialStack;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  updateMeta(initialStack);

  stackBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.getAttribute('data-stack-btn');
      body.setAttribute('data-stack', k);
      stackBtns.forEach((b) => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      updateMeta(k);
    });
  });

  weightBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const w = btn.getAttribute('data-weight-btn');
      if (wordmark) wordmark.style.setProperty('--spec-weight', w);
      weightBtns.forEach((b) => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
  });
});
