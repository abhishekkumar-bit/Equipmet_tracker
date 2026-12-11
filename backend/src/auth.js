'use strict';
const crypto = require('crypto');
const express = require('express');
const { User, Session } = require('./models');
const { sha256, hashPassword, verifyPassword } = require('./util');

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CROSS_SITE = Boolean(process.env.CORS_ORIGIN);
const SECURE = process.env.COOKIE_SECURE === '1' || CROSS_SITE; // SameSite=None needs Secure

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) {
      try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignore */ }
    }
  }
  return out;
}

const cookie = (value, maxAgeSec) =>
  `sid=${value}; Path=/; HttpOnly; SameSite=${CROSS_SITE ? 'None' : 'Lax'}; Max-Age=${maxAgeSec}${SECURE ? '; Secure' : ''}`;

const publicUser = u => ({ id: String(u._id), name: u.name, username: u.username, role: u.role });

// ---------------------------------------------------------------- login / logout

const router = express.Router();
const DUMMY_HASH = hashPassword(crypto.randomBytes(8).toString('hex'));
const failures = new Map(); // ip -> { count, until }

router.post('/login', async (req, res) => {
  const ip = req.ip;
  const f = failures.get(ip);
  if (f && f.until > Date.now() && f.count >= 10) {
    return res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
  }
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const u = username ? await User.findOne({ usernameKey: username.toLowerCase() }).lean() : null;
  const ok = verifyPassword(password, u ? u.passwordHash : DUMMY_HASH);
  if (!u || !ok || !u.active) {
    const count = f && f.until > Date.now() ? f.count + 1 : 1;
    failures.set(ip, { count, until: Date.now() + 15 * 60 * 1000 });
    return res.status(401).json({ error: u && ok && !u.active ? 'This account is disabled' : 'Wrong username or password' });
  }
  failures.delete(ip);
  const token = crypto.randomBytes(32).toString('base64url');
  await Session.create({ tokenHash: sha256(token), user: u._id, expiresAt: new Date(Date.now() + SESSION_TTL_MS) });
  res.set('Set-Cookie', cookie(token, SESSION_TTL_MS / 1000));
  res.json({ user: publicUser(u) });
});

router.post('/logout', async (req, res) => {
  const t = parseCookies(req.headers.cookie).sid;
  if (t) await Session.deleteOne({ tokenHash: sha256(t) });
  res.set('Set-Cookie', cookie('', 0));
  res.json({ ok: true });
});

// ---------------------------------------------------------------- guards

async function requireAuth(req, res, next) {
  const t = parseCookies(req.headers.cookie).sid;
  // One round trip to the database: the session joined with its user.
  const [s] = t ? await Session.aggregate([
    { $match: { tokenHash: sha256(t), expiresAt: { $gt: new Date() } } },
    { $limit: 1 },
    { $lookup: { from: User.collection.name, localField: 'user', foreignField: '_id', as: 'user' } },
    { $set: { user: { $first: '$user' } } },
  ]) : [];
  if (!s || !s.user || !s.user.active) return res.status(401).json({ error: 'Please log in' });
  req.user = { ...publicUser(s.user), _id: s.user._id };
  req.sessionHash = s.tokenHash;
  next();
}

const adminOnly = (req, res, next) =>
  (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Only admins can do this' }));

module.exports = { authRouter: router, requireAuth, adminOnly, publicUser };
