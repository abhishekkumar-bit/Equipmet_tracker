import { useId, useMemo, useRef, useState } from 'react';
import { CondChip, StatusChip } from './ui.jsx';
import { useDropFit } from '../lib/dropFit.js';

const MAX_OPTIONS = 60;

// Searchable drop-down of units. Picks several units; chosen ones are listed below with a remove button.
// Typing an exact serial (or scanning a barcode) and pressing Enter adds it straight away.
// onNotFound(code): optional, called for an Enter on a serial that is not in `units`
// (e.g. a scanned unit of another device type) instead of showing "not found".
export default function UnitPicker({ units, selected, onChange, placeholder = 'Search or scan serial no.', emptyText, autoFocus, onNotFound }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [msg, setMsg] = useState('');
  const inputRef = useRef(null);
  const arrowed = useRef(false); // the user picked an option with the arrow keys
  const listId = useId();
  const { anchorRef, listClass, listStyle } = useDropFit(open);

  const chosenIds = useMemo(() => new Set(selected.map(u => u.id)), [selected]);
  const term = q.trim().toLowerCase();
  const options = useMemo(() => {
    const avail = units.filter(u => !chosenIds.has(u.id));
    if (!term) return avail.slice(0, MAX_OPTIONS);
    const starts = [], contains = [];
    for (const u of avail) {
      const s = u.serial.toLowerCase();
      if (s.startsWith(term)) starts.push(u);
      else if (s.includes(term) || [u.holder, u.site, u.model, u.district].some(x => x && x.toLowerCase().includes(term))) contains.push(u);
    }
    return [...starts, ...contains].slice(0, MAX_OPTIONS);
  }, [units, chosenIds, term]);

  const add = u => {
    onChange([...selected, u]);
    setQ('');
    setActive(0);
    setMsg('');
    inputRef.current?.focus();
  };

  const onKeyDown = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); arrowed.current = true; setOpen(true); setActive(a => Math.min(a + 1, options.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); arrowed.current = true; setActive(a => Math.max(a - 1, 0)); }
    else if (e.key === 'Escape') { setOpen(false); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (!term) return;
      const exact = units.find(u => u.serial.toLowerCase() === term);
      if (exact) {
        if (chosenIds.has(exact.id)) { setMsg(`${exact.serial} is already in the list`); setQ(''); return; }
        add(exact);
      } else if (open && options[active] && (arrowed.current || !onNotFound)) {
        add(options[active]);
      } else if (onNotFound) {
        // Not a serial of this device type: let the page look it up everywhere (scanned codes land here).
        setQ('');
        onNotFound(q.trim());
      } else if (open && options[active]) {
        add(options[active]);
      } else {
        setMsg(`“${q.trim()}” not found for this device type`);
      }
    }
  };

  return (
    <div className="unit-picker">
      <div className="combo" ref={anchorRef}>
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
          value={q}
          placeholder={placeholder}
          autoFocus={autoFocus}
          spellCheck={false}
          autoComplete="off"
          onChange={e => { setQ(e.target.value); setOpen(true); setActive(0); setMsg(''); arrowed.current = false; }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        <span className="combo-caret" aria-hidden="true">▾</span>
        {open && (
          <ul className={listClass} style={listStyle} id={listId} role="listbox">
            {options.length ? options.map((u, i) => (
              <li
                key={u.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? 'active' : ''}
                onMouseDown={e => { e.preventDefault(); add(u); }}
                onMouseEnter={() => setActive(i)}
              >
                <b className="mono">{u.serial}</b>
                <StatusChip status={u.status} />
                <CondChip condition={u.condition} />
                <span className="muted">{u.holder}{u.site && u.site !== u.holder ? ` · ${u.site}` : ''}</span>
              </li>
            )) : <li className="combo-empty">{units.length ? 'No matching units' : (emptyText || 'No units of this type')}</li>}
          </ul>
        )}
      </div>
      {msg && <p className="form-error">{msg}</p>}

      {selected.length > 0 && (
        <ul className="picked">
          {selected.map((u, i) => (
            <li key={u.id}>
              <span className="serial-no">{i + 1}</span>
              <b className="mono">{u.serial}</b>
              <StatusChip status={u.status} />
              <CondChip condition={u.condition} />
              <span className="muted">{u.holder}{u.site && u.site !== u.holder ? ` · ${u.site}` : ''}</span>
              <button type="button" className="serial-remove" title="Remove" aria-label={`Remove ${u.serial}`}
                onClick={() => onChange(selected.filter(x => x.id !== u.id))}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
