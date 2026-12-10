'use strict';
const crypto = require('crypto');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = msg => new HttpError(400, msg);

// Local calendar date as YYYY-MM-DD.
function today() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const DAY = 86400000;
const shiftDate = (ymd, days) => new Date(Date.parse(ymd) + days * DAY).toISOString().slice(0, 10);
const daysSince = ymd => Math.max(0, Math.round((Date.parse(today()) - Date.parse(ymd)) / DAY));

// Query-string value as a plain string (never an object or array).
const qv = v => (Array.isArray(v) ? String(v[0] ?? '') : v == null ? '' : String(v)).trim();

function str(v, { max = 200, required = false, name = 'Field' } = {}) {
  if (v == null || typeof v === 'object' || String(v).trim() === '') {
    if (required) throw bad(`${name} is required`);
    return null;
  }
  const s = String(v).trim();
  if (s.length > max) throw bad(`${name} is too long (max ${max} characters)`);
  return s;
}

function dateStr(v) {
  const s = v ? String(v) : today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw bad('Date is invalid');
  if (s > today()) throw bad('Date cannot be in the future');
  return s;
}

// Array or free text (lines / commas / spaces) -> unique serials, ignoring case.
function parseSerials(v) {
  const raw = Array.isArray(v) ? v : String(typeof v === 'string' ? v : '').split(/[\s,;]+/);
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== 'string' && typeof item !== 'number') continue;
    const s = String(item).trim();
    if (!s) continue;
    if (s.length > 80) throw bad(`Serial number too long: ${s.slice(0, 20)}…`);
    const key = s.toUpperCase();
    if (!seen.has(key)) { seen.add(key); out.push(s); }
  }
  if (out.length > 1000) throw bad('Too many serial numbers in one go (max 1000)');
  return out;
}

function oid(v, what = 'a valid entry') {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!/^[a-f0-9]{24}$/i.test(s)) throw bad(`Choose ${what}`);
  return s;
}

const escapeRx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rx = s => new RegExp(escapeRx(s), 'i');

const toBool = v => v === true || v === 1 || v === '1' || v === 'true';

const sha256 = t => crypto.createHash('sha256').update(t).digest('hex');

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [alg, saltHex, hashHex] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

function csv(rows, cols) {
  const cell = v => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.map(c => cell(c[0])).join(',')];
  for (const r of rows) lines.push(cols.map(([, k]) => cell(typeof k === 'function' ? k(r) : r[k])).join(','));
  return '﻿' + lines.join('\r\n'); // BOM so Excel reads UTF-8
}

// The block is added only when it differs from the district, so a regular and a GRP station
// with the same name in one district (e.g. Ratangarh, CHURU) stay separate.
const holderKey = (kind, name, district, block) => {
  const up = v => String(v || '').trim().toUpperCase();
  const base = `${kind}|${up(name)}|${up(district)}`;
  return block && up(block) !== up(district) ? `${base}|${up(block)}` : base;
};

module.exports = {
  HttpError, bad, today, shiftDate, daysSince, qv, str, dateStr, parseSerials, oid, rx, toBool,
  sha256, hashPassword, verifyPassword, csv, holderKey,
};
