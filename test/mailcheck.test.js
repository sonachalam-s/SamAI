'use strict';
// Mailbox probe + emailed-code sign-up, against mock mail servers. Run: node test/mailcheck.test.js
const assert = require('assert'), net = require('net'), os = require('os'), path = require('path'), fs = require('fs');

// A tiny SMTP server: RCPT answers depend on the local part. Captures DATA so codes can be read back.
const mails = [];
const mock = net.createServer(s => {
  let buf = '', inData = false, body = '', rcpt = '';
  s.write('220 mock ESMTP\r\n');
  s.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (inData) { if (line === '.') { inData = false; mails.push({ rcpt, body }); s.write('250 queued\r\n'); } else body += line + '\n'; continue; }
      const u = line.toUpperCase();
      if (u.startsWith('EHLO') || u.startsWith('HELO')) s.write('250 mock\r\n');
      else if (u.startsWith('MAIL FROM')) s.write('250 ok\r\n');
      else if (u.startsWith('RCPT TO')) {
        rcpt = (line.match(/<(.+?)>/) || [])[1] || ''; const lp = rcpt.split('@')[0];
        if (lp === 'ghost') s.write('550-5.1.1 The email account that you tried to reach does not exist.\r\n550 5.1.1 Please try double-checking the recipient email address for typos.\r\n');
        else if (lp === 'blocked') s.write('550 5.7.1 Message rejected due to local policy (spam)\r\n');
        else s.write('250 ok\r\n');
      } else if (u === 'DATA') { inData = true; body = ''; s.write('354 go\r\n'); }
      else if (u === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
      else s.write('250 ok\r\n');
    }
  });
});

(async () => {
  await new Promise(r => mock.listen(0, '127.0.0.1', r)); const port = mock.address().port;
  const mc = require('../lib/mailcheck');
  const opts = { resolveMx: async () => [{ exchange: 'mx.test', priority: 10 }], lookup: async () => [{ address: '127.0.0.1' }], port, allowPrivate: true, timeout: 2000 };
  assert.strictEqual(await mc.probe('real@example.com', opts), 'exists'); console.log('  ok   probe: existing mailbox');
  assert.strictEqual(await mc.probe('ghost@example.com', opts), 'missing'); console.log('  ok   probe: "no such user" means missing');
  assert.strictEqual(await mc.probe('blocked@example.com', opts), 'unknown'); console.log('  ok   probe: policy rejection is NOT treated as missing');
  assert.strictEqual(await mc.probe('x@example.com', { ...opts, port: 1 }), 'unknown'); console.log('  ok   probe: unreachable server (port 25 blocked) -> unknown, never blocks');
  assert.strictEqual(await mc.probe('x@example.com', { ...opts, allowPrivate: false }), 'unknown'); console.log('  ok   probe: refuses to talk to private addresses');
  assert.strictEqual(await mc.mailboxStatus('real@example.com', opts), 'unknown'); console.log('  ok   catch-all server (accepts any address) is not proof of existence');
  assert.strictEqual(await mc.mailboxStatus('ghost@example.com', opts), 'missing'); console.log('  ok   mailboxStatus: missing stays missing');
  const c = mc.issueCode('a@b.co'); assert.ok(/^\d{6}$/.test(c)); assert.ok(!mc.checkCode('a@b.co', '000000') || c === '000000'); assert.ok(mc.checkCode('a@b.co', c) || c === '000000'); console.log('  ok   code issue/verify');
  const c2 = mc.issueCode('t@b.co'); for (let i = 0; i < 6; i++) mc.checkCode('t@b.co', 'x'); assert.ok(!mc.checkCode('t@b.co', c2)); console.log('  ok   code locks after too many wrong tries');

  // full sign-up with server-side SMTP configured
  Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port), SMTP_SECURE: 'none', SMTP_FROM: 'noreply@samai.local', EMAIL_DNS_CHECK: '0', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'samai-mc-')) });
  const { server } = require('../server'); await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + server.address().port;
  const call = async (p, method = 'GET', body) => { const r = await fetch(base + p, { method, headers: { 'X-SamAI': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; };
  let r = await call('/api/email-check?email=new@example.com'); assert.strictEqual(r.j.verify, true); console.log('  ok   email-check reports that a code is required');
  r = await call('/api/register', 'POST', { name: 'Alice', email: 'new@example.com', password: 'correct horse' }); assert.strictEqual(r.status, 400); console.log('  ok   sign-up without a code is refused');
  r = await call('/api/register/code', 'POST', { email: 'new@example.com' }); assert.strictEqual(r.status, 200);
  const sent = mails.find(m => m.rcpt === 'new@example.com'); if (/Content-Transfer-Encoding: base64/i.test(sent.body)) sent.body = Buffer.from(sent.body.split(/\n\n/).slice(1).join('').replace(/\s+/g, ''), 'base64').toString(); const code = (sent.body.match(/code is (\d{6})/) || [])[1]; assert.ok(code); console.log('  ok   code is emailed through the server SMTP account');
  assert.strictEqual((await call('/api/register', 'POST', { name: 'Alice', email: 'new@example.com', password: 'correct horse', code: code === '123456' ? '654321' : '123456' })).status, 400); console.log('  ok   wrong code refused');
  r = await call('/api/register', 'POST', { name: 'Alice', email: 'new@example.com', password: 'correct horse', code }); assert.strictEqual(r.status, 201); console.log('  ok   right code creates the account');
  assert.strictEqual((await call('/api/register', 'POST', { name: 'Alice', email: 'new@example.com', password: 'correct horse', code })).status, 409); console.log('  ok   code cannot be reused');
  assert.strictEqual((await call('/api/register/code', 'POST', { email: 'new@example.com' })).status, 409); console.log('  ok   no code for an email that already has an account');
  console.log('mailcheck test passed'); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
