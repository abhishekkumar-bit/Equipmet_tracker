'use strict';
const mongoose = require('mongoose');

const { Schema, model } = mongoose;
const ObjectId = Schema.Types.ObjectId;
const KINDS = ['store', 'person', 'repair', 'site'];
const CONDITIONS = ['Working', 'Faulty', 'Scrapped'];
const opts = { versionKey: false };

// Logins. usernameKey is the lowercase username, so "Admin" and "admin" are the same.
const User = model('User', new Schema({
  name: { type: String, required: true },
  username: { type: String, required: true },
  usernameKey: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['admin', 'engineer'], required: true },
  active: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
}, opts));

const sessionSchema = new Schema({
  tokenHash: { type: String, required: true, unique: true }, // sha256 of the cookie value
  user: { type: ObjectId, ref: 'User', required: true, index: true },
  expiresAt: { type: Date, required: true },
}, opts);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB removes expired sessions
const Session = model('Session', sessionSchema);

const ItemType = model('ItemType', new Schema({
  name: { type: String, required: true },
  nameKey: { type: String, required: true, unique: true },
  minStock: { type: Number, default: 0, min: 0 }, // warn when working units in store fall below this
  brand: { type: String, default: null }, // standard brand and model, filled in on Add stock
  model: { type: String, default: null },
}, opts));

// Anyone or anywhere that can hold a unit: store, field staff (person), repair centre, police station (site).
// key = kind|NAME|DISTRICT(|BLOCK) keeps entries unique.
// Police stations also carry the PHQ block (e.g. GRP JODHPUR), consignee code (OPS-12) and pincode
// from the master station list.
const holderSchema = new Schema({
  name: { type: String, required: true },
  kind: { type: String, enum: KINDS, required: true },
  district: { type: String, default: null },
  block: { type: String, default: null },
  code: { type: String, default: null },
  pincode: { type: String, default: null },
  phone: { type: String, default: null },
  active: { type: Boolean, default: true },
  key: { type: String, required: true, unique: true },
}, opts);
holderSchema.index({ kind: 1, district: 1 });
const Holder = model('Holder', holderSchema);

// One document per physical device. Its location and condition only change through movements.
const Unit = model('Unit', new Schema({
  serial: { type: String, required: true },
  serialKey: { type: String, required: true, unique: true }, // uppercase serial
  itemType: { type: ObjectId, ref: 'ItemType', required: true, index: true },
  brand: { type: String, default: null },
  model: { type: String, default: null },
  condition: { type: String, enum: CONDITIONS, required: true },
  holder: { type: ObjectId, ref: 'Holder', required: true, index: true },
  holderKind: { type: String, enum: KINDS, required: true }, // copy of holder.kind (never changes)
  site: { type: ObjectId, ref: 'Holder', default: null, index: true }, // police station it is for / at
  notes: { type: String, default: null },
  lastMovedAt: { type: String, required: true }, // YYYY-MM-DD of last movement
  createdAt: { type: Date, default: Date.now },
}, opts));

// Every change to a unit. serial and itemType are copied for fast search and filtering.
const movementSchema = new Schema({
  batch: { type: String, required: true, index: true },
  date: { type: String, required: true },
  type: { type: String, required: true },
  unit: { type: ObjectId, ref: 'Unit', required: true, index: true },
  serial: { type: String, required: true },
  itemType: { type: ObjectId, ref: 'ItemType' },
  from: { type: ObjectId, ref: 'Holder', default: null },
  to: { type: ObjectId, ref: 'Holder', default: null },
  site: { type: ObjectId, ref: 'Holder', default: null },
  conditionBefore: { type: String, default: null },
  conditionAfter: { type: String, default: null },
  note: { type: String, default: null },
  createdBy: { type: ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now },
}, opts);
movementSchema.index({ date: -1, _id: -1 });
const Movement = model('Movement', movementSchema);

const Setting = model('Setting', new Schema({ _id: String, value: Schema.Types.Mixed }, opts));

module.exports = { User, Session, ItemType, Holder, Unit, Movement, Setting, KINDS, CONDITIONS };
