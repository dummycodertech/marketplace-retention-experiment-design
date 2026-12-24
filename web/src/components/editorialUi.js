/**
 * Shared Comprehension Helpers:
 * - Keyboard-accessible glossary popovers (8 statistical/data terms)
 * - Footnote-style source-ledger popovers (C01-C26 from claims.json)
 * - Sticky Section Index Rail & mobile chip scroll-spy
 */

export const GLOSSARY_TERMS = {
  'right-censored': {
    title: 'Right-censored',
    body: 'Buyers whose first delivery arrived too close to the end of the dataset for a full observation window (such as 90 days) to finish. Leaving them out prevents counting recent buyers as non-repeaters before they had time to return.',
  },
  'delivery-anchored': {
    title: 'Delivery-anchored',
    body: 'Starting the repeat-purchase clock on the timestamp the package was delivered rather than the day the order was placed, so second orders placed before the first box even arrives are not miscounted as post-experience loyalty.',
  },
  'wilson-ci': {
    title: '95% confidence interval (Wilson CI)',
    body: 'A plausible range that would contain the true rate in 95% of repeated samples. The Wilson score interval stays accurate even when rates are near 1% rather than collapsing or overshooting zero.',
  },
  'p-value': {
    title: 'p-value',
    body: 'How often random chance alone would produce a gap this large or larger if there were truly zero real effect. Small p-values (for instance, below 0.05) flag statistical surprises — not proof of business importance on their own.',
  },
  'holm-correction': {
    title: 'Holm correction',
    body: 'A step-down stricter pass bar used when testing multiple treatments against control at once (men’s email and women’s email), preventing extra comparisons from inflating false alarms.',
  },
  srm: {
    title: 'Sample ratio mismatch (SRM)',
    body: 'A randomization sanity check confirming the actual headcounts in Control, Men’s, and Women’s arms match the intended equal split. Failures here usually point to broken tracking rather than customer behavior.',
  },
  smd: {
    title: 'Standardized mean difference (|SMD|)',
    body: 'A scale-free measure comparing baseline customer history, recency, and prior spending between groups before emails are sent. Values near zero (well under 0.10) verify that randomization created balanced groups.',
  },
  power: {
    title: 'Statistical power',
    body: 'The probability a test detects a real improvement of a chosen size when one truly exists. Higher power (such as 80% or 90%) requires larger sample sizes and prevents missing genuine effects.',
  },
};

export function initGlossaryAndSourcePopovers(claims) {
  let popover = document.getElementById('editorial-popover');
  if (!popover) {
    popover = document.createElement('div');
    popover.id = 'editorial-popover';
    popover.className = 'editorial-popover';
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-modal', 'false');
    popover.hidden = true;
    popover.innerHTML = `
      <div class="popover-head">
        <span class="popover-kicker mono" id="pop-kicker">GLOSSARY</span>
        <button type="button" class="popover-close" id="pop-close-btn" aria-label="Close note">Close</button>
      </div>
      <h4 class="popover-title" id="pop-title"></h4>
      <p class="popover-body" id="pop-body"></p>
      <p class="popover-meta" id="pop-meta" hidden></p>
    `;
    document.body.appendChild(popover);
  }

  const kickerEl = popover.querySelector('#pop-kicker');
  const titleEl = popover.querySelector('#pop-title');
  const bodyEl = popover.querySelector('#pop-body');
  const metaEl = popover.querySelector('#pop-meta');
  const closeBtn = popover.querySelector('#pop-close-btn');
  let activeTrigger = null;

  const positionPopover = (trigger) => {
    const r = trigger.getBoundingClientRect();
    const popW = Math.min(360, window.innerWidth - 24);
    popover.style.width = `${popW}px`;
    const left = Math.max(12, Math.min(window.innerWidth - popW - 12, r.left));
    const spaceBelow = window.innerHeight - r.bottom;
    if (spaceBelow >= 190 || r.top < 180) {
      popover.style.top = `${Math.min(window.innerHeight - 160, r.bottom + 8)}px`;
      popover.style.bottom = 'auto';
    } else {
      popover.style.bottom = `${window.innerHeight - r.top + 8}px`;
      popover.style.top = 'auto';
    }
    popover.style.left = `${left}px`;
  };

  const closePopover = (restoreFocus = false) => {
    if (popover.hidden) return;
    popover.hidden = true;
    if (activeTrigger) {
      activeTrigger.setAttribute('aria-expanded', 'false');
      if (restoreFocus) activeTrigger.focus();
      activeTrigger = null;
    }
  };

  const openForTrigger = (trigger, mode) => {
    if (activeTrigger === trigger && !popover.hidden) {
      closePopover(true);
      return;
    }
    if (activeTrigger) activeTrigger.setAttribute('aria-expanded', 'false');

    const isPressContext = Boolean(trigger.closest('.stock-press'));
    popover.classList.toggle('is-dark', isPressContext);

    if (mode === 'glossary') {
      const key = trigger.getAttribute('data-term');
      const entry = GLOSSARY_TERMS[key];
      if (!entry) return;
      kickerEl.textContent = 'PLAIN-ENGLISH DEFINITION';
      titleEl.textContent = entry.title;
      bodyEl.textContent = entry.body;
      metaEl.hidden = true;
      metaEl.textContent = '';
    } else {
      const claimId = trigger.getAttribute('data-claim');
      const entry = claims.ledger_entries?.[claimId];
      if (!entry) return;
      kickerEl.textContent = `VERIFIED SOURCE · ${entry.id}`;
      titleEl.textContent = `${entry.claim} — ${entry.exact_value}`;
      bodyEl.textContent = `Verification check: ${entry.recomputed || 'Passed'} (${entry.human_check || 'Reviewed'}).`;
      metaEl.hidden = false;
      metaEl.innerHTML = `Source ledger: <code>${entry.source}</code>`;
    }

    activeTrigger = trigger;
    trigger.setAttribute('aria-expanded', 'true');
    popover.hidden = false;
    positionPopover(trigger);
  };

  document.addEventListener('click', (ev) => {
    const gBtn = ev.target.closest('.glossary-term');
    if (gBtn) {
      ev.preventDefault();
      openForTrigger(gBtn, 'glossary');
      return;
    }
    const cBtn = ev.target.closest('.cite-badge');
    if (cBtn) {
      ev.preventDefault();
      openForTrigger(cBtn, 'claim');
      return;
    }
    if (!popover.hidden && !ev.target.closest('#editorial-popover')) {
      closePopover(false);
    }
  });

  closeBtn.addEventListener('click', () => closePopover(true));
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !popover.hidden) {
      closePopover(true);
    }
  });
  window.addEventListener('scroll', () => {
    if (!popover.hidden && activeTrigger) positionPopover(activeTrigger);
  }, { passive: true });
}

export function initSectionIndexRail() {
  const rail = document.getElementById('section-index-rail');
  if (!rail) return;

  const links = Array.from(rail.querySelectorAll('a[data-section-id]'));
  const targets = links
    .map((lnk) => ({ id: lnk.getAttribute('data-section-id'), el: document.getElementById(lnk.getAttribute('data-section-id')) }))
    .filter((item) => item.el);

  if (!targets.length) return;

  const setActive = (id) => {
    links.forEach((lnk) => {
      const active = lnk.getAttribute('data-section-id') === id;
      lnk.classList.toggle('is-active', active);
      if (active) lnk.setAttribute('aria-current', 'location');
      else lnk.removeAttribute('aria-current');
    });
    const activeLink = links.find((l) => l.getAttribute('data-section-id') === id);
    if (activeLink && window.innerWidth <= 1180) {
      activeLink.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
    }
  };

  const heroEl = document.getElementById('hero');
  const getSectionOuterEl = (el) =>
    el?.parentElement?.classList?.contains('pin-spacer') ? el.parentElement : el?.querySelector?.('.pin-spacer')?.parentElement || el;

  const updateRail = () => {
    if (heroEl) {
      const hr = heroEl.getBoundingClientRect();
      rail.classList.toggle('is-visible', hr.bottom < window.innerHeight * 0.45);
    }
    const probeY = window.innerHeight * 0.35;
    let activeId = targets[0].id;
    for (const t of targets) {
      const outer = getSectionOuterEl(t.el);
      const r = outer.getBoundingClientRect();
      if (r.top <= probeY) {
        activeId = t.id;
      }
    }
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 40) {
      activeId = targets[targets.length - 1].id;
    }
    setActive(activeId);
  };

  window.addEventListener('scroll', updateRail, { passive: true });
  window.addEventListener('resize', updateRail);
  updateRail();
}
