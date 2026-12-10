import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { useLoad } from '../lib/useLoad.js';
import { KIND, fmtDate, qs } from '../lib/format.js';
import { CondChip, Field, Loaded, PageHead, Select, StatusChip } from '../components/ui.jsx';
import MovementTable from '../components/MovementTable.jsx';

export default function UnitDetail() {
  const { id } = useParams();
  const { meta, isAdmin, openDialog, confirm, toast, reloadMeta } = useApp();
  const navigate = useNavigate();
  const state = useLoad(() => api(`/api/units/${encodeURIComponent(id)}`), [id]);

  return (
    <Loaded state={state}>{({ unit: u, movements }) => {
      const edit = () => openDialog({
        title: 'Edit unit',
        body: (
          <>
            <Field label="Serial number"><input name="serial" defaultValue={u.serial} required maxLength={80} /></Field>
            <Field label="Item type"><Select name="item_type_id" defaultValue={u.item_type_id} options={meta.itemTypes.map(t => [t.id, t.name])} /></Field>
            <Field label="Brand"><input name="brand" defaultValue={u.brand || ''} maxLength={80} required /></Field>
            <Field label="Model"><input name="model" defaultValue={u.model || ''} maxLength={80} required /></Field>
            <Field label="Notes"><input name="notes" defaultValue={u.notes || ''} maxLength={500} /></Field>
            <p className="hint">To change who holds it or its condition, use “Record movement” so the history stays correct.</p>
          </>
        ),
        onSubmit: async data => {
          await api(`/api/units/${u.id}`, { method: 'PUT', body: data });
          toast('Unit updated');
          state.reload();
        },
      });
      const remove = () => confirm({
        title: 'Delete unit',
        message: `Delete ${u.serial} and its full history? Only do this if it was added by mistake. This cannot be undone.`,
        onYes: async () => {
          await api(`/api/units/${u.id}`, { method: 'DELETE' });
          toast('Unit deleted');
          await reloadMeta();
          navigate('/inventory');
        },
      });

      return (
        <>
          <PageHead title={u.serial} back={<Link className="back" to="/inventory">← Inventory</Link>}>
            <StatusChip status={u.status} /> <CondChip condition={u.condition} />
            {isAdmin && (
              <div className="head-actions">
                <Link className="btn primary" to={`/record?${qs({ serial: u.serial })}`}>Record movement</Link>
                <button className="btn" type="button" onClick={edit}>Edit</button>
                <button className="btn" type="button" onClick={remove}>Delete</button>
              </div>
            )}
          </PageHead>
          <section className="card">
            <dl className="details">
              <div><dt>Item</dt><dd>{u.item_type}</dd></div>
              <div><dt>Brand</dt><dd>{u.brand || '—'}</dd></div>
              <div><dt>Model</dt><dd>{u.model || '—'}</dd></div>
              <div><dt>Held by</dt><dd>{u.holder} <span className="muted">({KIND[u.holder_kind]})</span></dd></div>
              <div><dt>Police station</dt><dd>{u.site || '—'}</dd></div>
              <div><dt>District</dt><dd>{u.district || '—'}</dd></div>
              <div><dt>There since</dt><dd>{fmtDate(u.last_moved_at)} <span className="muted">({u.days} days)</span></dd></div>
              <div><dt>Added</dt><dd>{fmtDate(u.created_at)}</dd></div>
              {u.notes && <div><dt>Notes</dt><dd>{u.notes}</dd></div>}
            </dl>
          </section>
          <section className="card">
            <h2>History</h2>
            <MovementTable rows={movements} showSerial={false} />
          </section>
        </>
      );
    }}</Loaded>
  );
}
