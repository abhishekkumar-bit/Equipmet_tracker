import { Link } from 'react-router-dom';
import { useApp } from '../context.jsx';
import { fmtDate } from '../lib/format.js';
import { Chip, CondChip } from './ui.jsx';

// Colour of each movement type: out to the field = blue, installed = purple,
// back to store = green, repair = orange, everything else = grey.
const MOVE_COLOR = {
  dispatch: 'staff', replace_out: 'staff', install: 'site',
  return: 'ok', replace_in: 'ok', repair_in: 'ok',
  repair_out: 'repair', receive: 'gray', transfer: 'gray', condition: 'gray',
};

export default function MovementTable({ rows, compact = false, showSerial = true }) {
  const { meta } = useApp();
  if (!rows.length) return <p className="muted">No movements yet.</p>;
  const label = t => meta.moveLabels[t] || t;

  return (
    <div className="table-wrap">
      <table className={compact ? 'compact' : ''}>
        <thead>
          <tr>
            <th>Date</th><th>Movement</th>{showSerial && <th>Serial</th>}{!compact && <th>Item</th>}
            <th>From → To</th>
            {!compact && <><th>Police station</th><th>Condition</th><th>Note</th><th>Entered by</th></>}
          </tr>
        </thead>
        <tbody>
          {rows.map(m => (
            <tr key={m.id}>
              <td className="nowrap">{fmtDate(m.date)}</td>
              <td className="nowrap"><Chip cls={`mv mv-${MOVE_COLOR[m.type] || 'gray'}`}>{label(m.type)}</Chip></td>
              {showSerial && <td className="nowrap"><Link to={`/units/${m.unit_id}`}>{m.serial}</Link></td>}
              {!compact && <td>{m.item_type}</td>}
              <td>{m.from_name === m.to_name ? (m.to_name || '—') : `${m.from_name || '—'} → ${m.to_name || '—'}`}</td>
              {!compact && (
                <>
                  <td>{m.site ? `${m.site}${m.site_district ? ` (${m.site_district})` : ''}` : ''}</td>
                  <td className="nowrap">
                    {m.condition_before && m.condition_before !== m.condition_after
                      ? <><CondChip condition={m.condition_before} /> → <CondChip condition={m.condition_after} /></>
                      : m.condition_after && <CondChip condition={m.condition_after} />}
                  </td>
                  <td>{m.note}</td>
                  <td>{m.created_by}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
