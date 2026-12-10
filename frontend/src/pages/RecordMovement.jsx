import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { useLoad } from '../lib/useLoad.js';
import { fmtDate, holderLabel, plural, todayStr } from '../lib/format.js';
import { Field, PageHead } from '../components/ui.jsx';
import { HolderPicker, StationPicker } from '../components/Pickers.jsx';
import UnitPicker from '../components/UnitPicker.jsx';
import { beep, findBySerial, useScan } from '../scanner.jsx';

const live = u => u.condition !== 'Scrapped';
const inStoreWorking = u => u.holder_kind === 'store' && u.condition === 'Working';
const inField = u => ['person', 'site'].includes(u.holder_kind);

// Every action, which units it applies to, and what it needs.
const ACTIONS = {
  dispatch:    { label: 'Dispatch', desc: 'Send to field staff or a police station', ok: inStoreWorking, to: ['person', 'site'], toLabel: 'Send to' },
  replacement: { label: 'Replacement', desc: 'Send working units, take faulty ones back', ok: inStoreWorking },
  return:      { label: 'Return to store', desc: 'Back from the field', ok: u => inField(u) && live(u), to: ['store'], toLabel: 'Store',
                 cond: [['Working', 'Working'], ['Faulty', 'Faulty']] },
  repair_out:  { label: 'Send for repair', desc: 'To CP Plus, Prostarm…', ok: u => u.holder_kind !== 'repair' && live(u), to: ['repair'], toLabel: 'Repair centre' },
  repair_in:   { label: 'Repair received', desc: 'Back from the repair centre', ok: u => u.holder_kind === 'repair' && live(u), to: ['store'], toLabel: 'Store',
                 cond: [['Working', 'Repaired (working)'], ['Faulty', 'Still faulty'], ['Scrapped', 'Scrapped']] },
  transfer:    { label: 'Transfer', desc: 'Any other move', ok: live, to: ['store', 'person', 'site', 'repair'], toLabel: 'Move to' },
  condition:   { label: 'Condition update', desc: 'Stopped working / fixed on site', ok: () => true,
                 cond: [['Working', 'Working'], ['Faulty', 'Faulty'], ['Scrapped', 'Scrapped']] },
};

// The most likely action for these units.
function suggest(units) {
  const u = units[0];
  if (!live(u)) return 'condition';
  if (u.holder_kind === 'store') return u.condition === 'Working' ? 'dispatch' : 'repair_out';
  if (u.holder_kind === 'repair') return 'repair_in';
  return 'return';
}

const Req = () => <span className="req" aria-hidden="true">*</span>;

export default function RecordMovement() {
  const { meta, toast, reloadMeta } = useApp();
  const [params] = useSearchParams();
  const today = todayStr();
  const holderById = useMemo(() => new Map(meta.holders.map(h => [h.id, h])), [meta.holders]);
  const stores = meta.holders.filter(h => h.kind === 'store' && h.active);
  const repairs = meta.holders.filter(h => h.kind === 'repair' && h.active);

  const [typeId, setTypeId] = useState('');
  const [selected, setSelected] = useState([]);
  const [inSelected, setInSelected] = useState([]);
  const [chosen, setChosen] = useState(null);
  // null = not touched yet, so the automatic suggestion is used; '' = cleared by the user.
  const [to, setTo] = useState(null);
  const [site, setSite] = useState(null);
  const [cond, setCond] = useState('');
  const [storeSel, setStoreSel] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // All units of the chosen device type (reloaded after each save so statuses are current).
  const unitsState = useLoad(() => (typeId ? api(`/api/units?type=${typeId}`) : Promise.resolve([])), [typeId]);
  const typeUnits = unitsState.data || [];

  // Opened from a unit's page (?serial=...): pick its type and the unit automatically.
  useEffect(() => {
    const serial = params.get('serial');
    if (!serial) return;
    api('/api/units/lookup', { method: 'POST', body: { serials: [serial] } })
      .then(r => { const u = r.found[0]; if (u) { setTypeId(u.item_type_id); setSelected([u]); } })
      .catch(() => {});
  }, [params]);

  // Barcode reader: add the scanned unit, switching to its device type if nothing is picked yet.
  // During a replacement, a unit from the field goes into "faulty units coming back".
  const addScanned = async code => {
    let u;
    try { u = await findBySerial(code); } catch (err) { beep(false); toast(err.message, 'error'); return; }
    if (!u) { beep(false); toast(`${code} is not in the system. Add it under Add stock first.`, 'error'); return; }
    const has = list => list.some(x => x.id === u.id);
    if (has(selected) || has(inSelected)) { beep(false); toast(`${u.serial} is already in the list`, 'error'); return; }
    if (action === 'replacement' && inField(u) && u.item_type_id === typeId) {
      setInSelected(s => (has(s) ? s : [...s, u]));
    } else if (u.item_type_id !== typeId) {
      if (selected.length) {
        beep(false);
        toast(`${u.serial} is a ${u.item_type}. Save these ${meta.itemTypes.find(t => t.id === typeId)?.name || ''} units first.`, 'error');
        return;
      }
      setTypeId(u.item_type_id);
      setInSelected([]);
      setChosen(null);
      setSelected([u]);
    } else {
      setSelected(s => (has(s) ? s : [...s, u]));
    }
    beep(true);
    toast(`Scanned ${u.serial}`);
  };
  useScan(addScanned);

  const pickType = id => {
    if (id === typeId) return;
    setTypeId(id);
    setSelected([]);
    setInSelected([]);
    setChosen(null);
  };

  // ---- which actions fit the chosen units
  const valid = selected.length ? Object.keys(ACTIONS).filter(k => selected.every(ACTIONS[k].ok)) : [];
  const suggested = valid.length ? (valid.includes(suggest(selected)) ? suggest(selected) : valid[0]) : null;
  const action = chosen && valid.includes(chosen) ? chosen : suggested;
  const def = action ? ACTIONS[action] : null;

  // Start fresh details whenever the action changes.
  useEffect(() => { setTo(null); setSite(null); setCond(''); setStoreSel(''); setError(''); }, [action]);

  // ---- automatic defaults
  const autoTo = (() => {
    if (!def) return '';
    if (def.to?.length === 1 && def.to[0] === 'store' && stores.length === 1) return stores[0].id;
    if (action === 'repair_out') {
      // Match the repair centre to the brand, e.g. CP Plus -> CP Plus Service Centre.
      const brands = [...new Set(selected.map(u => (u.brand || '').toLowerCase()).filter(Boolean))];
      if (brands.length === 1) {
        const m = repairs.filter(r => r.name.toLowerCase().includes(brands[0]) || brands[0].includes(r.name.toLowerCase()));
        if (m.length === 1) return m[0].id;
      }
      if (repairs.length === 1) return repairs[0].id;
    }
    if (action === 'replacement') {
      // Field staff and police station come from the faulty units being returned.
      const staff = [...new Set(inSelected.filter(u => u.holder_kind === 'person').map(u => u.holder_id))];
      if (staff.length === 1) return staff[0];
    }
    return '';
  })();
  const autoSite = (() => {
    if (action === 'replacement') {
      const sites = [...new Set(inSelected.map(u => u.site_id).filter(Boolean))];
      if (sites.length === 1) return sites[0];
    }
    return '';
  })();

  const toId = to ?? autoTo;
  const siteId = site ?? autoSite;
  const toHolder = holderById.get(toId);
  const needsSite = action === 'replacement' || ((action === 'dispatch' || action === 'transfer') && toHolder?.kind === 'person');
  const storeForFaulty = stores.length === 1 ? stores[0].id : storeSel;

  // Units that can come back in a replacement: same type, with field staff or at a police station.
  const returnable = typeUnits.filter(u => inField(u) && live(u));

  // ---- what is still missing before saving
  const problems = [];
  if (!typeId) problems.push('Choose the device type.');
  else if (!selected.length) problems.push('Choose at least one serial number.');
  else if (!valid.length) problems.push('These units are in different places. Record them separately.');
  if (def) {
    if (action === 'replacement' && !inSelected.length) problems.push('Choose the faulty units coming back.');
    if ((def.to || action === 'replacement') && !toId) problems.push(`Choose ${action === 'replacement' ? 'the field staff member' : def.toLabel.toLowerCase()}.`);
    if (needsSite && !siteId) problems.push('Choose the police station.');
    if (action === 'replacement' && !storeForFaulty) problems.push('Choose the store for the faulty units.');
    if (def.cond && !cond) problems.push('Choose the condition.');
  }
  const canSave = Boolean(def) && !problems.length && !busy;

  // ---- one-line summary of what will be saved
  const summary = (() => {
    if (!canSave) return null;
    const typeName = meta.itemTypes.find(t => t.id === typeId)?.name || 'unit';
    const n = `${selected.length} ${typeName}${selected.length === 1 ? '' : 's'}`;
    const where = toHolder ? holderLabel(toHolder) : '';
    const st = siteId && holderById.get(siteId) ? ` for ${holderLabel(holderById.get(siteId))}` : '';
    const when = ` on ${fmtDate(date)}`;
    switch (action) {
      case 'dispatch': return `Send ${n} to ${where}${st}${when}.`;
      case 'replacement': return `Send ${n} to ${where}${st} and take ${inSelected.length} faulty back to the store${when}.`;
      case 'return': return `Return ${n} to ${where} as ${cond}${when}.`;
      case 'repair_out': return `Send ${n} to ${where} for repair${when}.`;
      case 'repair_in': return `Receive ${n} from repair into ${where} as ${cond}${when}.`;
      case 'transfer': return `Move ${n} to ${where}${st}${when}.`;
      case 'condition': return `Mark ${n} as ${cond}${when}.`;
      default: return null;
    }
  })();

  async function save(e) {
    e.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError('');
    const serials = selected.map(u => u.serial);
    try {
      const res = action === 'replacement'
        ? await api('/api/replacements', { method: 'POST', body: {
          date, note, to_holder_id: toId, site_id: siteId, store_id: storeForFaulty,
          out_serials: serials, in_serials: inSelected.map(u => u.serial) } })
        : await api('/api/movements', { method: 'POST', body: {
          type: action, date, note, serials, to_holder_id: def.to ? toId : undefined,
          site_id: needsSite ? siteId : undefined, condition: def.cond ? cond : undefined } });
      toast(`Saved: ${plural(res.count, 'unit')} updated`);
      setSelected([]);
      setInSelected([]);
      setChosen(null);
      setNote('');
      unitsState.reload();
      reloadMeta().catch(() => {});
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHead title="Record movement" />
      <form onSubmit={save}>
        <section className="card step">
          <h2><span className="step-no">1</span> Device type</h2>
          <p className="hint scan-hint">Or just scan a barcode: the device type and unit are picked for you.</p>
          <div className="choices types">
            {meta.itemTypes.map(t => (
              <button key={t.id} type="button" className={`choice ${t.id === typeId ? 'active' : ''}`}
                onClick={() => pickType(t.id)} aria-pressed={t.id === typeId}>
                <b>{t.name}</b>
                <span>{plural(t.units, 'unit')}</span>
              </button>
            ))}
          </div>
        </section>

        {typeId && (
          <section className="card step">
            <h2><span className="step-no">2</span> Serial numbers</h2>
            <p className="hint">Pick from the list, type to search, or scan. Add as many as you need.</p>
            {unitsState.error
              ? <p className="form-error">{unitsState.error.message}</p>
              : <UnitPicker units={typeUnits} selected={selected} onChange={setSelected} autoFocus onNotFound={addScanned}
                  emptyText={unitsState.loading ? 'Loading…' : 'No units of this type yet. Add them under Add stock.'} />}
          </section>
        )}

        {selected.length > 0 && valid.length > 0 && (
          <section className="card step">
            <h2><span className="step-no">3</span> What happened?</h2>
            <div className="choices">
              {valid.map(k => (
                <button key={k} type="button" className={`choice ${k === action ? 'active' : ''}`} onClick={() => setChosen(k)} aria-pressed={k === action}>
                  <b>{ACTIONS[k].label}</b>
                  <span>{ACTIONS[k].desc}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {def && (
          <section className="card step">
            <h2><span className="step-no">4</span> Details</h2>

            {action === 'replacement' && (
              <div className="sub">
                <b>Faulty units coming back <Req /></b>
                <p className="hint">The field staff member and police station fill in automatically from the faulty unit.</p>
                <UnitPicker units={returnable} selected={inSelected} onChange={setInSelected}
                  placeholder="Search or scan the faulty unit" emptyText="No units of this type are in the field" />
              </div>
            )}

            {(def.to || action === 'replacement') && (
              <div className="sub">
                <HolderPicker value={toId} onChange={setTo} required
                  kinds={action === 'replacement' ? ['person'] : def.to}
                  label={action === 'replacement' ? 'Field staff' : def.toLabel}
                  hint={to == null && autoTo ? 'Filled in automatically. Change it if needed.' : null} />
              </div>
            )}
            {needsSite && (
              <div className="sub">
                <StationPicker value={siteId} onChange={setSite} required
                  stationLabel={action === 'replacement' ? 'Police station' : 'For police station'}
                  hint={site == null && autoSite ? 'Filled in automatically from the faulty unit.' : undefined} />
              </div>
            )}

            <div className="form-grid">
              {action === 'replacement' && stores.length > 1 && (
                <div className="picker-row">
                  <HolderPicker value={storeForFaulty || ''} onChange={setStoreSel} kinds={['store']} required label="Faulty units go to" />
                </div>
              )}
              <Field label={<>Date <Req /></>}>
                <input type="date" value={date} max={today} onChange={e => setDate(e.target.value)} required />
              </Field>
            </div>

            {def.cond && (
              <div className="sub">
                <b>Condition now <Req /></b>
                <div className="seg" role="radiogroup">
                  {def.cond.map(([v, l]) => (
                    <button key={v} type="button" role="radio" aria-checked={cond === v}
                      className={`seg-btn ${cond === v ? 'active' : ''} ${v === 'Working' ? 'ok' : v === 'Faulty' ? 'bad' : ''}`}
                      onClick={() => setCond(v)}>{l}</button>
                  ))}
                </div>
              </div>
            )}

            <Field label={<>Note <span className="muted">(optional)</span></>}>
              <input value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="Challan no., complaint no., reason…" />
            </Field>
          </section>
        )}

        <div className="save-bar">
          <div className="save-text">
            {summary ? <span className="summary">{summary}</span> : <span className="muted">{problems[0]}</span>}
            {error && <p className="form-error">{error}</p>}
          </div>
          <button className="btn primary" type="submit" disabled={!canSave}>
            {busy ? 'Saving…' : def ? `Save ${def.label.toLowerCase()}` : 'Save'}
          </button>
        </div>
      </form>
    </>
  );
}
