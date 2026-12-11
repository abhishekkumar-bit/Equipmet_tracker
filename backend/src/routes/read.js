'use strict';
// Routes every logged-in user can use (admins and engineers). Read only, except changing your own password.
const express = require('express');
const { User, Session, ItemType, Holder, Unit } = require('../models');
const { getSetting } = require('../db');
const { publicUser } = require('../auth');
const { HttpError, bad, today, shiftDate, hashPassword, verifyPassword, qv } = require('../util');
const {
  statusOf, unitFilter, findUnits, findUnit, findMovements, movementFilter, MOVE_LABELS, UNIT_POP, unitOut,
} = require('../stock');

const r = express.Router();

r.get('/me', (req, res) => res.json({ user: publicUser(req.user) }));

r.post('/me/password', async (req, res) => {
  const { current, next } = req.body || {};
  const u = await User.findById(req.user._id);
  if (!verifyPassword(typeof current === 'string' ? current : '', u.passwordHash)) throw bad('Current password is wrong');
  if (typeof next !== 'string' || next.length < 8) throw bad('New password must be at least 8 characters');
  u.passwordHash = hashPassword(next);
  await u.save();
  await Session.deleteMany({ user: u._id, tokenHash: { $ne: req.sessionHash } }); // log out other devices
  res.json({ ok: true });
});

r.get('/meta', async (req, res) => {
  const [types, holders, typeCounts, holderCounts, siteCounts, brands, alertDays] = await Promise.all([
    ItemType.find().sort({ name: 1 }).lean(),
    Holder.find().sort({ kind: 1, name: 1 }).lean(),
    Unit.aggregate([{ $group: { _id: '$itemType', n: { $sum: 1 } } }]),
    Unit.aggregate([{ $group: { _id: '$holder', n: { $sum: 1 } } }]),
    Unit.aggregate([{ $match: { site: { $ne: null }, $expr: { $ne: ['$site', '$holder'] } } }, { $group: { _id: '$site', n: { $sum: 1 } } }]),
    Unit.distinct('brand', { brand: { $ne: null } }),
    getSetting('repair_alert_days', 30),
  ]);
  const toMap = rows => new Map(rows.map(x => [String(x._id), x.n]));
  const maps = new Map([[typeCounts, toMap(typeCounts)], [holderCounts, toMap(holderCounts)], [siteCounts, toMap(siteCounts)]]);
  const count = (rows, key) => maps.get(rows).get(key) || 0;
  res.json({
    itemTypes: types.map(t => ({
      id: String(t._id), name: t.name, brand: t.brand, model: t.model, units: count(typeCounts, String(t._id)),
    })),
    holders: holders.map(h => ({
      id: String(h._id), name: h.name, kind: h.kind, district: h.district, block: h.block, code: h.code,
      pincode: h.pincode, phone: h.phone, active: h.active,
      units: count(holderCounts, String(h._id)) + count(siteCounts, String(h._id)),
    })),
    brands: brands.sort(),
    moveLabels: MOVE_LABELS,
    settings: { repair_alert_days: Number(alertDays) },
  });
});

r.get('/dashboard', async (req, res) => {
  const alertDays = Number(await getSetting('repair_alert_days', 30));
  const inField = { holderKind: { $in: ['person', 'site'] }, condition: { $ne: 'Scrapped' } };
  const [types, holders, counts, overdue, holdings, fieldUnits, recent] = await Promise.all([
    ItemType.find().sort({ name: 1 }).lean(),
    Holder.find().lean(),
    Unit.aggregate([{ $group: { _id: { t: '$itemType', k: '$holderKind', c: '$condition' }, n: { $sum: 1 } } }]),
    Unit.find({ holderKind: 'repair', condition: { $ne: 'Scrapped' }, lastMovedAt: { $lt: shiftDate(today(), -alertDays) } })
      .populate(UNIT_POP).sort({ lastMovedAt: 1 }).lean(),
    Unit.aggregate([{ $match: inField }, { $group: { _id: { h: '$holder', t: '$itemType' }, n: { $sum: 1 } } }]),
    Unit.aggregate([{ $match: inField }, { $group: { _id: { h: '$holder', s: '$site', t: '$itemType' }, n: { $sum: 1 } } }]),
    findMovements({}, 10),
  ]);
  const holderById = new Map(holders.map(h => [String(h._id), h]));

  const summary = types.map(t => {
    const s = { id: String(t._id), name: t.name, store_working: 0, store_faulty: 0,
      with_staff: 0, installed: 0, under_repair: 0, scrapped: 0 };
    for (const c of counts.filter(c => String(c._id.t) === String(t._id))) {
      const st = statusOf(c._id.c, c._id.k);
      if (st === 'In Store') s[c._id.c === 'Working' ? 'store_working' : 'store_faulty'] += c.n;
      else if (st === 'With Staff') s.with_staff += c.n;
      else if (st === 'Installed') s.installed += c.n;
      else if (st === 'Under Repair') s.under_repair += c.n;
      else if (st === 'Scrapped') s.scrapped += c.n;
    }
    s.total = s.store_working + s.store_faulty + s.with_staff + s.installed + s.under_repair;
    return s;
  });

  const districtMap = new Map();
  for (const x of fieldUnits) {
    const h = holderById.get(String(x._id.h)), s = x._id.s && holderById.get(String(x._id.s));
    const district = s?.district ?? h?.district ?? '';
    const key = `${district}|${x._id.t}`;
    districtMap.set(key, { district, item_type_id: String(x._id.t), n: (districtMap.get(key)?.n || 0) + x.n });
  }

  res.json({
    alertDays,
    summary,
    overdue: overdue.map(unitOut),
    holdings: holdings.map(x => ({
      holder_id: String(x._id.h), holder: holderById.get(String(x._id.h))?.name ?? '?', item_type_id: String(x._id.t), n: x.n,
    })),
    districts: [...districtMap.values()],
    recent,
  });
});

r.get('/units', async (req, res) => res.json(await findUnits(await unitFilter(req.query))));

r.get('/units/:id', async (req, res) => {
  const unit = await findUnit(req.params.id);
  if (!unit) throw new HttpError(404, 'Unit not found');
  const movements = await findMovements({ unit: unit.id }, 100000);
  res.json({ unit, movements });
});

r.get('/movements', async (req, res) => {
  const limit = Math.min(Number(qv(req.query.limit)) || 500, 5000);
  res.json(await findMovements(movementFilter(req.query), limit));
});

module.exports = r;
