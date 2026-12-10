import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { beep, useScan } from '../scanner.jsx';
import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { ALL_KINDS, formData, plural, todayStr } from '../lib/format.js';
import { Field, PageHead, Select } from '../components/ui.jsx';
import { HolderPicker, StationPicker } from '../components/Pickers.jsx';
import SerialInputs from '../components/SerialInputs.jsx';

const Req = () => <span className="req" aria-hidden="true">*</span>;

export default function AddStock() {
  const { meta, toast, reloadMeta } = useApp();
  const today = todayStr();
  const brands = [...new Set(['CP Plus', 'Prostarm', ...meta.brands])];
  const store = meta.holders.find(h => h.kind === 'store' && h.active);

  const models = [...new Set(meta.itemTypes.map(t => t.model).filter(Boolean))];

  // Choosing the item type fills in its standard brand and model (still editable).
  const [typeId, setTypeId] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const type = meta.itemTypes.find(t => t.id === typeId);
  const pickType = id => {
    setTypeId(id);
    const t = meta.itemTypes.find(x => x.id === id);
    if (t?.brand) setBrand(t.brand);
    if (t?.model) setModel(t.model);
  };

  const [holderId, setHolderId] = useState(store?.id || '');
  const [siteId, setSiteId] = useState('');
  // Opened from an unknown scan (/add?serial=...): start with that serial.
  const [params] = useSearchParams();
  const [serials, setSerials] = useState(() => (params.get('serial') ? [params.get('serial'), ''] : ['']));

  // Barcode reader with the cursor outside the serial boxes: add the code as the next serial.
  useScan(code => {
    if (serials.some(s => s.trim().toUpperCase() === code.toUpperCase())) {
      beep(false);
      toast(`${code} is already in the list`, 'error');
      return;
    }
    setSerials(v => [...v.filter(s => s.trim()), code, '']);
    beep(true);
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const holder = meta.holders.find(h => h.id === holderId);
  // A police station applies only to units with field staff; a police station holder is its own station.
  const needsSite = holder?.kind === 'person';

  const filled = serials.map(s => s.trim()).filter(Boolean);
  const unique = new Set(filled.map(s => s.toUpperCase()));
  const dupCount = filled.length - unique.size;

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!holderId) { setError('Choose who has the units now'); return; }
    if (needsSite && !siteId) { setError('Choose the police station these units are for'); return; }
    if (!filled.length) { setError('Enter at least one serial number'); return; }
    if (dupCount) { setError('Some serial numbers are entered twice (marked in red). Remove the duplicates.'); return; }
    setBusy(true);
    try {
      const body = { ...formData(e.currentTarget), holder_id: holderId, site_id: needsSite ? siteId : '', serials: filled };
      const res = await api('/api/units', { method: 'POST', body });
      toast(`${plural(res.count, 'unit')} added`);
      setSerials(['']);
      await reloadMeta();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHead title="Add stock" />
      <form className="card form" onSubmit={submit}>
        <div className="form-grid">
          <Field label={<>Item type <Req /></>}>
            <Select name="item_type_id" required value={typeId} onChange={e => pickType(e.target.value)}
              options={[['', 'Choose…'], ...meta.itemTypes.map(t => [t.id, t.name])]} />
          </Field>
          <Field label={<>Brand <Req /></>} hint={type?.brand && brand === type.brand ? 'Standard brand for this item' : null}>
            <input name="brand" list="brandList" maxLength={80} placeholder="e.g. CP Plus" required value={brand} onChange={e => setBrand(e.target.value)} />
            <datalist id="brandList">{brands.map(b => <option key={b} value={b} />)}</datalist>
          </Field>
          <Field label={<>Model <Req /></>} hint={type?.model && model === type.model ? 'Standard model for this item' : null}>
            <input name="model" list="modelList" maxLength={80} required value={model} onChange={e => setModel(e.target.value)} />
            <datalist id="modelList">{models.map(m => <option key={m} value={m} />)}</datalist>
          </Field>
          <Field label={<>Condition <Req /></>}><Select name="condition" options={['Working', 'Faulty']} defaultValue="Working" required /></Field>
          <Field label={<>Date received <Req /></>}><input type="date" name="date" defaultValue={today} max={today} required /></Field>
          <Field label={<>Notes <span className="muted">(optional)</span></>}><input name="notes" maxLength={500} placeholder="Invoice / PO no." /></Field>
        </div>

        <div className="sub">
          <HolderPicker value={holderId} onChange={setHolderId} kinds={ALL_KINDS} required label="Currently with" />
          {needsSite && (
            <div className="sub">
              <StationPicker value={siteId} onChange={setSiteId} required stationLabel="For police station" />
            </div>
          )}
        </div>

        <div>
          <div className="serial-head">
            <b>Serial numbers <Req /></b>
            <span className="muted">{plural(unique.size, 'unit')}{dupCount > 0 && <span className="bad"> · {dupCount} duplicate</span>}</span>
          </div>
          <p className="hint">Scan with the barcode reader, or type one serial number per box and press Enter for the next box.
            Scanning works anywhere on this page: each code goes into the next box.</p>
          <SerialInputs values={serials} onChange={setSerials} />
        </div>

        {error && <p className="form-error">{error}</p>}
        <div className="actions">
          <button className="btn primary" type="submit" disabled={busy || !filled.length}>
            {busy ? 'Adding…' : `Add ${filled.length ? plural(unique.size, 'unit') : 'units'}`}
          </button>
        </div>
      </form>
    </>
  );
}
