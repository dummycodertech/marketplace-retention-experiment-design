import './mono-test.css';

const MODE_DESCS = {
  jetbrains: 'Mode 1: JetBrains Mono Variable (39.5 KB Latin WOFF2, OFL-1.1) active for SQL, file paths, micro-labels, and sample comparison table.',
  dm: 'Mode 2: DM Mono (29.1 KB Latin WOFF2, OFL-1.1) active across SQL, micro-labels, and comparison table.',
  martian: 'Mode 3: Martian Mono (20.5 KB Latin WOFF2, OFL-1.1) active across SQL, micro-labels, and comparison table.',
  spline: 'Mode 4: Spline Sans Mono (25.1 KB Latin WOFF2, OFL-1.1) active across SQL, micro-labels, and comparison table.',
  nomono: 'Mode 5 (Production Rule): JetBrains Mono reserved strictly for SQL, file paths & <=24ch eyebrows while table cells render in IBM Plex Sans tabular-nums (0 extra KB).',
};

function updateStatus(mode) {
  const el = document.getElementById('mode-status');
  if (el) el.textContent = MODE_DESCS[mode] || MODE_DESCS.jetbrains;
}

document.addEventListener('DOMContentLoaded', () => {
  const body = document.body;
  const btns = Array.from(document.querySelectorAll('[data-mode-btn]'));
  const params = new URLSearchParams(window.location.search);
  const initial = Object.keys(MODE_DESCS).includes(params.get('mode')) ? params.get('mode') : 'jetbrains';
  body.setAttribute('data-mode', initial);
  btns.forEach((b) => {
    const on = b.getAttribute('data-mode-btn') === initial;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  updateStatus(initial);

  btns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-mode-btn');
      body.setAttribute('data-mode', m);
      btns.forEach((b) => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      updateStatus(m);
    });
  });
});
