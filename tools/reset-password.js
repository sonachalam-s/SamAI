#!/usr/bin/env node
'use strict';
// Offline password reset for the server owner:  node tools/reset-password.js <email-or-username> <new-password>
// Stop the server first (it keeps the data in memory and would overwrite this change).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [id, pw] = process.argv.slice(2);
if (!id || !pw || pw.length < 8) { console.error('Usage: node tools/reset-password.js <email-or-username> <new-password (8+ chars)>'); process.exit(1); }
const file = path.join(path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), 'samai.json');
const db = JSON.parse(fs.readFileSync(file, 'utf8'));
const key = id.trim().toLowerCase();
const u = Object.values(db.users).find(x => x.email === key || String(x.name).toLowerCase() === key);
if (!u) { console.error('No such account.'); process.exit(1); }
u.salt = crypto.randomBytes(16).toString('hex');
u.hash = crypto.scryptSync(pw, u.salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
for (const [k, s] of Object.entries(db.sessions || {})) if (s.uid === u.id) delete db.sessions[k];
fs.writeFileSync(file + '.tmp', JSON.stringify(db)); fs.renameSync(file + '.tmp', file);
console.log('Password reset for ' + u.email + '. Start the server and sign in.');
