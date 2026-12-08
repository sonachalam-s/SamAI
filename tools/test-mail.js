#!/usr/bin/env node
'use strict';
// Sends one test email using the SMTP_* settings in .env and prints exactly what the mail server answered.
//   node tools/test-mail.js you@example.com
const fs = require('fs'), path = require('path');
try { for (const l of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2'); } } catch { console.log('(no .env file found in the samai folder)'); }
const cfg = require('../lib/mailcheck').serverSmtp();
const to = process.argv[2];
if (!to) { console.error('Usage: node tools/test-mail.js you@example.com'); process.exit(1); }
if (!cfg) { console.error('SMTP_HOST is not set. Add the SMTP_ lines to .env (see .env.example).'); process.exit(1); }
console.log(`Sending via ${cfg.host}:${cfg.port} as ${cfg.user || '(no user)'}, From: ${cfg.from} ...`);
require('../lib/smtp').send(cfg, { to, subject: 'SamAI test email', body: 'If you can read this, SamAI can send emails.' })
  .then(() => console.log('The mail server ACCEPTED the message. If it does not arrive, check Spam/Junk and "All Mail"; school or company mailboxes often quarantine it.'))
  .catch(e => { console.error('FAILED: ' + (e.message || e)); process.exit(1); });
