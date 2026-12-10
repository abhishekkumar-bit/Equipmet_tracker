import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { KIND, KIND_PLURAL, formData, plural } from '../lib/format.js';
import { Chip, Field, PageHead, Zero } from '../components/ui.jsx';
import { DistrictField, DistrictSelect, Group } from '../components/Pickers.jsx';

const PAGE = 100;

export default function Masters() {
  const { meta, reloadMeta, toast, openDialog, confirm } = useApp();
  const [newKind, setNewKind] = useState('person');
  const [addKey, setAddKey] = useState(0); // remounts the add form after saving, to clear the district
  const blocks = useMemo(() => [...new Set(meta.holders.map(h => h.block).filter(Boolean))].sort(), [meta.holders]);

  useEffect(() => { reloadMeta().catch(() => {}); }, [reloadMeta]); // fresh unit counts

  const done = async msg => { toast(msg); await reloadMeta(); };
  const run = async (fn, msg) => { try { await fn(); await done(msg); } catch (err) { toast(err.message, 'error'); } };
  const submitForm = (fn, msg) => async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = formData(form);
    try { await fn(data); await done(msg); form.reset(); } catch (err) { toast(err.message, 'error'); }
  };

  const siteFields = h => (
    <>
      <Field label="Block (district as per PHQ)" hint="Leave as the district unless it is e.g. GRP JODHPUR">
        <input name="block" list="blockList" defaultValue={h?.block || ''} maxLength={60} />
      </Field>
      <Field label="Consignee code"><input name="code" defaultValue={h?.code || ''} maxLength={30} placeholder="OPS-…" /></Field>
      <Field label="Pincode"><input name="pincode" defaultValue={h?.pincode || ''} inputMode="numeric" pattern="\d{6}" maxLength={6} /></Field>
    </>
  );

  const editType = t => openDialog({
    title: 'Edit item type',
    body: (
      <>
        <Field label="Name"><input name="name" defaultValue={t.name} required maxLength={60} /></Field>
        <Field label="Standard brand"><input name="brand" defaultValue={t.brand || ''} maxLength={80} /></Field>
        <Field label="Standard model" hint="Filled in automatically on Add stock">
          <input name="model" defaultValue={t.model || ''} maxLength={80} />
        </Field>
        <Field label="Minimum stock"><input name="min_stock" type="number" min="0" defaultValue={t.min_stock} /></Field>
      </>
    ),
    onSubmit: async d => { await api(`/api/item-types/${t.id}`, { method: 'PUT', body: d }); await done('Item type saved'); },
  });

  const editHolder = h => openDialog({
    title: `Edit ${KIND[h.kind].toLowerCase()}`,
    body: (
      <>
        <Field label="Name"><input name="name" defaultValue={h.name} required maxLength={100} /></Field>
        <Group label={<>District {h.kind === 'site' && <span className="req">*</span>}</>}>
          <DistrictField defaultValue={h.district || ''} required={h.kind === 'site'} />
        </Group>
        {h.kind === 'site' && siteFields(h)}
        <Field label="Phone"><input name="phone" defaultValue={h.phone || ''} maxLength={30} /></Field>
      </>
    ),
    onSubmit: async d => { await api(`/api/holders/${h.id}`, { method: 'PUT', body: d }); await done('Saved'); },
  });

  const actions = h => (
    <td className="actions-cell">
      <button className="btn small" type="button" onClick={() => editHolder(h)}>Edit</button>{' '}
      <button className="btn small" type="button"
        onClick={() => run(() => api(`/api/holders/${h.id}`, { method: 'PUT', body: { active: !h.active } }), h.active ? 'Deactivated' : 'Activated')}>
        {h.active ? 'Deactivate' : 'Activate'}
      </button>{' '}
      <button className="btn small" type="button"
        onClick={() => confirm({ title: 'Delete', message: `Delete “${h.name}”?`,
          onYes: async () => { await api(`/api/holders/${h.id}`, { method: 'DELETE' }); await done('Deleted'); } })}>
        Delete
      </button>
    </td>
  );
  const status = h => <td>{h.active ? <Chip cls="c-ok">Active</Chip> : <Chip cls="c-scrap">Inactive</Chip>}</td>;

  const holderTable = kind => {
    const hs = meta.holders.filter(h => h.kind === kind);
    if (!hs.length) return <p className="muted">None yet.</p>;
    return (
      <div className="table-wrap">
        <table className="compact">
          <thead><tr><th>Name</th><th>District</th><th>Phone</th><th className="num">Units</th><th>Status</th><th /></tr></thead>
          <tbody>
            {hs.map(h => (
              <tr key={h.id}>
                <td><Link to={`/inventory?holder=${h.id}`}>{h.name}</Link></td>
                <td>{h.district}</td>
                <td>{h.phone}</td>
                <td className="num">{h.units || <Zero />}</td>
                {status(h)}
                {actions(h)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <>
      <PageHead title="Masters" />
      <datalist id="blockList">{blocks.map(b => <option key={b} value={b} />)}</datalist>

      <section className="card">
        <h2>Item types</h2>
        <p className="help">Minimum stock: the dashboard warns when working units in store fall below this number. Use 0 for no warning.</p>
        <div className="table-wrap">
          <table className="compact">
            <thead><tr><th>Name</th><th>Brand</th><th>Model</th><th className="num">Min. stock</th><th className="num">Units</th><th /></tr></thead>
            <tbody>
              {meta.itemTypes.map(t => (
                <tr key={t.id}>
                  <td>{t.name}</td><td>{t.brand}</td><td className="mono">{t.model}</td>
                  <td className="num">{t.min_stock}</td><td className="num">{t.units}</td>
                  <td className="actions-cell">
                    <button className="btn small" type="button" onClick={() => editType(t)}>Edit</button>{' '}
                    <button className="btn small" type="button"
                      onClick={() => confirm({ title: 'Delete item type', message: `Delete “${t.name}”?`,
                        onYes: async () => { await api(`/api/item-types/${t.id}`, { method: 'DELETE' }); await done('Item type deleted'); } })}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form className="inline-form" onSubmit={submitForm(d => api('/api/item-types', { method: 'POST', body: d }), 'Item type added')}>
          <Field label="New item type"><input name="name" placeholder="e.g. NVR, Hard disk" required maxLength={60} /></Field>
          <Field label="Brand"><input name="brand" maxLength={80} /></Field>
          <Field label="Model"><input name="model" maxLength={80} /></Field>
          <Field label="Min. stock"><input name="min_stock" type="number" min="0" defaultValue="0" /></Field>
          <button className="btn primary" type="submit">Add</button>
        </form>
      </section>

      <section className="card">
        <h2>Stores, field staff, police stations and repair centres</h2>
        <p className="help">These are the places and people a unit can be with. Field staff here do not need a login. Logins are managed under Users.</p>
        <form key={`${newKind}-${addKey}`} className="inline-form"
          onSubmit={submitForm(async d => { await api('/api/holders', { method: 'POST', body: d }); setAddKey(k => k + 1); }, 'Added')}>
          <Field label="Type">
            <select name="kind" value={newKind} onChange={e => setNewKind(e.target.value)}>
              {Object.entries(KIND).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <div className="grow"><Field label="Name"><input name="name" required maxLength={100} /></Field></div>
          <Group label={<>District {newKind === 'site' && <span className="req">*</span>}</>} className="grow">
            <DistrictField required={newKind === 'site'} />
          </Group>
          {newKind === 'site' ? siteFields(null) : <Field label="Phone"><input name="phone" maxLength={30} /></Field>}
          <button className="btn primary" type="submit">Add</button>
        </form>
        {['person', 'store', 'repair'].map(k => (
          <div key={k}><h3>{KIND_PLURAL[k]}</h3>{holderTable(k)}</div>
        ))}
        <StationTable actions={actions} status={status} />
      </section>

      <section className="card">
        <h2>Settings</h2>
        <form key={meta.settings.repair_alert_days} className="inline-form"
          onSubmit={submitForm(d => api('/api/settings', { method: 'PUT', body: d }), 'Settings saved')}>
          <Field label="Warn when a unit has been at a repair centre for more than (days)">
            <input name="repair_alert_days" type="number" min="1" max="365" defaultValue={meta.settings.repair_alert_days} required />
          </Field>
          <button className="btn primary" type="submit">Save</button>
        </form>
      </section>
    </>
  );
}

// Police stations: 1000+ rows, so search + district filter + paging.
function StationTable({ actions, status }) {
  const { meta } = useApp();
  const [q, setQ] = useState('');
  const [district, setDistrict] = useState('');
  const [withUnits, setWithUnits] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const all = meta.holders.filter(h => h.kind === 'site');
  const term = q.trim().toLowerCase();
  const rows = all.filter(h =>
    (!district || String(h.district || '').toUpperCase() === district)
    && (!withUnits || h.units > 0)
    && (!term || [h.name, h.code, h.block, h.pincode, h.district].some(x => x && String(x).toLowerCase().includes(term))));
  useEffect(() => setLimit(PAGE), [term, district, withUnits]);

  return (
    <div>
      <h3>Police stations <span className="muted">({all.length})</span></h3>
      <div className="filters station-filters">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, OPS code, pincode…" />
        <DistrictSelect value={district} onChange={setDistrict} all="All districts" />
        <label className="check"><input type="checkbox" checked={withUnits} onChange={e => setWithUnits(e.target.checked)} /> Only with units</label>
      </div>
      <p className="muted">{plural(rows.length, 'police station')}{rows.length > limit ? `, showing ${limit}` : ''}</p>
      {rows.length ? (
        <div className="table-wrap">
          <table className="compact">
            <thead><tr><th>Code</th><th>Name</th><th>District</th><th>Block</th><th>Pincode</th><th className="num">Units</th><th>Status</th><th /></tr></thead>
            <tbody>
              {rows.slice(0, limit).map(h => (
                <tr key={h.id}>
                  <td className="nowrap">{h.code || <span className="muted">—</span>}</td>
                  <td><Link to={`/inventory?holder=${h.id}`}>{h.name}</Link></td>
                  <td>{h.district}</td>
                  <td>{h.block && h.block !== h.district ? h.block : ''}</td>
                  <td>{h.pincode}</td>
                  <td className="num">{h.units || <Zero />}</td>
                  {status(h)}
                  {actions(h)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p>No police stations match.</p>}
      {rows.length > limit && <button className="btn" type="button" onClick={() => setLimit(l => l + PAGE)}>Show {Math.min(PAGE, rows.length - limit)} more</button>}
    </div>
  );
}
