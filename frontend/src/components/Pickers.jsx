import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useApp } from '../context.jsx';
import { KIND, KIND_PLURAL } from '../lib/format.js';
import { useDropFit } from '../lib/dropFit.js';

const MAX_OPTIONS = 80;
const up = s => String(s || '').trim().toUpperCase();

// Plain wrapper with a label, for groups of controls (a <label> would forward clicks to the first button).
export function Group({ label, hint, children, className = '' }) {
  return (
    <div className={`group ${className}`}>
      <div className="group-label">{label}</div>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

// Searchable drop-down for one value.
// options: [{ value, label, sub?, search? }]. Type to filter; arrows + Enter or click to choose.
// `name` adds a hidden input so the value is sent with a normal form.
export function SearchSelect({
  value, onChange, options, placeholder = 'Type to search…', name, required, disabled, autoFocus,
  emptyText = 'No matches', clearable = true, id,
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef(null);
  const { anchorRef, listClass, listStyle } = useDropFit(open && !disabled);

  const current = options.find(o => o.value === value);
  const term = q.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!typing || !term) return options.slice(0, MAX_OPTIONS);
    const starts = [], words = [], contains = [];
    for (const o of options) {
      const l = o.label.toLowerCase();
      const hay = `${l} ${o.sub || ''} ${o.search || ''}`.toLowerCase();
      if (l.startsWith(term)) starts.push(o);
      else if (l.split(/[\s(-]+/).some(w => w.startsWith(term))) words.push(o);
      else if (hay.includes(term)) contains.push(o);
    }
    return [...starts, ...words, ...contains].slice(0, MAX_OPTIONS);
  }, [options, term, typing]);
  const total = typing && term ? null : options.length;

  useEffect(() => {
    listRef.current?.querySelector('li.active')?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const pick = o => {
    onChange(o.value);
    setQ('');
    setTyping(false);
    setOpen(false);
  };

  const onKeyDown = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(a => Math.min(a + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
    else if (e.key === 'Escape') { setOpen(false); setTyping(false); setQ(''); }
    else if (e.key === 'Enter') {
      if (open && shown[active]) { e.preventDefault(); pick(shown[active]); }
    }
  };

  return (
    <div className="combo select-combo" ref={anchorRef}>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
        value={typing ? q : current ? current.label : ''}
        placeholder={current ? current.label : placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        spellCheck={false}
        autoComplete="off"
        onChange={e => { setQ(e.target.value); setTyping(true); setOpen(true); setActive(0); }}
        onFocus={e => { setOpen(true); e.target.select(); }}
        onClick={() => setOpen(true)}
        onBlur={() => setTimeout(() => { setOpen(false); setTyping(false); setQ(''); }, 120)}
        onKeyDown={onKeyDown}
      />
      {/* Carries the value in forms and makes the browser's "required" check work. */}
      <input className="combo-required" tabIndex={-1} aria-hidden="true" name={name} value={value || ''}
        required={required} disabled={disabled} onChange={() => {}}
        onInvalid={e => e.target.setCustomValidity(current ? '' : 'Please choose from the list')} />
      {clearable && value && !disabled
        ? <button type="button" className="combo-clear" aria-label="Clear" onMouseDown={e => { e.preventDefault(); onChange(''); }}>×</button>
        : <span className="combo-caret" aria-hidden="true">▾</span>}
      {open && !disabled && (
        <ul className={listClass} style={listStyle} id={listId} role="listbox" ref={listRef}>
          {shown.length ? shown.map((o, i) => (
            <li key={o.value} id={`${listId}-${i}`} role="option" aria-selected={o.value === value}
              className={`${i === active ? 'active' : ''} ${o.value === value ? 'chosen' : ''}`}
              onMouseDown={e => { e.preventDefault(); pick(o); }} onMouseEnter={() => setActive(i)}>
              <span>{o.label}</span>
              {o.sub && <span className="muted">{o.sub}</span>}
            </li>
          )) : <li className="combo-empty">{emptyText}</li>}
          {total != null && total > MAX_OPTIONS && <li className="combo-empty">Showing {MAX_OPTIONS} of {total}. Type to search.</li>}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- districts and police stations

// District list = districts of the police stations (the master list), plus any used for field staff etc.
export function useDistricts() {
  const { meta } = useApp();
  return useMemo(() => {
    const m = new Map();
    for (const h of meta.holders) {
      if (!h.district) continue;
      const k = up(h.district);
      const e = m.get(k) || { value: k, stations: 0 };
      if (h.kind === 'site' && h.active) e.stations++;
      m.set(k, e);
    }
    return [...m.values()].sort((a, b) => a.value.localeCompare(b.value));
  }, [meta.holders]);
}

const stationSub = h => [h.block && up(h.block) !== up(h.district) ? h.block : null, h.code].filter(Boolean).join(' · ');

export function DistrictSelect({ value, onChange, name, required, placeholder = 'Search district…', all, onlyWithStations }) {
  const districts = useDistricts();
  const options = useMemo(() => [
    ...(all ? [{ value: '', label: all }] : []),
    ...districts.filter(d => !onlyWithStations || d.stations)
      .map(d => ({ value: d.value, label: d.value, sub: d.stations ? `${d.stations} stations` : '' })),
  ], [districts, all, onlyWithStations]);
  return <SearchSelect value={up(value)} onChange={onChange} options={options} name={name} required={required}
    placeholder={placeholder} clearable={!all} />;
}

// District drop-down for normal (uncontrolled) forms and dialogs.
export function DistrictField({ name = 'district', defaultValue = '', required, onlyWithStations }) {
  const [v, setV] = useState(up(defaultValue));
  return <DistrictSelect name={name} value={v} onChange={setV} required={required} onlyWithStations={onlyWithStations} />;
}

// District first, then the police stations of that district only.
// Searching a station with no district chosen searches all stations and fills the district in.
export function StationPicker({ value, onChange, name, required, disabled, autoFocus, districtLabel = 'District', stationLabel = 'Police station', hint }) {
  const { meta } = useApp();
  const stations = useMemo(() => meta.holders.filter(h => h.kind === 'site' && (h.active || h.id === value)), [meta.holders, value]);
  const chosen = stations.find(h => h.id === value);
  const [district, setDistrict] = useState(chosen ? up(chosen.district) : '');

  // Keep the district in step when the station is set from outside (e.g. filled in automatically).
  useEffect(() => { if (chosen && up(chosen.district) !== district) setDistrict(up(chosen.district)); }, [chosen]); // eslint-disable-line react-hooks/exhaustive-deps

  const options = useMemo(() => stations
    .filter(h => !district || up(h.district) === district)
    .map(h => ({
      value: h.id, label: h.name,
      sub: district ? stationSub(h) : [h.district, stationSub(h)].filter(Boolean).join(' · '),
      search: `${h.district || ''} ${h.block || ''} ${h.code || ''} ${h.pincode || ''}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label)), [stations, district]);

  const changeDistrict = d => {
    setDistrict(d);
    if (chosen && up(chosen.district) !== d) onChange('');
  };

  return (
    <div className="station-picker">
      <Group label={<>{districtLabel} {required && <span className="req" aria-hidden="true">*</span>}</>}>
        <DistrictSelect value={district} onChange={changeDistrict} onlyWithStations />
      </Group>
      <Group label={<>{stationLabel} {required && <span className="req" aria-hidden="true">*</span>}</>}
        hint={hint ?? (district ? `${options.length} stations in ${district}` : 'Choose a district, or search all stations')}>
        <SearchSelect value={value} onChange={onChange} options={options} name={name} required={required} disabled={disabled}
          autoFocus={autoFocus} placeholder={district ? `Search stations in ${district}…` : 'Search any police station…'}
          emptyText={district ? `No station by that name in ${district}` : 'No station by that name'} />
      </Group>
    </div>
  );
}

// ---------------------------------------------------------------- any holder

// Who / where: choose the type (store, field staff, police station, repair centre), then the holder.
// Police stations use the district -> station picker. If a type has only one holder it is chosen automatically.
export function HolderPicker({ value, onChange, kinds, name, required, label = 'Who has it', hint }) {
  const { meta } = useApp();
  const byId = useMemo(() => new Map(meta.holders.map(h => [h.id, h])), [meta.holders]);
  const usable = kinds.filter(k => meta.holders.some(h => h.kind === k && h.active));
  const [kindSel, setKindSel] = useState(null);
  const valueKind = byId.get(value)?.kind;
  const kind = kindSel && usable.includes(kindSel) ? kindSel : valueKind || usable[0];
  const shownValue = valueKind === kind ? value : '';

  const chooseKind = k => {
    setKindSel(k);
    if (valueKind === k) return;
    const hs = meta.holders.filter(h => h.kind === k && h.active);
    onChange(hs.length === 1 && k !== 'site' ? hs[0].id : '');
  };

  const options = useMemo(() => meta.holders
    .filter(h => h.kind === kind && (h.active || h.id === value))
    .map(h => ({ value: h.id, label: h.name, sub: h.district || '' })), [meta.holders, kind, value]);

  const req = required && <span className="req" aria-hidden="true">*</span>;
  return (
    <div className="holder-picker">
      {usable.length > 1 && (
        <Group label={<>{label} {req}</>}>
          <div className="seg" role="radiogroup">
            {usable.map(k => (
              <button key={k} type="button" role="radio" aria-checked={k === kind}
                className={`seg-btn ${k === kind ? 'active' : ''}`} onClick={() => chooseKind(k)}>{KIND[k]}</button>
            ))}
          </div>
        </Group>
      )}
      {kind === 'site' ? (
        <StationPicker value={shownValue} onChange={onChange} name={name} required={required} hint={hint} />
      ) : (
        <Group label={<>{usable.length > 1 ? KIND[kind] : label} {req}</>} hint={hint}>
          <SearchSelect value={shownValue} onChange={onChange} options={options} name={name} required={required}
            placeholder={`Search ${KIND_PLURAL[kind]?.toLowerCase() || ''}…`} />
        </Group>
      )}
    </div>
  );
}

// Filter version: one search box over every holder (stores, staff, stations, repair centres),
// optionally limited to one district.
export function HolderFilter({ value, onChange, district, name, placeholder = 'Anyone / anywhere' }) {
  const { meta } = useApp();
  const options = useMemo(() => [
    { value: '', label: placeholder },
    ...meta.holders
      .filter(h => !district || up(h.district) === up(district) || h.id === value)
      .map(h => ({
        value: h.id, label: h.name,
        sub: [KIND[h.kind], h.district, h.kind === 'site' ? stationSub(h) : ''].filter(Boolean).join(' · '),
        search: `${h.code || ''} ${h.block || ''}`,
      })),
  ], [meta.holders, district, value, placeholder]);
  return <SearchSelect value={value || ''} onChange={onChange} options={options} name={name} placeholder={placeholder} clearable={false} />;
}
