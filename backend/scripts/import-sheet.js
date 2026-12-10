'use strict';
// One-time import of the old Excel sheet (data.pdf) into MongoDB.
//
//   node scripts/import-sheet.js --dry-run   # show what would be added, change nothing
//   node scripts/import-sheet.js             # add the units
//
// The sheet has no serial numbers, so each unit gets a placeholder serial such as
// PENDING-DOME-001. Replace it with the real serial from the unit's page (Edit).
// Running it twice does nothing: it stops if PENDING- units already exist.

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const crypto = require('crypto');
const mongoose = require('mongoose');
const { connect, runWrite } = require('../src/db');
const { User, ItemType, Holder, Unit, Movement } = require('../src/models');
const { today } = require('../src/util');

const DRY = process.argv.includes('--dry-run');
const TODAY = today();
const NOTE = 'Imported from Excel sheet (data.pdf). Serial number not recorded: replace with real serial.';

// [item type, count, condition, holder name, holder kind, police station or null, date or null, extra note]
const ROWS = [
  // ---- CP Plus Dome Camera table
  ['Dome Camera', 4, 'Faulty', 'CP Plus Service Centre', 'repair', null, null, 'At CP Plus service centre for repair'],
  ['Dome Camera', 7, 'Working', 'Rakesh (Arvind Team)', 'person', null, null, 'Replacement in progress for Sadar Pratap Nagar, Mathaniya & Matora (Jodhpur, Phalodi, Pali)'],
  ['Dome Camera', 7, 'Working', 'Mint Office', 'store', null, null, 'Working camera in office'],
  ['Bullet Camera', 2, 'Working', 'Mint Office', 'store', null, null, 'Working camera in office'],
  ['Dome Camera', 2, 'Faulty', 'Mint Office', 'store', null, null, 'Faulty in office'],
  ['Dome Camera', 3, 'Working', 'Kamlesh', 'person', null, null, 'Udaipur. Status was blank in the sheet: please verify'],
  ['Dome Camera', 4, 'Working', 'Mukesh', 'person', null, '2026-10-26', 'Dispatched to Mukesh for Jayal'],
  ['Dome Camera', 3, 'Working', 'Shobhit', 'person', 'OPS-717', '2026-08-31', 'Dispatched to Shobhit'],
  ['Dome Camera', 3, 'Working', 'Niranjan', 'person', 'OPS-33', '2026-08-19', 'Dispatched to Niranjan'],
  ['Dome Camera', 2, 'Working', 'Manish', 'person', null, null, 'Dispatched to Manish for Kota city'],
  ['Dome Camera', 6, 'Working', 'Rahul B2B', 'person', null, null, 'Dispatched to Rahul, Bharatpur (stock)'],
  ['Dome Camera', 2, 'Working', 'Deepak', 'person', null, null, 'Handover to Deepak'],
  ['Dome Camera', 1, 'Working', 'Ruchin', 'person', null, null, 'Ruchin office'],
  ['Dome Camera', 7, 'Working', 'Akshay', 'person', null, '2026-12-04', 'Dispatched for Bandikui'],
  ['Dome Camera', 2, 'Working', 'Rakesh (Arvind Team)', 'person', 'OPS-786', '2026-12-05', 'Dispatched for Banswara'],
  ['Dome Camera', 1, 'Working', 'Sagar', 'person', 'OPS-540', '2026-12-03', 'Handover to Sagar'],
  ['Dome Camera', 40, 'Working', 'Mint Office', 'store', null, null, 'In stock'],

  // ---- CP Plus POE Switch table (Mint Office working 0 and faulty 0 rows add nothing)
  ['POE Switch', 5, 'Faulty', 'CP Plus Service Centre', 'repair', null, null, 'Under repair at CP Plus service centre'],
  ['POE Switch', 1, 'Working', 'Rakesh (Arvind Team)', 'person', 'OPS-850', null, '1 switch diverted from Udaipur to Pratapgarh'],
  ['POE Switch', 1, 'Working', 'Rakesh (Arvind Team)', 'person', 'OPS-607', '2026-10-26', 'Dispatched to Rakesh (sheet: 26-10-26 & 03-11-26 for Jaswantpura & CHB)'],
  ['POE Switch', 1, 'Working', 'Rakesh (Arvind Team)', 'person', 'OPS-552', '2026-11-03', 'Dispatched to Rakesh (sheet: 26-10-26 & 03-11-26 for Jaswantpura & CHB)'],
  ['POE Switch', 1, 'Working', 'Manish', 'person', 'Anantpura', null, 'Dispatched to Maneesh'],
  ['POE Switch', 2, 'Working', 'Mukesh', 'person', 'OPS-242', '2026-11-27', 'Dispatched to Mukesh'],
  ['POE Switch', 1, 'Working', 'Bhawani', 'person', 'OPS-224', '2026-12-08', 'Dispatched (sheet: Khajuwala & Pugal)'],
  ['POE Switch', 1, 'Working', 'Bhawani', 'person', 'OPS-225', '2026-12-08', 'Dispatched (sheet: Khajuwala & Pugal)'],

  // ---- Prostarm UPS table (buffer)
  ['UPS', 2, 'Working', 'Mint Office', 'store', null, null, 'Working after repair'],
  ['UPS', 1, 'Faulty', 'Mint Office', 'store', null, null, 'Faulty'],
  ['UPS', 1, 'Working', 'Kamlesh', 'person', null, null, 'Udaipur. Status was blank in the sheet: please verify'],
  ['UPS', 3, 'Faulty', 'Prostarm', 'repair', null, null, 'With Prostarm for repair'],
];

const BRAND = { 'Dome Camera': 'CP Plus', 'Bullet Camera': 'CP Plus', 'POE Switch': 'CP Plus', UPS: 'Prostarm' };
const PREFIX = { 'Dome Camera': 'DOME', 'Bullet Camera': 'BULLET', 'POE Switch': 'POE', UPS: 'UPS' };

async function main() {
  await connect();

  if (await Unit.exists({ serialKey: /^PENDING-/ })) {
    console.log('The sheet has already been imported (PENDING- units exist). Nothing to do.');
    return;
  }

  const admin = await User.findOne({ role: 'admin' }).sort({ createdAt: 1 }).lean();
  const types = new Map((await ItemType.find().lean()).map(t => [t.name, t]));
  const holders = await Holder.find().lean();
  // Police stations are given by consignee code (OPS-…) where they have one; names can repeat across districts.
  const findHolder = (name, kind) => {
    const byCode = /^OPS-\d+$/i.test(name);
    const hs = holders.filter(x => x.kind === kind
      && (byCode ? (x.code || '').toUpperCase() === name.toUpperCase() : x.name.toLowerCase() === name.toLowerCase()));
    if (!hs.length) throw new Error(`"${name}" (${kind}) is missing in Masters. Add it, then run the import again.`);
    if (hs.length > 1) throw new Error(`"${name}" matches ${hs.length} ${kind} entries; use its consignee code.`);
    return hs[0];
  };
  const label = (name, kind) => {
    const h = findHolder(name, kind);
    return h.code ? `${h.name}, ${h.district} (${h.code})` : `${h.name}${h.district ? `, ${h.district}` : ''}`;
  };

  const counters = {};
  const units = [], moves = [];
  const batch = crypto.randomUUID();
  const summary = {};

  for (const [typeName, count, condition, holderName, kind, siteName, date, extra] of ROWS) {
    const type = types.get(typeName);
    if (!type) throw new Error(`Item type "${typeName}" is missing in Masters.`);
    const holder = findHolder(holderName, kind);
    const site = siteName ? findHolder(siteName, 'site') : null;
    const d = date || TODAY;
    const note = `${extra}. ${NOTE}`;
    for (let i = 0; i < count; i++) {
      counters[typeName] = (counters[typeName] || 0) + 1;
      const serial = `PENDING-${PREFIX[typeName]}-${String(counters[typeName]).padStart(3, '0')}`;
      const _id = new mongoose.Types.ObjectId();
      units.push({ _id, serial, serialKey: serial, itemType: type._id, brand: BRAND[typeName], model: 'Not recorded',
        condition, holder: holder._id, holderKind: holder.kind, site: site ? site._id : null, notes: note, lastMovedAt: d });
      moves.push({ batch, date: d, type: 'receive', unit: _id, serial, itemType: type._id, from: null, to: holder._id,
        site: site ? site._id : null, conditionBefore: null, conditionAfter: condition, note, createdBy: admin?._id });
    }
    const key = `${typeName.padEnd(14)} ${condition.padEnd(8)} ${holderName}${siteName ? ` / ${label(siteName, 'site')}` : ''}`;
    summary[key] = (summary[key] || 0) + count;
  }

  console.log(`\n${DRY ? 'Would add' : 'Adding'} ${units.length} units:`);
  for (const [k, n] of Object.entries(summary)) console.log(`  ${String(n).padStart(3)}  ${k}`);
  console.log('  Totals:', Object.entries(counters).map(([t, n]) => `${t} ${n}`).join(', '));

  if (DRY) { console.log('\nDry run: nothing was saved.'); return; }

  await runWrite(async session => {
    await Unit.insertMany(units, { session });
    await Movement.insertMany(moves, { session });
  });
  console.log(`\nDone: ${units.length} units imported.`);
}

main()
  .catch(err => { console.error(`\nImport failed: ${err.message}`); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
