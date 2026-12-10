import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { useLoad } from '../lib/useLoad.js';
import { fmtDate, qs, todayStr } from '../lib/format.js';
import { Chip, Loaded, PageHead, Zero } from '../components/ui.jsx';
import MovementTable from '../components/MovementTable.jsx';

// [key, label, colour class, inventory filter]. "In the field" = with field staff + at a police station.
const COLS = [
  ['store_working', 'In store · working', 'seg-ok', { status: 'In Store', condition: 'Working' }],
  ['store_faulty', 'In store · faulty', 'seg-bad', { status: 'In Store', condition: 'Faulty' }],
  ['in_field', 'In the field', 'seg-staff', { status: 'In Field' }],
  ['under_repair', 'Under repair', 'seg-repair', { status: 'Under Repair' }],
];

// One big card per item type: total, where the units are (bar + list), minimum stock.
// Counts from 0 up to n once, when the dashboard opens (skipped when the user prefers less motion).
function useCountUp(n, ms = 900) {
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [v, setV] = useState(reduce ? n : 0);
  useEffect(() => {
    if (reduce || !n) { setV(n); return undefined; }
    let raf, start;
    const tick = t => {
      start ??= t;
      const p = Math.min(1, (t - start) / ms);
      setV(Math.round(n * (1 - (1 - p) ** 3))); // ease-out
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [n, ms, reduce]);
  return v;
}

function ItemCard({ s: raw, index }) {
  const s = { ...raw, in_field: raw.with_staff + raw.installed };
  const shown = useCountUp(s.total);
  const link = params => `/inventory?${qs({ type: s.id, ...params })}`;
  return (
    <section className="card item-card" style={{ '--i': index }}>
      <div className="item-head">
        <Link to={link({})} className="item-name">{s.name}</Link>
      </div>
      <div className="item-total">
        <span className="big">{shown}</span>
        <span className="muted">units in use</span>
      </div>

      <div className="stack-bar" aria-hidden="true">
        {s.total > 0 && COLS.map(([k, , cls]) => (s[k] ? <span key={k} className={cls} style={{ flexGrow: s[k] }} /> : null))}
      </div>

      <ul className="item-rows">
        {COLS.map(([k, label, cls, params]) => (
          <li key={k} className={s[k] ? '' : 'none'}>
            <span className={`dot ${cls}`} />
            <span>{label}</span>
            {s[k] ? <Link to={link(params)} className="n">{s[k]}</Link> : <span className="n"><Zero /></span>}
          </li>
        ))}
      </ul>

      {s.scrapped > 0 && (
        <div className="item-foot">
          <Link to={link({ status: 'Scrapped' })}>{s.scrapped} scrapped</Link>
        </div>
      )}
    </section>
  );
}

// Holders with more units than this are highlighted: amber above HIGH_HOLDING, red above VERY_HIGH_HOLDING.
const HIGH_HOLDING = 5;
const VERY_HIGH_HOLDING = 10;
const holdingClass = n => (n > VERY_HIGH_HOLDING ? 'row-very-high' : n > HIGH_HOLDING ? 'row-high' : '');

// Rows of { key, label, link, item_type_id, n } pivoted into one row per key, one column per item type.
function Pivot({ rows, types, holderKinds = new Map() }) {
  if (!rows.length) return <p className="muted">Nothing in the field.</p>;
  const cols = types.filter(t => rows.some(x => x.item_type_id === t.id));
  const groups = new Map();
  for (const x of rows) {
    if (!groups.has(x.key)) groups.set(x.key, { ...x, counts: {}, total: 0 });
    const g = groups.get(x.key);
    g.counts[x.item_type_id] = (g.counts[x.item_type_id] || 0) + x.n;
    g.total += x.n;
  }
  const list = [...groups.values()].sort((a, b) => b.total - a.total);
  const veryHigh = list.filter(g => g.total > VERY_HIGH_HOLDING).length;
  const high = list.filter(g => g.total > HIGH_HOLDING).length - veryHigh;
  return (
    <>
    {(high > 0 || veryHigh > 0) && (
      <p className="high-note">
        {veryHigh > 0 && <span className="very-high"><span className="high-swatch red" /> {veryHigh} with more than {VERY_HIGH_HOLDING} units</span>}
        {high > 0 && <span><span className="high-swatch" /> {high} with {HIGH_HOLDING + 1}–{VERY_HIGH_HOLDING} units</span>}
      </p>
    )}
    <div className="table-wrap">
      <table className="compact">
        <thead><tr><th />{cols.map(c => <th key={c.id} className="num">{c.name}</th>)}<th className="num">Total</th></tr></thead>
        <tbody>
          {list.map(g => (
            <tr key={g.key} className={holdingClass(g.total)}>
              <td>
                <Link to={g.link}>{g.label}</Link>
                {holderKinds.get(g.key) === 'site' && <> <Chip cls="st-site">Police station</Chip></>}
              </td>
              {cols.map(c => <td key={c.id} className="num">{g.counts[c.id] || <Zero />}</td>)}
              <td className="num"><span className="total-pill">{g.total}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

export default function Dashboard() {
  const { isAdmin, meta } = useApp();
  const holderKinds = new Map(meta.holders.map(h => [h.id, h.kind]));
  const state = useLoad(() => api('/api/dashboard'), []);

  return (
    <>
      <PageHead title="Dashboard">
        <span className="muted">as of {fmtDate(todayStr())}</span>
        {isAdmin && <div className="head-actions"><Link className="btn primary" to="/record">Record movement</Link></div>}
      </PageHead>
      <Loaded state={state}>{d => {
        const types = d.summary;
        const sum = k => types.reduce((a, s) => a + s[k], 0);
        const alerts = [
          ...(d.overdue.length ? [['warn', `${d.overdue.length} unit(s) at a repair centre for more than ${d.alertDays} days.`]] : []),
          ...(sum('store_faulty') ? [['warn', `${sum('store_faulty')} faulty unit(s) in store. Send them for repair.`]] : []),
        ];
        return (
          <>
            {alerts.length
              ? <div className="alerts">{alerts.map(([k, m]) => <div key={m} className={`alert ${k}`}>{m}</div>)}</div>
              : <div className="alert ok">All good: no faulty units waiting in store and no repairs are overdue.</div>}

            <h2 className="section-title">Stock by item <span className="muted">· {sum('total')} units</span></h2>
            <div className="item-cards">
              {types.map((s, i) => <ItemCard key={s.id} s={s} index={i} />)}
            </div>

            <div className="grid-2 featured-row">
              <section className="card featured f-moves">
                <div className="featured-head">
                  <h2>Recent movements</h2>
                  <span className="featured-badge">Latest {d.recent.length}</span>
                </div>
                <MovementTable rows={d.recent} compact />
                <p className="featured-foot"><Link to="/movements">Full movement log →</Link></p>
              </section>
              <section className="card featured f-field">
                <div className="featured-head">
                  <h2>In the field: by person / police station</h2>
                  <span className="featured-badge">{sum('with_staff') + sum('installed')} units</span>
                </div>
                <Pivot types={types} holderKinds={holderKinds} rows={d.holdings.map(x => ({
                  ...x, key: x.holder_id, label: x.holder, link: `/inventory?holder=${x.holder_id}`,
                }))} />
              </section>
            </div>
          </>
        );
      }}</Loaded>
    </>
  );
}
