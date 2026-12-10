'use strict';
const { Unit, Movement, Holder } = require('./models');
const { runWrite } = require('./db');
const { HttpError, bad, daysSince, qv, oid, rx } = require('./util');

// ---------------------------------------------------------------- status

function statusOf(condition, holderKind) {
  if (condition === 'Scrapped') return 'Scrapped';
  return { store: 'In Store', repair: 'Under Repair', site: 'Installed', person: 'With Staff' }[holderKind];
}

const STATUS_FILTER = {
  'In Store': { holderKind: 'store', condition: { $ne: 'Scrapped' } },
  'With Staff': { holderKind: 'person', condition: { $ne: 'Scrapped' } },
  Installed: { holderKind: 'site', condition: { $ne: 'Scrapped' } },
  'In Field': { holderKind: { $in: ['person', 'site'] }, condition: { $ne: 'Scrapped' } }, // staff + police stations
  'Under Repair': { holderKind: 'repair', condition: { $ne: 'Scrapped' } },
  Scrapped: { condition: 'Scrapped' },
};

// ---------------------------------------------------------------- units

const UNIT_POP = [
  { path: 'itemType', select: 'name' },
  { path: 'holder', select: 'name kind district' },
  { path: 'site', select: 'name district' },
];

const id = v => (v ? String(v._id || v) : null);

function unitOut(u) {
  return {
    id: String(u._id),
    serial: u.serial,
    brand: u.brand,
    model: u.model,
    condition: u.condition,
    notes: u.notes,
    last_moved_at: u.lastMovedAt,
    created_at: u.createdAt,
    item_type_id: id(u.itemType),
    item_type: u.itemType?.name ?? null,
    holder_id: id(u.holder),
    holder: u.holder?.name ?? null,
    holder_kind: u.holderKind,
    site_id: id(u.site),
    site: u.site?.name ?? null,
    district: u.site?.district ?? u.holder?.district ?? null,
    status: statusOf(u.condition, u.holderKind),
    days: daysSince(u.lastMovedAt),
  };
}

async function unitFilter(q) {
  const and = [];
  if (qv(q.type)) and.push({ itemType: oid(qv(q.type), 'a valid item type') });
  if (qv(q.status)) {
    const f = STATUS_FILTER[qv(q.status)];
    if (!f) throw bad('Unknown status');
    and.push(f);
  }
  if (qv(q.condition)) and.push({ condition: qv(q.condition) });
  if (qv(q.holder)) {
    const h = oid(qv(q.holder));
    and.push({ $or: [{ holder: h }, { site: h }] });
  }
  if (qv(q.district)) {
    // District = the police station's district if the unit has one, else the holder's.
    const exact = new RegExp(`^${rx(qv(q.district).trim()).source}$`, 'i'); // "Jodhpur" = "JODHPUR"
    const ids = (await Holder.find({ district: exact }).select('_id').lean()).map(h => h._id);
    and.push({ $or: [{ site: { $in: ids } }, { site: null, holder: { $in: ids } }] });
  }
  if (qv(q.q)) {
    const r = rx(qv(q.q));
    const hs = (await Holder.find({ $or: [{ name: r }, { code: r }] }).select('_id').lean()).map(h => h._id);
    and.push({ $or: [{ serial: r }, { brand: r }, { model: r }, { notes: r }, { holder: { $in: hs } }, { site: { $in: hs } }] });
  }
  return and.length ? { $and: and } : {};
}

async function findUnits(filter, limit = 5000) {
  const docs = await Unit.find(filter).populate(UNIT_POP).sort({ serialKey: 1 }).limit(limit).lean();
  return docs.map(unitOut).sort((a, b) => (a.item_type || '').localeCompare(b.item_type || ''));
}

async function findUnit(unitId) {
  const u = await Unit.findById(oid(unitId, 'a valid unit')).populate(UNIT_POP).lean();
  return u ? unitOut(u) : null;
}

// Serials -> populated unit documents (input order kept) + the ones not found.
async function resolveSerials(serials) {
  const docs = await Unit.find({ serialKey: { $in: serials.map(s => s.toUpperCase()) } }).populate(UNIT_POP).lean();
  const byKey = new Map(docs.map(d => [d.serialKey, d]));
  const units = [], missing = [];
  for (const s of serials) {
    const d = byKey.get(s.toUpperCase());
    if (d) units.push(d); else missing.push(s);
  }
  return { units, missing };
}

// ---------------------------------------------------------------- movements

const MOV_POP = [
  { path: 'itemType', select: 'name' },
  { path: 'from', select: 'name kind' },
  { path: 'to', select: 'name kind' },
  { path: 'site', select: 'name district' },
  { path: 'createdBy', select: 'name' },
];

function movementOut(m) {
  return {
    id: String(m._id),
    batch: m.batch,
    date: m.date,
    type: m.type,
    note: m.note,
    condition_before: m.conditionBefore,
    condition_after: m.conditionAfter,
    created_at: m.createdAt,
    unit_id: id(m.unit),
    serial: m.serial,
    item_type_id: id(m.itemType),
    item_type: m.itemType?.name ?? null,
    from_name: m.from?.name ?? null,
    from_kind: m.from?.kind ?? null,
    to_name: m.to?.name ?? null,
    to_kind: m.to?.kind ?? null,
    site: m.site?.name ?? null,
    site_district: m.site?.district ?? null,
    created_by: m.createdBy?.name ?? null,
  };
}

function movementFilter(q) {
  const and = [];
  if (qv(q.from)) and.push({ date: { $gte: qv(q.from) } });
  if (qv(q.to)) and.push({ date: { $lte: qv(q.to) } });
  if (qv(q.type)) and.push({ type: qv(q.type) });
  if (qv(q.item)) and.push({ itemType: oid(qv(q.item), 'a valid item type') });
  if (qv(q.holder)) {
    const h = oid(qv(q.holder));
    and.push({ $or: [{ from: h }, { to: h }, { site: h }] });
  }
  if (qv(q.q)) { const r = rx(qv(q.q)); and.push({ $or: [{ serial: r }, { note: r }] }); }
  return and.length ? { $and: and } : {};
}

async function findMovements(filter, limit) {
  const docs = await Movement.find(filter).sort({ date: -1, _id: -1 }).limit(limit).populate(MOV_POP).lean();
  return docs.map(movementOut);
}

const MOVES = {
  dispatch:    { label: 'Dispatch', to: ['person', 'site'], from: ['store'], fromText: 'in store', needWorking: true },
  replace_out: { label: 'Replacement sent', to: ['person', 'site'], from: ['store'], fromText: 'in store', needWorking: true, special: true },
  replace_in:  { label: 'Faulty returned (replacement)', to: ['store'], from: ['person', 'site'], fromText: 'with field staff or at a police station', fixedCond: 'Faulty', special: true },
  return:      { label: 'Returned to store', to: ['store'], from: ['person', 'site'], fromText: 'with field staff or at a police station', cond: ['Working', 'Faulty'] },
  repair_out:  { label: 'Sent for repair', to: ['repair'], from: ['store', 'person', 'site'], fromText: 'in store or in the field', fixedCond: 'Faulty' },
  repair_in:   { label: 'Repair received', to: ['store'], from: ['repair'], fromText: 'at a repair centre', cond: ['Working', 'Faulty', 'Scrapped'] },
  transfer:    { label: 'Transfer', to: ['store', 'person', 'site', 'repair'] },
  condition:   { label: 'Condition update', cond: ['Working', 'Faulty', 'Scrapped'] },
};
// install: no longer offered, kept so older history still reads "Installed".
const MOVE_LABELS = { receive: 'Added to system', install: 'Installed', ...Object.fromEntries(Object.entries(MOVES).map(([k, d]) => [k, d.label])) };

// Checks one unit against the rules and returns what to write. Throws a 400 with a clear message.
function planMove(u, { type, date, to, site, cond, note, batch, userId }) {
  const def = MOVES[type];
  if (u.condition === 'Scrapped' && type !== 'condition') throw bad(`${u.serial} is scrapped`);
  if (date < u.lastMovedAt) throw bad(`${u.serial}: date is before its last movement (${u.lastMovedAt})`);
  if (def.from && !def.from.includes(u.holderKind)) throw bad(`${u.serial} is not ${def.fromText} (it is with ${u.holder?.name})`);
  if (def.needWorking && u.condition !== 'Working') throw bad(`${u.serial} is marked ${u.condition}; only working units can be sent out`);

  let holder = u.holder._id, holderKind = u.holderKind, siteId = u.site?._id ?? null, newCond = u.condition;
  if (to) {
    if (String(to._id) === String(u.holder._id)) throw bad(`${u.serial} is already with ${to.name}`);
    holder = to._id;
    holderKind = to.kind;
    siteId = to.kind === 'site' ? to._id : to.kind === 'person' ? (site ? site._id : null) : null;
  }
  if (def.fixedCond) newCond = def.fixedCond;
  else if (cond) newCond = cond;
  if (type === 'condition' && newCond === u.condition) throw bad(`${u.serial} is already ${newCond}`);

  return {
    // The filter also matches the unit's current state: if someone else moved it a moment ago, nothing is written.
    filter: { _id: u._id, holder: u.holder._id, condition: u.condition, lastMovedAt: u.lastMovedAt },
    set: { holder, holderKind, site: siteId, condition: newCond, lastMovedAt: date },
    movement: {
      batch, date, type, unit: u._id, serial: u.serial, itemType: u.itemType?._id,
      from: u.holder._id, to: holder, site: (site && site._id) || siteId || u.site?._id || null,
      conditionBefore: u.condition, conditionAfter: newCond, note, createdBy: userId,
    },
  };
}

function commitMoves(plans) {
  return runWrite(async session => {
    for (const p of plans) {
      const r = await Unit.updateOne(p.filter, { $set: p.set }, { session });
      if (r.matchedCount !== 1) throw new HttpError(409, `${p.movement.serial} was changed by someone else just now. Reload and try again.`);
    }
    await Movement.insertMany(plans.map(p => p.movement), { session });
  });
}

module.exports = {
  statusOf, unitFilter, findUnits, findUnit, resolveSerials, unitOut, UNIT_POP,
  movementFilter, findMovements, MOVES, MOVE_LABELS, planMove, commitMoves,
};
