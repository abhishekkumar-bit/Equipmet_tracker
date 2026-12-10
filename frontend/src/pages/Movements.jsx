import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context.jsx';
import { api, apiUrl } from '../lib/api.js';
import { useLoad } from '../lib/useLoad.js';
import { formData, plural, qs } from '../lib/format.js';
import { Loaded, PageHead, Select } from '../components/ui.jsx';
import { HolderFilter } from '../components/Pickers.jsx';
import MovementTable from '../components/MovementTable.jsx';

export default function Movements() {
  const { meta, isAdmin } = useApp();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const q = Object.fromEntries(params);
  const key = params.toString();
  const state = useLoad(() => api(`/api/movements?${key}`), [key]);
  const apply = form => navigate(`/movements?${qs(formData(form))}`);

  return (
    <>
      <PageHead title="Movement log">
        {isAdmin && <div className="head-actions"><a className="btn" href={apiUrl(`/api/export/movements.csv?${key}`)}>Export CSV</a></div>}
      </PageHead>
      <form key={key} id="movFilters" className="card filters"
        onSubmit={e => { e.preventDefault(); apply(e.currentTarget); }}
        onChange={e => { if (e.target.tagName === 'SELECT' || e.target.type === 'date') apply(e.currentTarget); }}>
        <input name="q" placeholder="Search serial or note…" defaultValue={q.q || ''} />
        <label>From<input type="date" name="from" defaultValue={q.from || ''} /></label>
        <label>To<input type="date" name="to" defaultValue={q.to || ''} /></label>
        <Select name="type" defaultValue={q.type} options={[['', 'All movements'], ...Object.entries(meta.moveLabels)]} />
        <Select name="item" defaultValue={q.item} options={[['', 'All items'], ...meta.itemTypes.map(t => [t.id, t.name])]} />
        <HolderFilter name="holder" value={q.holder || ''}
          onChange={h => navigate(`/movements?${qs({ ...formData(document.getElementById('movFilters')), holder: h })}`)} />
        <button className="btn" type="submit">Search</button>
        <Link className="btn ghost" to="/movements">Clear</Link>
      </form>
      <div className="card">
        <Loaded state={state}>{rows => (
          <>
            <p className="muted">
              {plural(rows.length, 'movement')}{rows.length >= 500 ? ' (latest 500; narrow the dates to see older)' : ''}
            </p>
            <MovementTable rows={rows} />
          </>
        )}</Loaded>
      </div>
    </>
  );
}
