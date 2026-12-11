'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { User, ItemType, Holder, Setting } = require('./models');
const { hashPassword, holderKey } = require('./util');

let transactions = false;

async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not set. Copy backend/.env.example to backend/.env and put your MongoDB connection string in it.');
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  await Promise.all(Object.values(mongoose.models).map(m => m.init())); // build indexes

  // Multi-document transactions need a replica set (MongoDB Atlas always has one).
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  transactions = Boolean(hello.setName || hello.msg === 'isdbgrid');
  console.log(`Connected to MongoDB database "${mongoose.connection.name}"${transactions ? '' : ' (standalone: transactions off)'}`);

  await seed();
  await ensureAdmin();
}

// Runs fn(session) in a transaction when the server supports it, so a multi-unit
// movement is saved completely or not at all.
async function runWrite(fn) {
  if (!transactions) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await fn(session); });
    return result;
  } finally {
    await session.endSession();
  }
}

// Settings are read on most requests and change rarely: keep them in memory (one server process).
const settingCache = new Map();
async function getSetting(key, fallback) {
  if (!settingCache.has(key)) {
    const s = await Setting.findById(key).lean();
    settingCache.set(key, s ? s.value : undefined);
  }
  const v = settingCache.get(key);
  return v === undefined ? fallback : v;
}
async function setSetting(key, value) {
  await Setting.updateOne({ _id: key }, { $set: { value } }, { upsert: true });
  settingCache.set(key, value);
}

// [name, standard brand, standard model]
const ITEM_TYPES = [
  ['Dome Camera', 'CP Plus', 'CP-UNC-V21L5C-VMD-LQ'],
  ['Bullet Camera', 'CP Plus', 'CP-UNC-TC21L5C-VMD-LQ'],
  ['POE Switch', 'CP Plus', 'CP-ANW-GPM24G4F4-N40'],
  ['UPS', 'Prostarm', 'CH2XS'],
];

// First run only: item types, store, repair centres, field staff and police stations
// from the old Excel sheet. Everything is editable under Masters.
async function seed() {
  if (await ItemType.estimatedDocumentCount() > 0) return;
  await ItemType.insertMany(ITEM_TYPES.map(([name, brand, model]) => ({ name, nameKey: name.toUpperCase(), brand, model })));

  const h = (name, kind, district = null) => ({ name, kind, district, key: holderKey(kind, name, district) });
  await Holder.insertMany([
    h('Mint Office', 'store', 'Jaipur'),
    h('CP Plus Service Centre', 'repair', 'Jaipur'),
    h('Prostarm', 'repair', 'Jaipur'),
    ...[['Rakesh (Arvind Team)', 'Jaipur'], ['Kamlesh', 'Udaipur'], ['Mukesh', 'Sikar'], ['Shobhit', 'Baran'],
      ['Niranjan', 'Beawar'], ['Manish', 'Kota'], ['Rahul B2B', 'Bharatpur'], ['Deepak', 'Jaipur'],
      ['Ruchin', 'Jaipur'], ['Akshay', 'Jaipur'], ['Sagar', 'Jaipur'], ['Bhawani', 'Bikaner']]
      .map(([n, d]) => h(n, 'person', d)),
    ...loadStations().map(stationDoc),
  ]);
  await setSetting('repair_alert_days', 30);
  console.log('Seeded item types, stores, field staff and police stations.');
}

// The master list of police stations (data/police-stations.json, from the CCTV master data sheet).
const STATIONS_FILE = path.join(__dirname, '..', 'data', 'police-stations.json');
const loadStations = () => (fs.existsSync(STATIONS_FILE) ? JSON.parse(fs.readFileSync(STATIONS_FILE, 'utf8')) : []);
const stationDoc = s => ({
  name: s.name, kind: 'site', district: s.district, block: s.block || null, code: s.code || null, pincode: s.pincode || null,
  key: holderKey('site', s.name, s.district, s.block),
});

async function ensureAdmin() {
  if (await User.estimatedDocumentCount() > 0) return;
  const fromEnv = Boolean(process.env.ADMIN_PASSWORD);
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  await User.create({ name: 'Administrator', username: 'admin', usernameKey: 'admin', passwordHash: hashPassword(password), role: 'admin' });
  console.log('\n==============================================');
  console.log(' First admin account created');
  console.log('   username: admin');
  // A password you chose in .env is never written to the logs; only a generated one is shown (once).
  console.log(fromEnv ? '   password: the ADMIN_PASSWORD from .env' : `   password: ${password}`);
  console.log(' Log in and change it under "My account".');
  console.log('==============================================\n');
}

module.exports = { connect, runWrite, getSetting, setSetting, loadStations, stationDoc, ITEM_TYPES };
