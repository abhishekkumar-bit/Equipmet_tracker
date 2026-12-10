import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context.jsx';
import { api, apiUrl } from '../lib/api.js';
import { useLoad } from '../lib/useLoad.js';
import { STATUSES, fmtDate, formData, plural, qs } from '../lib/format.js';
import { CondChip, Loaded, PageHead, Select, StatusChip } from '../components/ui.jsx';
import { DistrictSelect, HolderFilter } from '../components/Pickers.jsx';

export default function Inventory() {
  const { meta, isAdmin } = useApp();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const q = Object.fromEntries(params);
  const key = params.toString();
  const state = useLoad(() => api(`/api/units?${key}`), [key]);
  const apply = form => navigate(`/inventory?${qs(formData(form))}`);
  // Searchable filters apply as soon as something is picked. A new district clears a holder outside it.
  const setFilter = (form, changes) => navigate(`/inventory?${qs({ ...formData(form), ...changes })}`);
  const holderDistrict = id => meta.holders.find(h => h.id === id)?.district || '';

  return (
    <>
      <PageHead title="Inventory">
        {isAdmin && (
          <div className="head-actions">
            <a className="btn" href={apiUrl(`/api/export/units.csv?${key}`)}>Export CSV</a>
            <Link className="btn primary" to="/add">+ Add stock</Link>
          </div>
        )}
      </PageHead>

      <form key={key} id="invFilters" className="card filters"
        onSubmit={e => { e.preventDefault(); apply(e.currentTarget); }}
        onChange={e => { if (e.target.tagName === 'SELECT') apply(e.currentTarget); }}>
        <input name="q" placeholder="Search serial, brand, model, holder, note…" defaultValue={q.q || ''} />
        <Select name="type" defaultValue={q.type} options={[['', 'All items'], ...meta.itemTypes.map(t => [t.id, t.name])]} />
        <Select name="status" defaultValue={q.status} options={[['', 'All statuses'], ...STATUSES]} />
        <Select name="condition" defaultValue={q.condition} options={[['', 'Any condition'], 'Working', 'Faulty', 'Scrapped']} />
        <DistrictSelect name="district" value={q.district || ''} all="All districts"
          onChange={d => setFilter(document.getElementById('invFilters'), {
            district: d, holder: q.holder && d && holderDistrict(q.holder).toUpperCase() !== d ? '' : q.holder,
          })} />
        <HolderFilter name="holder" value={q.holder || ''} district={q.district}
          placeholder={q.district ? `Anyone in ${q.district.toUpperCase()}` : 'Anyone / anywhere'}
          onChange={h => setFilter(document.getElementById('invFilters'), { holder: h })} />
        <button className="btn" type="submit">Search</button>
        <Link className="btn ghost" to="/inventory">Clear</Link>
      </form>

      <div className="card">
        <Loaded state={state}>{rows => (
          <>
            <p className="muted">{plural(rows.length, 'unit')}</p>
            {rows.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Serial</th><th>Item</th><th>Brand / model</th><th>Status</th><th>Condition</th>
                      <th>Held by</th><th>Police station</th><th>District</th><th>Since</th></tr>
                  </thead>
                  <tbody>
                    {rows.map(u => (
                      <tr key={u.id} className="clickable" onClick={e => { if (!e.target.closest('a')) navigate(`/units/${u.id}`); }}>
                        <td className="nowrap"><Link to={`/units/${u.id}`}><b>{u.serial}</b></Link></td>
                        <td>{u.item_type}</td>
                        <td>{[u.brand, u.model].filter(Boolean).join(' · ')}</td>
                        <td><StatusChip status={u.status} /></td>
                        <td><CondChip condition={u.condition} /></td>
                        <td>{u.holder}</td>
                        <td>{u.site}</td>
                        <td>{u.district}</td>
                        <td className="nowrap">{fmtDate(u.last_moved_at)} <span className="muted">({u.days}d)</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p>No units match.</p>}
          </>
        )}</Loaded>
      </div>
    </>
  );
}
