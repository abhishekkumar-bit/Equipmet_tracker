import { useEffect, useRef } from 'react';

// One input per serial number. A new empty box is always kept at the end;
// Enter (also sent by barcode scanners) moves to the next box.
// Pasting several serials (lines / commas) fills several boxes at once.
// renderStatus(value) (optional) shows a line of info next to each box, e.g. where the unit is now.
export default function SerialInputs({ values, onChange, renderStatus, autoFocus = false }) {
  const refs = useRef([]);
  const focusNext = useRef(null);

  useEffect(() => {
    if (focusNext.current != null) {
      refs.current[focusNext.current]?.focus();
      focusNext.current = null;
    }
  });

  // Always end with exactly one empty box.
  const tidy = list => {
    const out = [...list];
    while (out.length > 1 && out[out.length - 1] === '' && out[out.length - 2] === '') out.pop();
    if (out[out.length - 1] !== '') out.push('');
    return out;
  };

  const counts = {};
  for (const v of values) {
    const k = v.trim().toUpperCase();
    if (k) counts[k] = (counts[k] || 0) + 1;
  }

  const setAt = (i, v) => onChange(tidy(values.map((x, j) => (j === i ? v : x))));

  const remove = i => {
    const next = values.filter((_, j) => j !== i);
    onChange(tidy(next.length ? next : ['']));
    focusNext.current = Math.max(0, i - 1);
  };

  const onKeyDown = (e, i) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (values[i].trim()) focusNext.current = i + 1;
      onChange(tidy(values));
    } else if (e.key === 'Backspace' && values[i] === '' && i > 0) {
      e.preventDefault();
      remove(i);
    }
  };

  const onPaste = (e, i) => {
    const text = e.clipboardData.getData('text');
    if (!/[\n,;\t]/.test(text.trim())) return; // single serial: normal paste
    e.preventDefault();
    const parts = text.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
    const next = [...values.slice(0, i), ...parts, ...values.slice(i + 1).filter(Boolean)];
    focusNext.current = i + parts.length;
    onChange(tidy(next));
  };

  return (
    <div className={`serial-inputs ${renderStatus ? 'list' : ''}`}>
      {values.map((v, i) => {
        const dup = v.trim() && counts[v.trim().toUpperCase()] > 1;
        const isLast = i === values.length - 1;
        return (
          <div key={i} className={`serial-row ${dup ? 'dup' : ''}`}>
            <span className="serial-no">{i + 1}</span>
            <input
              ref={el => { refs.current[i] = el; }}
              value={v}
              onChange={e => setAt(i, e.target.value)}
              onKeyDown={e => onKeyDown(e, i)}
              onPaste={e => onPaste(e, i)}
              placeholder={isLast ? 'Scan or type serial no.' : ''}
              spellCheck={false}
              autoComplete="off"
              maxLength={80}
              aria-label={`Serial number ${i + 1}`}
              autoFocus={autoFocus && i === 0}
            />
            {!isLast && (
              <button type="button" className="serial-remove" onClick={() => remove(i)} aria-label={`Remove serial ${i + 1}`} title="Remove">×</button>
            )}
            {renderStatus && v.trim() && <div className="serial-status">{dup ? <span className="bad">Entered twice</span> : renderStatus(v)}</div>}
          </div>
        );
      })}
    </div>
  );
}
