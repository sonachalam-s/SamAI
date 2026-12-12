'use strict';
// HTTPS email API sender (Brevo): request shape, error mapping, and that it takes over from SMTP settings.
const assert = require('assert'), http = require('http');
const smtp = require('../lib/smtp'), mailcheck = require('../lib/mailcheck');
(async () => {
  let last = null, mode = 'ok';
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => { last = { url: req.url, key: req.headers['api-key'], body: JSON.parse(b || '{}') }; if (mode === 'ok') { res.writeHead(201, { 'content-type': 'application/json' }); return res.end('{"messageId":"x"}'); } if (mode === 'auth') { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"message":"Key not found"}'); } res.writeHead(400, { 'content-type': 'application/json' }); res.end('{"message":"Sender not valid"}'); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/v3/smtp/email`;
  const cfg = mailcheck.serverSmtp({ BREVO_API_KEY: ' k-123 ', BREVO_FROM: 'SamAI <me@example.com>', BREVO_API_URL: url, SMTP_HOST: 'smtp.gmail.com' });
  assert.strictEqual(cfg.api, 'brevo'); assert.strictEqual(cfg.key, 'k-123'); console.log('  ok   BREVO_API_KEY takes over from SMTP settings');
  assert.strictEqual(mailcheck.serverSmtp({}), null); assert.strictEqual(mailcheck.serverSmtp({ SMTP_HOST: 'h' }).api, undefined); console.log('  ok   no key: unchanged SMTP behaviour');
  await smtp.send(cfg, { to: 'user@example.com', subject: 'Your SamAI verification code', body: 'Your SamAI code is 123456' });
  assert.strictEqual(last.key, 'k-123'); assert.deepStrictEqual(last.body.sender, { email: 'me@example.com', name: 'SamAI' }); assert.deepStrictEqual(last.body.to, [{ email: 'user@example.com' }]);
  assert.strictEqual(last.body.subject, 'Your SamAI verification code'); assert.ok(/123456/.test(last.body.textContent)); console.log('  ok   request has key, sender, recipient, subject and text');
  mode = 'auth'; await assert.rejects(() => smtp.send(cfg, { to: 'a@b.co', subject: 's', body: 'b' }), /API key/); console.log('  ok   bad key gives a clear error');
  mode = 'bad'; await assert.rejects(() => smtp.send(cfg, { to: 'a@b.co', subject: 's', body: 'b' }), /Sender not valid/); console.log('  ok   service message is passed on');
  await assert.rejects(() => smtp.send({ ...cfg, from: 'not-an-email' }, { to: 'a@b.co', subject: 's', body: 'b' }), /verified in Brevo/); console.log('  ok   invalid sender address is explained');
  // whole sign-up through the API sender: a code is required, it is "emailed" via the API, and only the right code works
  mode = 'ok'; const fs = require('fs'), os = require('os'), path = require('path');
  Object.assign(process.env, { BREVO_API_KEY: 'k-123', BREVO_FROM: 'me@example.com', BREVO_API_URL: url, PUBLIC_URL: 'https://x.onrender.com', EMAIL_DNS_CHECK: '0', EMAIL_PROBE: '0', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'samai-br-')) });
  delete process.env.SMTP_HOST; delete process.env.ALLOW_UNVERIFIED_SIGNUP;
  const { server } = require('../server'); await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + server.address().port;
  const call = async (p, method = 'GET', body) => { const r = await fetch(base + p, { method, headers: { 'X-SamAI': '1', 'Content-Type': 'application/json', 'X-Forwarded-For': '10.1.1.1' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
  assert.strictEqual((await call('/api/email-check?email=real@example.com')).j.verify, true); console.log('  ok   server asks for an emailed code when BREVO_API_KEY is set');
  assert.strictEqual((await call('/api/register', 'POST', { name: 'alice1', email: 'real@example.com', password: 'correct horse' })).status, 400); console.log('  ok   sign-up without a code is refused');
  assert.strictEqual((await call('/api/register/code', 'POST', { email: 'real@example.com' })).status, 200); const code = (last.body.textContent.match(/\d{6}/) || [])[0];
  assert.strictEqual(last.body.to[0].email, 'real@example.com'); assert.ok(code); console.log('  ok   code is sent through the API to the address being verified');
  assert.strictEqual((await call('/api/register', 'POST', { name: 'alice1', email: 'real@example.com', password: 'correct horse', code: code === '000000' ? '111111' : '000000' })).status, 400); console.log('  ok   wrong code is refused');
  assert.strictEqual((await call('/api/register', 'POST', { name: 'alice1', email: 'real@example.com', password: 'correct horse', code })).status, 201); console.log('  ok   right code creates the account');
  mode = 'auth'; assert.strictEqual((await call('/api/register/code', 'POST', { email: 'other@example.com' })).status, 502); console.log('  ok   a rejected API key is reported, not silent');
  server.close();
  srv.close(); await assert.rejects(() => smtp.send(cfg, { to: 'a@b.co', subject: 's', body: 'b' }), /Could not reach/); console.log('  ok   unreachable service gives an error');
  console.log('brevo test passed'); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
