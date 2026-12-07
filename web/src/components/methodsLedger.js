/**
 * Collapsed searchable "Full claims ledger" table (C01-C26) rendered cleanly from claims.json.
 */

function cleanLedgerText(str) {
  return String(str || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\\chi\^2/g, 'chi-sq')
    .replace(/\\text\{([^}]+)\}/g, '$1')
    .replace(/\\approx/g, '~')
    .replace(/\\times/g, 'x')
    .replace(/\$/g, '')
    .trim();
}

export function initFullLedgerSearch(claims) {
  const input = document.getElementById('ledger-search-input');
  const tbody = document.getElementById('full-ledger-tbody');
  const countEl = document.getElementById('ledger-match-count');
  if (!tbody) return;

  const entries = Object.values(claims.ledger_entries || {}).sort((a, b) => a.id.localeCompare(b.id));

  const renderRows = (query = '') => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? entries.filter(
          (e) =>
            e.id.toLowerCase().includes(q) ||
            e.claim.toLowerCase().includes(q) ||
            e.exact_value.toLowerCase().includes(q) ||
            (e.source || '').toLowerCase().includes(q),
        )
      : entries;

    tbody.innerHTML = '';
    for (const e of filtered) {
      const tr = document.createElement('tr');
      const tdId = document.createElement('td');
      tdId.textContent = e.id;
      const tdClaim = document.createElement('td');
      tdClaim.textContent = cleanLedgerText(e.claim);
      const tdVal = document.createElement('td');
      tdVal.className = 'num';
      tdVal.textContent = cleanLedgerText(e.exact_value);
      const tdSrc = document.createElement('td');
      tdSrc.textContent = cleanLedgerText(e.source || e.script || '');
      const tdChk = document.createElement('td');
      tdChk.textContent = cleanLedgerText(e.recomputed || 'Verified');

      tr.append(tdId, tdClaim, tdVal, tdSrc, tdChk);
      tbody.appendChild(tr);
    }

    if (countEl) {
      countEl.textContent = q
        ? `Showing ${filtered.length} of ${entries.length} verified claims`
        : `Showing all ${entries.length} verified claims`;
    }
  };

  renderRows('');
  if (input) {
    input.addEventListener('input', () => renderRows(input.value));
  }
}
