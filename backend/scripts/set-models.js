'use strict';
// Saves the standard brand + model of each item type, and puts that model on units whose model
// was not recorded (e.g. the units imported from data.pdf). Units with a real model are left alone.
//
//   node scripts/set-models.js --dry-run
//   node scripts/set-models.js

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mongoose = require('mongoose');
const { connect, ITEM_TYPES } = require('../src/db');
const { ItemType, Unit } = require('../src/models');

const DRY = process.argv.includes('--dry-run');
const NOT_RECORDED = { $in: [null, '', 'Not recorded'] };

async function main() {
  await connect();
  for (const [name, , brand, model] of ITEM_TYPES) {
    const t = await ItemType.findOne({ nameKey: name.toUpperCase() });
    if (!t) { console.log(`${name}: item type not found, skipped`); continue; }
    const n = await Unit.countDocuments({ itemType: t._id, model: NOT_RECORDED });
    console.log(`${name.padEnd(14)} ${brand} ${model}  (was: ${t.model || 'none'}); ${n} units without a model`);
    if (DRY) continue;
    t.brand = brand;
    t.model = model;
    await t.save();
    await Unit.updateMany({ itemType: t._id, model: NOT_RECORDED }, { $set: { model } });
  }
  console.log(DRY ? '\nDry run: nothing changed.' : '\nDone.');
}

main()
  .catch(err => { console.error(err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
