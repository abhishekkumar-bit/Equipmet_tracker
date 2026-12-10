'use strict';
// Sets the password of the "admin" login to ADMIN_PASSWORD from backend/.env, enables the account
// and logs it out everywhere. Use it when the admin password is lost. The password is never printed.
//
//   node scripts/reset-admin.js

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mongoose = require('mongoose');
const { User, Session } = require('../src/models');
const { hashPassword } = require('../src/util');

async function main() {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || pw.length < 8) throw new Error('Set ADMIN_PASSWORD (at least 8 characters) in backend/.env first.');
  await mongoose.connect(process.env.MONGODB_URI);
  const u = await User.findOne({ usernameKey: 'admin' });
  if (!u) throw new Error('There is no "admin" user. Start the server once on an empty database to create it.');
  u.passwordHash = hashPassword(pw);
  u.active = true;
  u.role = 'admin';
  await u.save();
  await Session.deleteMany({ user: u._id });
  console.log('Done: log in as "admin" with the ADMIN_PASSWORD from backend/.env.');
}

main()
  .catch(err => { console.error(err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
