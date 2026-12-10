'use strict';
// Loads the master list of police stations (data/police-stations.json) into MongoDB.
//
//   node scripts/import-stations.js --dry-run   # show what would change, change nothing
//   node scripts/import-stations.js             # apply
//
// - A station already in the database with the same name + district (+ block) is updated
//   (consignee code, block, pincode), not duplicated.
// - Police stations entered earlier by hand (no consignee code) are matched to the master list
//   by name and district, and updated in place, so their units and history stay linked.
// - Stations that cannot be matched are listed and left as they are: fix them under Masters.
// Safe to run again.

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mongoose = require('mongoose');
const { connect, loadStations, stationDoc } = require('../src/db');
const { Holder } = require('../src/models');

const DRY = process.argv.includes('--dry-run');
// Hand-entered names that are spelled differently in the master list: "NAME|DISTRICT" -> consignee code.
const ALIASES = {
  'SADAR|BEAWAR': 'OPS-33',      // Sadar Beawar
  'MATHANIYA|JODHPUR': 'OPS-543', // Mathania
  'CHB|JODHPUR': 'OPS-552',       // Chopasani Housing Board
};
const norm = s =>String(s || '').toUpperCase().replace(/^POLICE STATION\s+/, '').replace(/[^A-Z0-9]/g, '');

async function main() {
  await connect();
  const stations = loadStations();
  if (!stations.length) throw new Error('data/police-stations.json is missing or empty');

  const sites = await Holder.find({ kind: 'site' }).lean();
  const byKey = new Map(sites.map(h => [h.key, h]));
  const legacy = sites.filter(h => !h.code); // entered by hand before the master list

  // Master stations each legacy station could be: same name, and the same district
  // (or one that starts with it: "Jodhpur" -> JODHPUR EAST / WEST / RURAL), or no district.
  const candidates = new Map(legacy.map(h => {
    const d = String(h.district || '').toUpperCase().trim();
    const alias = ALIASES[`${String(h.name).toUpperCase().trim()}|${d}`];
    if (alias) return [String(h._id), stations.filter(s => s.code === alias)];
    const list = stations.filter(s => norm(s.name) === norm(h.name)
      && (!d || s.district.startsWith(d) || (s.block || '').startsWith(d)));
    return [String(h._id), list];
  }));

  const ops = [], merged = [], unmatched = [];
  const claimed = new Set();
  for (const h of legacy) {
    const list = candidates.get(String(h._id));
    const doc = list.length === 1 ? stationDoc(list[0]) : null;
    if (!doc || claimed.has(doc.key) || (byKey.has(doc.key) && String(byKey.get(doc.key)._id) !== String(h._id))) {
      unmatched.push({ h, list });
      continue;
    }
    claimed.add(doc.key);
    merged.push(`${h.name} (${h.district || 'no district'})  ->  ${doc.name}, ${doc.district}${doc.block !== doc.district ? ` [${doc.block}]` : ''} ${doc.code}`);
    const { name, district, block, code, pincode, key } = doc;
    ops.push({ updateOne: { filter: { _id: h._id }, update: { $set: { name, district, block, code, pincode, key } } } });
  }

  let added = 0, updated = 0;
  for (const s of stations) {
    const doc = stationDoc(s);
    if (claimed.has(doc.key)) continue;
    const existing = byKey.get(doc.key);
    if (existing && !legacy.includes(existing)) {
      if (existing.code !== doc.code || existing.block !== doc.block || existing.pincode !== doc.pincode) {
        ops.push({ updateOne: { filter: { _id: existing._id }, update: { $set: { code: doc.code, block: doc.block, pincode: doc.pincode } } } });
        updated++;
      }
    } else if (!existing) {
      ops.push({ insertOne: { document: { ...doc, active: true } } });
      added++;
    }
  }

  console.log(`Master list: ${stations.length} police stations.`);
  console.log(`Already in the database: ${sites.length} police stations (${legacy.length} entered by hand).`);
  console.log(`\nMatched to the master list and updated in place (${merged.length}):`);
  merged.forEach(x => console.log('  ' + x));
  console.log(`\nNot matched, left as they are (${unmatched.length}):`);
  for (const { h, list } of unmatched) {
    console.log(`  ${h.name} (${h.district || 'no district'})${list.length > 1 ? `: ${list.length} possible: ${list.map(s => `${s.name}, ${s.district} [${s.block}]`).join(' | ')}` : ': no station with that name'}`);
  }
  console.log(`\nNew stations to add: ${added}. Existing stations to refresh: ${updated}.`);

  if (DRY) console.log('\nDry run: nothing changed.');
  else if (ops.length) {
    await Holder.bulkWrite(ops, { ordered: true });
    console.log(`\nDone. Police stations in the database now: ${await Holder.countDocuments({ kind: 'site' })}.`);
  } else console.log('\nNothing to change.');
}

main()
  .catch(err => { console.error(err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
