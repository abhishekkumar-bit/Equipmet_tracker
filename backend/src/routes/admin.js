'use strict';
// Admin-only routes: every change to stock, masters and users.
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const { User, Session, ItemType, Holder, Unit, Movement, KINDS } = require('../models');
const { runWrite, setSetting } = require('../db');
const { adminOnly } = require('../auth');
const {
  HttpError, bad, today, str, dateStr, parseSerials, oid, toBool, hashPassword, csv, holderKey,
} = require('../util');
const {
  unitFilter, findUnits, findMovements, movementFilter, resolveSerials, unitOut, MOVES, MOVE_LABELS, planMove, commitMoves,
} = require('../stock');

const r = express.Router();
r.use(adminOnly);

async function getHolder(v, what) {
  const h = await Holder.findById(oid(v, what)).lean();
  if (!h) throw bad(`Choose ${what}`);
  return h;
}

async function optionalSite(v) {
  if (v == null || v === '') return null;
  const s = await getHolder(v, 'a valid police station');
  if (s.kind !== 'site') throw bad('Police station is invalid');
  return s;
}

// ---------------------------------------------------------------- exports

r.get('/export/units.csv', async (req, res) => {
  const rows = await findUnits(await unitFilter(req.query), 1000000);
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="inventory-${today()}.csv"`);
  res.send(csv(rows, [
    ['Serial', 'serial'], ['Item', 'item_type'], ['Brand', 'brand'], ['Model', 'model'], ['Status', 'status'],
    ['Condition', 'condition'], ['Held by', 'holder'], ['Police station', 'site'], ['District', 'district'],
    ['Since', 'last_moved_at'], ['Days', 'days'], ['Notes', 'notes'],
  ]));
});

r.get('/export/movements.csv', async (req, res) => {
  const rows = await findMovements(movementFilter(req.query), 1000000);
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="movements-${today()}.csv"`);
  res.send(csv(rows, [
    ['Date', 'date'], ['Movement', x => MOVE_LABELS[x.type] || x.type], ['Serial', 'serial'], ['Item', 'item_type'],
    ['From', 'from_name'], ['To', 'to_name'], ['Police station', 'site'], ['District', 'site_district'],
    ['Condition before', 'condition_before'], ['Condition after', 'condition_after'], ['Note', 'note'],
    ['Entered by', 'created_by'], ['Entered at', x => (x.created_at ? new Date(x.created_at).toISOString() : '')],
  ]));
});

// ---------------------------------------------------------------- units

r.post('/units/lookup', async (req, res) => {
  const { units, missing } = await resolveSerials(parseSerials(req.body?.serials));
  res.json({ found: units.map(unitOut), missing });
});

r.post('/units', async (req, res) => {
  const b = req.body || {};
  const type = await ItemType.findById(oid(b.item_type_id, 'an item type')).lean();
  if (!type) throw bad('Choose an item type');
  const holder = await getHolder(b.holder_id, 'who has the units now');
  if (!holder.active) throw bad(`${holder.name} is inactive`);
  let site = null;
  if (holder.kind === 'site') site = holder;
  else if (holder.kind === 'person') {
    site = await optionalSite(b.site_id);
    if (!site) throw bad('Choose the police station these units are for');
  }
  if (!['Working', 'Faulty'].includes(b.condition)) throw bad('Choose a condition');
  if (!b.date) throw bad('Date received is required');
  const date = dateStr(b.date);
  const brand = str(b.brand, { max: 80, required: true, name: 'Brand' });
  const model = str(b.model, { max: 80, required: true, name: 'Model' });
  const notes = str(b.notes, { max: 500, name: 'Notes' });
  const serials = parseSerials(b.serials);
  if (!serials.length) throw bad('Enter at least one serial number');
  const existing = await Unit.find({ serialKey: { $in: serials.map(s => s.toUpperCase()) } }).select('serial').lean();
  if (existing.length) throw bad(`Already in the system: ${existing.map(u => u.serial).join(', ')}`);

  const batch = crypto.randomUUID();
  const units = serials.map(s => ({
    _id: new mongoose.Types.ObjectId(), serial: s, serialKey: s.toUpperCase(), itemType: type._id, brand, model,
    condition: b.condition, holder: holder._id, holderKind: holder.kind, site: site ? site._id : null, notes, lastMovedAt: date,
  }));
  const moves = units.map(u => ({
    batch, date, type: 'receive', unit: u._id, serial: u.serial, itemType: type._id, from: null, to: holder._id,
    site: u.site, conditionBefore: null, conditionAfter: b.condition, note: notes, createdBy: req.user._id,
  }));
  await runWrite(async session => {
    await Unit.insertMany(units, { session });
    await Movement.insertMany(moves, { session });
  });
  res.json({ count: units.length, batch });
});

r.put('/units/:id', async (req, res) => {
  const u = await Unit.findById(oid(req.params.id, 'a valid unit'));
  if (!u) throw new HttpError(404, 'Unit not found');
  const b = req.body || {};
  const serial = str(b.serial, { max: 80, required: true, name: 'Serial number' });
  const type = await ItemType.findById(oid(b.item_type_id, 'an item type')).lean();
  if (!type) throw bad('Choose an item type');
  if (await Unit.exists({ serialKey: serial.toUpperCase(), _id: { $ne: u._id } })) throw bad(`Serial ${serial} already belongs to another unit`);
  Object.assign(u, {
    serial, serialKey: serial.toUpperCase(), itemType: type._id,
    brand: str(b.brand, { max: 80, required: true, name: 'Brand' }), model: str(b.model, { max: 80, required: true, name: 'Model' }),
    notes: str(b.notes, { max: 500, name: 'Notes' }),
  });
  await runWrite(async session => {
    await u.save({ session });
    await Movement.updateMany({ unit: u._id }, { $set: { serial, itemType: type._id } }, { session });
  });
  res.json({ ok: true });
});

r.delete('/units/:id', async (req, res) => {
  const unitId = oid(req.params.id, 'a valid unit');
  const deleted = await runWrite(async session => {
    const x = await Unit.deleteOne({ _id: unitId }, { session });
    await Movement.deleteMany({ unit: unitId }, { session });
    return x.deletedCount;
  });
  if (!deleted) throw new HttpError(404, 'Unit not found');
  res.json({ ok: true });
});

// ---------------------------------------------------------------- movements

r.post('/movements', async (req, res) => {
  const b = req.body || {};
  const type = typeof b.type === 'string' ? b.type : '';
  const def = MOVES[type];
  if (!def || def.special) throw bad('Unknown movement type');
  const date = dateStr(b.date);
  const note = str(b.note, { max: 500, name: 'Note' });
  let to = null;
  if (def.to) {
    to = await getHolder(b.to_holder_id, 'where the units are going');
    if (!def.to.includes(to.kind)) throw bad(`${def.label}: that destination is not allowed`);
    if (!to.active) throw bad(`${to.name} is inactive`);
  }
  const site = def.to && def.to.includes('person') ? await optionalSite(b.site_id) : null;
  if (to && to.kind === 'person' && !site) throw bad('Choose the police station these units are for');
  let cond = null;
  if (def.cond) {
    cond = typeof b.condition === 'string' ? b.condition : '';
    if (!def.cond.includes(cond)) throw bad('Choose the condition');
  }
  const serials = parseSerials(b.serials);
  if (!serials.length) throw bad('Enter at least one serial number');
  const { units, missing } = await resolveSerials(serials);
  if (missing.length) throw bad(`Not in the system: ${missing.join(', ')}`);

  const batch = crypto.randomUUID();
  const plans = units.map(u => planMove(u, { type, date, to, site, cond, note, batch, userId: req.user._id }));
  await commitMoves(plans);
  res.json({ count: plans.length, batch });
});

// A working unit goes out and the faulty one comes back to the store, saved together.
r.post('/replacements', async (req, res) => {
  const b = req.body || {};
  const date = dateStr(b.date);
  const note = str(b.note, { max: 500, name: 'Note' });
  const to = await getHolder(b.to_holder_id, 'the field staff member');
  if (!['person', 'site'].includes(to.kind)) throw bad('Replacement must go to field staff or a police station');
  if (!to.active) throw bad(`${to.name} is inactive`);
  const site = to.kind === 'site' ? to : await optionalSite(b.site_id);
  if (!site) throw bad('Choose the police station');
  const store = b.store_id
    ? await getHolder(b.store_id, 'the store')
    : await Holder.findOne({ kind: 'store', active: true }).sort({ _id: 1 }).lean();
  if (!store || store.kind !== 'store') throw bad('No store found to receive the faulty units');

  const outS = parseSerials(b.out_serials), inS = parseSerials(b.in_serials);
  if (!outS.length) throw bad('Enter the serial numbers of the working units sent out');
  if (!inS.length) throw bad('Enter the serial numbers of the faulty units coming back');
  const both = outS.filter(s => inS.some(x => x.toUpperCase() === s.toUpperCase()));
  if (both.length) throw bad(`Serial in both lists: ${both.join(', ')}`);
  const out = await resolveSerials(outS), inn = await resolveSerials(inS);
  const missing = [...out.missing, ...inn.missing];
  if (missing.length) throw bad(`Not in the system: ${missing.join(', ')}. Add faulty units first under "Add stock".`);

  const batch = crypto.randomUUID();
  const plans = [
    ...out.units.map(u => planMove(u, { type: 'replace_out', date, to, site, note, batch, userId: req.user._id })),
    ...inn.units.map(u => planMove(u, { type: 'replace_in', date, to: store, site, note, batch, userId: req.user._id })),
  ];
  await commitMoves(plans);
  res.json({ count: plans.length, batch });
});

// ---------------------------------------------------------------- item types

const minStock = v => Math.max(0, Math.floor(Number(v) || 0));

const typeFields = b => {
  const name = str(b?.name, { max: 60, required: true, name: 'Name' });
  return {
    name, nameKey: name.toUpperCase(), minStock: minStock(b?.min_stock),
    brand: str(b?.brand, { max: 80, name: 'Brand' }), model: str(b?.model, { max: 80, name: 'Model' }),
  };
};

r.post('/item-types', async (req, res) => {
  await ItemType.create(typeFields(req.body));
  res.json({ ok: true });
});

r.put('/item-types/:id', async (req, res) => {
  const x = await ItemType.updateOne({ _id: oid(req.params.id) }, { $set: typeFields(req.body) });
  if (!x.matchedCount) throw new HttpError(404, 'Item type not found');
  res.json({ ok: true });
});

r.delete('/item-types/:id', async (req, res) => {
  const typeId = oid(req.params.id);
  if (await Unit.exists({ itemType: typeId })) throw new HttpError(409, 'This item type has units. Delete or change those units first.');
  await ItemType.deleteOne({ _id: typeId });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- holders

r.post('/holders', async (req, res) => {
  const b = req.body || {};
  if (!KINDS.includes(b.kind)) throw bad('Choose a type');
  const name = str(b.name, { max: 100, required: true, name: 'Name' });
  const district = upperDistrict(b.district, b.kind);
  if (b.kind === 'site' && !district) throw bad('Choose the district of the police station');
  const site = b.kind === 'site' ? siteFields(b) : {};
  if (await Holder.exists({ key: holderKey(b.kind, name, district, site.block) })) throw bad(`${name} already exists`);
  await Holder.create({
    name, kind: b.kind, district, ...site, phone: str(b.phone, { max: 30, name: 'Phone' }),
    key: holderKey(b.kind, name, district, site.block),
  });
  res.json({ ok: true });
});

// Police station districts are stored in capitals, as in the master station list.
function upperDistrict(v, kind) {
  const d = str(v, { max: 60, name: 'District' });
  return d && kind === 'site' ? d.toUpperCase() : d;
}
function siteFields(b) {
  const out = {};
  if (b.block !== undefined) out.block = str(b.block, { max: 60, name: 'Block' })?.toUpperCase() ?? null;
  if (b.code !== undefined) out.code = str(b.code, { max: 30, name: 'Consignee code' })?.toUpperCase() ?? null;
  if (b.pincode !== undefined) {
    out.pincode = str(b.pincode, { max: 6, name: 'Pincode' });
    if (out.pincode && !/^\d{6}$/.test(out.pincode)) throw bad('Pincode must be 6 digits');
  }
  return out;
}

r.put('/holders/:id', async (req, res) => {
  const h = await Holder.findById(oid(req.params.id));
  if (!h) throw new HttpError(404, 'Not found');
  const b = req.body || {};
  const active = b.active === undefined ? h.active : toBool(b.active);
  if (!active && h.active && await Unit.exists({ holder: h._id })) throw new HttpError(409, `${h.name} still holds units. Move them first.`);
  if (b.name !== undefined) h.name = str(b.name, { max: 100, required: true, name: 'Name' });
  if (b.district !== undefined) h.district = upperDistrict(b.district, h.kind);
  if (h.kind === 'site') {
    if (!h.district) throw bad('Choose the district of the police station');
    Object.assign(h, siteFields(b));
  }
  if (b.phone !== undefined) h.phone = str(b.phone, { max: 30, name: 'Phone' });
  h.active = active;
  h.key = holderKey(h.kind, h.name, h.district, h.block);
  if (await Holder.exists({ key: h.key, _id: { $ne: h._id } })) throw bad(`${h.name} already exists in ${h.district || 'that district'}`);
  await h.save();
  res.json({ ok: true });
});

r.delete('/holders/:id', async (req, res) => {
  const h = await Holder.findById(oid(req.params.id)).lean();
  if (!h) throw new HttpError(404, 'Not found');
  const used = await Unit.exists({ $or: [{ holder: h._id }, { site: h._id }] })
    || await Movement.exists({ $or: [{ from: h._id }, { to: h._id }, { site: h._id }] });
  if (used) throw new HttpError(409, `${h.name} appears in the stock history, so it cannot be deleted. Deactivate it instead.`);
  await Holder.deleteOne({ _id: h._id });
  res.json({ ok: true });
});

r.put('/settings', async (req, res) => {
  const days = Math.floor(Number(req.body?.repair_alert_days));
  if (!(days >= 1 && days <= 365)) throw bad('Days must be between 1 and 365');
  await setSetting('repair_alert_days', days);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- users

r.get('/users', async (req, res) => {
  const users = await User.find().sort({ role: 1, name: 1 }).lean();
  res.json(users.map(u => ({ id: String(u._id), name: u.name, username: u.username, role: u.role, active: u.active, created_at: u.createdAt })));
});

r.post('/users', async (req, res) => {
  const b = req.body || {};
  const name = str(b.name, { max: 80, required: true, name: 'Name' });
  const username = typeof b.username === 'string' ? b.username.trim() : '';
  if (!/^[A-Za-z0-9._-]{3,32}$/.test(username)) throw bad('Username: 3–32 letters, numbers, dot, dash or underscore');
  if (typeof b.password !== 'string' || b.password.length < 8) throw bad('Password must be at least 8 characters');
  if (await User.exists({ usernameKey: username.toLowerCase() })) throw bad('That username is taken');
  await User.create({
    name, username, usernameKey: username.toLowerCase(), passwordHash: hashPassword(b.password),
    role: b.role === 'admin' ? 'admin' : 'engineer',
  });
  res.json({ ok: true });
});

r.put('/users/:id', async (req, res) => {
  const u = await User.findById(oid(req.params.id));
  if (!u) throw new HttpError(404, 'User not found');
  const b = req.body || {};
  const role = b.role === undefined ? u.role : (b.role === 'admin' ? 'admin' : 'engineer');
  const active = b.active === undefined ? u.active : toBool(b.active);
  const self = String(u._id) === req.user.id;
  if (self && (role !== u.role || !active)) throw bad('You cannot change your own role or disable yourself');
  if (u.role === 'admin' && u.active && (role !== 'admin' || !active)) {
    if (!await User.exists({ role: 'admin', active: true, _id: { $ne: u._id } })) throw bad('There must be at least one active admin');
  }
  let passwordChanged = false;
  if (b.password !== undefined && b.password !== '') {
    if (typeof b.password !== 'string' || b.password.length < 8) throw bad('Password must be at least 8 characters');
    u.passwordHash = hashPassword(b.password);
    passwordChanged = true;
  }
  const roleChanged = role !== u.role;
  if (b.name !== undefined) u.name = str(b.name, { max: 80, required: true, name: 'Name' });
  u.role = role;
  u.active = active;
  await u.save();
  if (!active || passwordChanged || roleChanged) await Session.deleteMany({ user: u._id });
  res.json({ ok: true });
});

module.exports = r;
