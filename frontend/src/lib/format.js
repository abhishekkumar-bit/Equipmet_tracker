export const todayStr = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

// YYYY-MM-DD (or ISO timestamp) -> DD-MM-YYYY
export const fmtDate = d => (d ? String(d).slice(0, 10).split('-').reverse().join('-') : '');

export const qs = params =>
  new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v !== '' && v != null)).toString();

export const formData = form => Object.fromEntries(new FormData(form));

export function parseSerials(text) {
  const seen = new Set();
  const out = [];
  for (const s of String(text || '').split(/[\s,;]+/)) {
    const t = s.trim();
    if (t && !seen.has(t.toUpperCase())) { seen.add(t.toUpperCase()); out.push(t); }
  }
  return out;
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const KIND = { store: 'Store', person: 'Field staff', site: 'Police station', repair: 'Repair centre' };
export const KIND_PLURAL = { store: 'Stores', person: 'Field staff', site: 'Police stations', repair: 'Repair centres' };
export const ALL_KINDS = ['store', 'person', 'site', 'repair'];
// Status filter options. "In Field" = with field staff or at a police station.
export const STATUSES = ['In Store', 'With Staff', 'In Field', 'Under Repair', 'Scrapped'];

// Police stations show their district, and the block when it differs (e.g. a GRP station).
export const holderLabel = h => {
  if (h.kind !== 'site' || !h.district) return h.name;
  const extra = h.block && h.block.toUpperCase() !== h.district.toUpperCase() && /^GRP|SOG/i.test(h.block) ? `, ${h.block}` : '';
  return `${h.name} (${h.district}${extra})`;
};
