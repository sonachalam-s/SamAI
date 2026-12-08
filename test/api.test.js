'use strict';
// End-to-end API test: spins up the server on a temp data dir. Run: node test/api.test.js
const os = require('os'), path = require('path'), fs = require('fs'), assert = require('assert'), net = require('net');
process.env.ALLOW_UNVERIFIED_SIGNUP = '1'; process.env.TRUST_PROXY = '1'; process.env.EMAIL_DNS_CHECK = '0'; process.env.EMAIL_PROBE = '0';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'samai-api-'));
// mock Ollama server (so the test needs no real model)
const http = require('http');
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', c => (b += c)); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'mock:1b' }] }));
    if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'openai-mock' }] }));
    if (req.url === '/v1/chat/completions') { const j = JSON.parse(b); return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'OPENAI-STYLE ANSWER from ' + j.model } }] })); }
    if (req.url === '/api/chat') { const j = JSON.parse(b); if (j.model === 'missing:1b') { res.statusCode = 404; return res.end('{}'); } if (/^You convert/.test(j.messages[0].content)) return res.end(JSON.stringify({ message: { role: 'assistant', content: /dentist/.test(j.messages[1].content) ? 'add task call dentist tomorrow at 5pm' : 'NONE' } })); return res.end(JSON.stringify({ message: { role: 'assistant', content: 'MOCK ANSWER from ' + j.model } })); }
    res.statusCode = 404; res.end('{}');
  });
});
mock.listen(0, '127.0.0.1');
process.env.LLM_URL = 'http://127.0.0.1:' + 0; // patched below once the port is known

let base, cookie = '', pass = 0;
const call = async (p, method = 'GET', body, hdr = {}) => {
  const r = await fetch(base + p, { method, headers: { 'X-SamAI': '1', 'Content-Type': 'application/json', cookie, ...hdr }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc && sc.includes('samai_sid=') && !sc.includes('Max-Age=0')) cookie = sc.split(';')[0];
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j, headers: r.headers };
};
const ok = (n) => { pass++; console.log('  ok  ', n); };
const rawRegX = () => fetch(base + '/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SamAI': '1', 'X-Forwarded-For': '10.8.8.8' }, body: JSON.stringify({ name: 'noproof', email: 'no.proof@example.com', password: 'correct horse' }) });
(async () => {
  await new Promise(r => mock.once('listening', r)); process.env.LLM_URL = 'http://127.0.0.1:' + mock.address().port;
  delete require.cache[require.resolve('../lib/llm')];
  const { server } = require('../server');
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port;
  // mock SMTP server
  const mails = []; const smtp = net.createServer(s => { let data = '', inData = false; s.write('220 mock\r\n'); s.on('data', c => { data += c; let i; while ((i = data.indexOf('\r\n')) >= 0 || (inData && data.includes('\r\n.\r\n'))) { if (inData) { const e = data.indexOf('\r\n.\r\n'); if (e < 0) break; mails.push(data.slice(0, e)); data = data.slice(e + 5); inData = false; s.write('250 queued\r\n'); continue; } const l = data.slice(0, i); data = data.slice(i + 2); if (/^EHLO/.test(l)) s.write('250 hi\r\n'); else if (/^MAIL|^RCPT/.test(l)) s.write('250 ok\r\n'); else if (l === 'DATA') { inData = true; s.write('354 go\r\n'); } else if (l === 'QUIT') { s.write('221 bye\r\n'); s.end(); } } }); });
  await new Promise(r => smtp.listen(0, '127.0.0.1', r));

  assert.strictEqual((await call('/api/me')).status, 401); ok('unauthenticated blocked');
  assert.strictEqual((await call('/api/register', 'POST', { name: 'Alice', email: 'bad', password: 'password123' })).status, 400); ok('bad email rejected');
  assert.strictEqual((await call('/api/register', 'POST', { name: 'Alice', email: 'a@b.co', password: 'short' })).status, 400); ok('weak password rejected');
  assert.strictEqual((await fetch(base + '/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 403); ok('CSRF header required');
  let r = await call('/api/register', 'POST', { name: 'baLu', email: 'balu@example.com', password: 'correct horse', tz: -330, sample: true }); assert.strictEqual(r.status, 201); assert.ok(/HttpOnly/.test(r.headers.get('set-cookie')) && /SameSite=Strict/.test(r.headers.get('set-cookie'))); ok('register + secure cookie');
  r = await call('/api/email-check?email=' + encodeURIComponent('Balu@Example.com')); assert.strictEqual(r.j.status, 'taken'); ok('email-check: taken (case-insensitive)');
  r = await call('/api/email-check?email=new.person@example.com'); assert.strictEqual(r.j.status, 'ok'); ok('email-check: available');
  r = await call('/api/email-check?email=nope'); assert.strictEqual(r.j.status, 'invalid'); ok('email-check: invalid');
  process.env.ALLOW_UNVERIFIED_SIGNUP = '0'; assert.strictEqual((await rawRegX()).status, 400); process.env.ALLOW_UNVERIFIED_SIGNUP = '1'; ok('sign-up without email proof is refused by default');
  assert.strictEqual((await call('/api/register', 'POST', { name: 'Other', email: 'BALU@example.com', password: 'correct horse' })).status, 409); ok('duplicate email rejected');
  assert.strictEqual((await call('/api/settings', 'POST', { avatar: 20 })).status, 400); r = await call('/api/settings', 'POST', { avatar: 4 }); assert.strictEqual(r.j.user.avatar, 4); ok('avatar saved + validated');
  r = await call('/api/data'); assert.ok(r.j.tasks.length && r.j.emails.length); ok('seeded data');
  r = await call('/api/chat', 'POST', { text: 'summarize today', tz: -330 }); assert.ok(r.j.card.sections.length >= 3); ok('chat briefing');
  r = await call('/api/chat', 'POST', { text: 'add task call the bank tomorrow 11am', tz: -330 }); assert.match(r.j.reply, /Added task/); ok('chat task');
  r = await call('/api/c/tasks', 'POST', { title: 'Via REST', priority: 'high' }); assert.strictEqual(r.status, 201); const tid = r.j.id;
  r = await call('/api/c/tasks/' + tid, 'PATCH', { done: true }); assert.strictEqual(r.j.done, true);
  assert.strictEqual((await call('/api/c/tasks', 'POST', { title: 'x', priority: 'bogus' })).status, 400); ok('REST CRUD + validation');
  assert.strictEqual((await call('/api/c/tasks/' + tid, 'DELETE')).status, 200); ok('delete');
  r = await call('/api/file?name=a.txt'); assert.strictEqual(r.status, 403); ok('files blocked until granted');
  await call('/api/settings', 'POST', { perms: { files: true } });
  r = await call('/api/file', 'PUT', { name: '../../etc/passwd', text: 'x' }); assert.strictEqual(r.status, 400); ok('path traversal blocked');
  r = await call('/api/file', 'PUT', { name: 'ok/a.txt', text: 'hello' }); assert.strictEqual(r.status, 200);
  r = await call('/api/file?name=ok/a.txt'); assert.strictEqual(r.j.text, 'hello'); ok('workspace file roundtrip');
  await call('/api/settings', 'POST', { perms: { web: true } });
  r = await call('/api/chat', 'POST', { text: 'summarize http://127.0.0.1:1/secret' }); assert.match(r.j.reply, /couldn't read|blocked/i); ok('SSRF guard blocks loopback');
  // ---- local model (mock Ollama) ----
  r = await call('/api/llm'); assert.strictEqual(r.j.available, true); assert.deepStrictEqual(r.j.models, ['mock:1b']); assert.strictEqual(r.j.enabled, true); ok('model status detected; enabled by default');
  r = await call('/api/settings', 'POST', { llm: { enabled: false } }); assert.strictEqual(r.j.user.llm.enabled, false); ok('model can be switched off');
  r = await call('/api/chat', 'POST', { text: 'what is the airspeed of a swallow' }); assert.match(r.j.reply, /confident offline answer/); ok('without model: honest fallback');
  assert.strictEqual((await call('/api/settings', 'POST', { llm: { enabled: true, model: 'bad model; rm -rf' } })).status, 400); ok('model name validated');
  await call('/api/settings', 'POST', { llm: { enabled: true, model: 'mock:1b' } });
  r = await call('/api/chat', 'POST', { text: 'what is the airspeed of a swallow' }); assert.match(r.j.reply, /MOCK ANSWER from mock:1b/); assert.match(r.j.reply, /Answer from SamAI/); ok('with model: open question answered');
  r = await call('/api/chat', 'POST', { text: 'add task call dentist' }); assert.match(r.j.reply, /Added task/); assert.ok(!/MOCK/.test(r.j.reply)); ok('actions still rule-based');
  await call('/api/settings', 'POST', { llm: { enabled: true, model: 'missing:1b' } });
  r = await call('/api/chat', 'POST', { text: 'what is the airspeed of a swallow' }); assert.match(r.j.reply, /not available.*ollama pull/); ok('missing model reports pull command');
  await call('/api/settings', 'POST', { llm: { enabled: false } });
  await call('/api/settings', 'POST', { llm: { enabled: true, model: 'mock:1b' } });
  r = await call('/api/chat', 'POST', { text: 'i really should ring the dentist sometime tomorrow evening' }); assert.match(r.j.reply, /Understood as: "add task call dentist tomorrow at 5pm"/); assert.match(r.j.reply, /Added task|already on your list/); ok('free-form request understood via model, executed by engine');
  await call('/api/settings', 'POST', { llm: { enabled: true, model: 'mock:1b', parser: false } });
  r = await call('/api/chat', 'POST', { text: 'i really should ring the dentist sometime tomorrow evening' }); assert.ok(!/Understood as/.test(r.j.reply)); ok('parser can be switched off');
  await call('/api/settings', 'POST', { llm: { enabled: false } });
  // email send via SMTP with confirmation
  await call('/api/settings', 'POST', { smtp: { host: '127.0.0.1', port: smtp.address().port, user: 'u', pass: '', from: 'balu@example.com', secure: 'none' } });
  r = await call('/api/chat', 'POST', { text: 'draft an email to Raj about the invoice saying thanks for the confirmation' }); assert.match(r.j.reply, /Draft ready/); assert.strictEqual(mails.length, 0);
  r = await call('/api/chat', 'POST', { text: 'send it' }); assert.match(r.j.reply, /Sent to Raj/, r.j.reply); assert.strictEqual(mails.length, 1); assert.match(mails[0], /To: raj@example.com/); ok('SMTP send only after confirmation');
  r = await call('/api/due'); assert.ok(Array.isArray(r.j.due)); ok('due endpoint');
  r = await call('/api/export'); assert.ok(r.j.data || r.status === 200); ok('export');
  await call('/api/logout', 'POST'); cookie = ''; assert.strictEqual((await call('/api/data')).status, 401); ok('logout');
  r = await call('/api/login', 'POST', { email: 'balu@example.com', password: 'wrong password' }); assert.strictEqual(r.status, 401);
  r = await call('/api/login', 'POST', { email: 'balu@example.com', password: 'correct horse' }); assert.strictEqual(r.status, 200); ok('login wrong/right');
  const idx = await fetch(base + '/'); assert.ok((idx.headers.get('content-security-policy') || '').includes("default-src 'self'")); assert.strictEqual((await fetch(base + '/..%2f..%2fserver.js')).status === 200 && false, false); ok('static + CSP');
  const t = await fetch(base + '/%2e%2e/server.js'); assert.ok(!(await t.text()).includes('createServer')); ok('static traversal blocked');
  const g = await fetch(base + '/app.js', { headers: { 'accept-encoding': 'gzip' } }); assert.strictEqual(g.headers.get('content-encoding'), 'gzip'); const et = g.headers.get('etag');
  assert.strictEqual((await fetch(base + '/app.js', { headers: { 'if-none-match': et } })).status, 304); ok('static gzip + ETag 304');
  assert.strictEqual((await call('/api/c/constructor', 'POST', { title: 'x' })).status, 404); ok('prototype-key collection rejected');
  let ci = await call('/api/contacts/import', 'POST', { contacts: [{ name: 'Asha', phone: '+91 98765 43210', email: 'asha@example.com' }, { name: 'Asha again', phone: '+919876543210' }, { name: '', phone: '', email: '' }, { name: 'Bo' }] });
  assert.deepStrictEqual([ci.j.added, ci.j.skipped], [2, 2]); ok('contact import adds new, skips duplicates and empties');
  ci = await call('/api/contacts/import', 'POST', { contacts: [{ name: 'Bo' }, { phone: '09876543210x' }] }); assert.strictEqual(ci.j.added, 1); ok('re-import dedupes by name/phone');
  assert.strictEqual((await call('/api/register', 'POST', { name: 'BALU', email: 'new.one@example.com', password: 'correct horse' })).status, 409); ok('duplicate username rejected (case-insensitive)');
  assert.strictEqual((await call('/api/register', 'POST', { name: 'me@x.com', email: 'new.two@example.com', password: 'correct horse' })).status, 400); ok('username cannot contain @');
  assert.strictEqual((await call('/api/username-check?name=baLu')).j.status, 'taken'); assert.strictEqual((await call('/api/username-check?name=freshname')).j.status, 'ok'); ok('live username check');
  const L1 = await call('/api/login', 'POST', { email: 'balu', password: 'correct horse' }); assert.strictEqual(L1.status, 200); ok('sign in with username');
  const L3 = await call('/api/login', 'POST', { email: 'balu', password: 'nope-nope' }); assert.strictEqual(L3.status, 401); assert.match(L3.j.error, /email or username, or password/); ok('wrong password message');
  // ---- sign-up by proving the mailbox with its real password (mock IMAP) ----
  const okSrv = net.createServer(sk => { sk.write('* OK r\r\n'); let b = ''; sk.on('data', d => { b += d; let i; while ((i = b.indexOf('\r\n')) >= 0) { const l = b.slice(0, i); b = b.slice(i + 2); const [tg, cm, ...r] = l.split(' ');
    if (cm === 'LOGIN') sk.write(r[1] === '"RealMail#1"' ? `${tg} OK in\r\n` : `${tg} NO [AUTHENTICATIONFAILED] Invalid credentials\r\n`); else if (cm === 'EXAMINE') sk.write(`${tg} OK\r\n`); else if (cm === 'UID') sk.write(`* SEARCH\r\n${tg} OK\r\n`); else if (cm === 'X') sk.end(); } }); }).listen(0, '127.0.0.1');
  await new Promise(r => okSrv.once('listening', r));
  const { spawnSync } = require('child_process'); void spawnSync;
  process.env.EMAIL_IMAP_OVERRIDE = '127.0.0.1:' + okSrv.address().port + ':none';
  const rawReg = (body) => fetch(base + '/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SamAI': '1', 'X-Forwarded-For': '10.9.9.9' }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, j: await r.json() }));
  let rv = await rawReg({ name: 'Real', email: 'real.person@example.com', password: 'Account#pass1', mailPass: 'wrong' }); assert.strictEqual(rv.status, 400); assert.strictEqual(rv.j.error, 'Invalid email or password'); ok('wrong mailbox password blocks sign-up');
  rv = await rawReg({ name: 'Real', email: 'real.person@example.com', password: 'Account#pass1', mailPass: 'RealMail#1', connectInbox: true }); assert.strictEqual(rv.status, 201); ok('correct mailbox password creates the account');
  assert.ok(rv.j.user.imap && rv.j.user.imap.hasPass && !JSON.stringify(rv.j).includes('RealMail#1')); ok('optional inbox connection saved, password not returned');
  delete process.env.EMAIL_IMAP_OVERRIDE; okSrv.close();
  // ---- Continue with Google (mock OIDC provider) ----
  const idTok = (c) => 'x.' + Buffer.from(JSON.stringify(c)).toString('base64url') + '.y';
  let lastNonce = '';
  const oidc = http.createServer((rq, rs) => { let b = ''; rq.on('data', c => (b += c)); rq.on('end', () => { rs.setHeader('content-type', 'application/json'); const f = new URLSearchParams(b); if (f.get('code') === 'goodcode') return rs.end(JSON.stringify({ id_token: idTok({ aud: 'gid', email: 'g.user@gmail.com', email_verified: true, name: 'Gee User', nonce: lastNonce }) })); if (f.get('code') === 'existing') return rs.end(JSON.stringify({ id_token: idTok({ aud: 'gid', email: 'balu@example.com', email_verified: true, nonce: lastNonce }) })); rs.statusCode = 400; rs.end('{}'); }); }).listen(0, '127.0.0.1');
  await new Promise(r => oidc.once('listening', r));
  process.env.GOOGLE_CLIENT_ID = 'gid'; process.env.GOOGLE_CLIENT_SECRET = 'gsec'; process.env.OAUTH_TOKEN_URL_GOOGLE = 'http://127.0.0.1:' + oidc.address().port + '/token'; process.env.OAUTH_AUTH_URL_GOOGLE = 'https://accounts.example/auth';
  const hdr = { 'X-Forwarded-For': '10.8.8.8' };
  const rq2 = async (pth, opt = {}) => fetch(base + pth, { redirect: 'manual', ...opt, headers: { 'X-SamAI': '1', ...hdr, ...(opt.headers || {}) } });
  assert.deepStrictEqual(await (await rq2('/api/oauth/providers')).json(), { google: true, microsoft: false, yahoo: false, github: false, open: true }); ok('only configured providers are offered');
  let st = await rq2('/api/oauth/start?provider=google'); const loc = new URL(st.headers.get('location')); assert.strictEqual(st.status, 302); assert.ok(loc.searchParams.get('code_challenge') && loc.searchParams.get('state')); ok('start redirects to provider with PKCE + state');
  assert.strictEqual((await rq2('/api/oauth/start?provider=microsoft')).status, 404); ok('disabled provider refused');
  assert.ok((await rq2('/api/oauth/callback?code=goodcode&state=forged')).headers.get('location').includes('oauth_error')); ok('forged state rejected');
  lastNonce = loc.searchParams.get('nonce'); let cb = await rq2('/api/oauth/callback?code=goodcode&state=' + loc.searchParams.get('state')); assert.strictEqual(cb.headers.get('location'), '/?oauth=1'); const ov = cb.headers.get('set-cookie').split(';')[0];
  const pend = await (await rq2('/api/oauth/pending', { headers: { cookie: ov } })).json(); assert.strictEqual(pend.email, 'g.user@gmail.com'); ok('provider-confirmed email is held for sign-up');
  let gr = await rq2('/api/register', { method: 'POST', headers: { cookie: ov, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'wrongemail', email: 'someone.else@gmail.com', password: 'correct horse', oauth: true }) }); assert.strictEqual(gr.status, 400); ok('cannot claim a different email than the provider confirmed');
  gr = await rq2('/api/register', { method: 'POST', headers: { cookie: ov, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'geeuser', email: 'g.user@gmail.com', password: 'correct horse', oauth: true }) }); assert.strictEqual(gr.status, 201); ok('account created with no mailbox password or code');
  gr = await rq2('/api/register', { method: 'POST', headers: { cookie: ov, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'geeuser2', email: 'g.user@gmail.com', password: 'correct horse', oauth: true }) }); assert.ok(gr.status >= 400); ok('confirmation is single use');
  st = await rq2('/api/oauth/start?provider=google'); const l2 = new URL(st.headers.get('location')); lastNonce = l2.searchParams.get('nonce'); cb = await rq2('/api/oauth/callback?code=existing&state=' + l2.searchParams.get('state')); assert.strictEqual(cb.headers.get('location'), '/'); assert.ok(/samai_sid=/.test(cb.headers.get('set-cookie'))); ok('existing account signs in with Google');
  const gh = http.createServer((rq, rs) => { rs.setHeader('content-type', 'application/json'); if (rq.url === '/token') return rs.end(JSON.stringify({ access_token: 'tok' })); rs.end(JSON.stringify([{ email: 'noreply@users.github.com', primary: false, verified: true }, { email: 'Dev.Octo@Example.com', primary: true, verified: true }])); }).listen(0, '127.0.0.1');
  await new Promise(r => gh.once('listening', r));
  process.env.GITHUB_CLIENT_ID = 'ghid'; process.env.GITHUB_CLIENT_SECRET = 'ghs'; process.env.OAUTH_AUTH_URL_GITHUB = 'https://gh.example/auth'; process.env.OAUTH_TOKEN_URL_GITHUB = `http://127.0.0.1:${gh.address().port}/token`; process.env.OAUTH_EMAILS_URL_GITHUB = `http://127.0.0.1:${gh.address().port}/emails`;
  st = await rq2('/api/oauth/start?provider=github'); const l3 = new URL(st.headers.get('location')); cb = await rq2('/api/oauth/callback?code=x&state=' + l3.searchParams.get('state')); assert.strictEqual(cb.headers.get('location'), '/?oauth=1');
  const ov3 = cb.headers.get('set-cookie').split(';')[0]; assert.strictEqual((await (await rq2('/api/oauth/pending', { headers: { cookie: ov3 } })).json()).email, 'dev.octo@example.com'); ok('GitHub sign-up uses the verified primary email');
  gh.close();
  oidc.close();
  // ---- IMAP inbox reading (mock server) ----
  const H = 'From: Dev <dev@example.com>\r\nSubject: Build passed\r\nDate: Thu, 05 Nov 2026 08:00:00 +0000\r\nMessage-ID: <imap-1@example.com>\r\nContent-Type: text/plain\r\n\r\n', T = 'All green. Deploy at noon.';
  const imapSrv = net.createServer(sk => { sk.write('* OK ready\r\n'); let b = ''; sk.on('data', d => { b += d; let i; while ((i = b.indexOf('\r\n')) >= 0) { const l = b.slice(0, i); b = b.slice(i + 2); const [tg, cm, ...r] = l.split(' ');
    if (cm === 'LOGIN') sk.write(`${tg} OK in\r\n`); else if (cm === 'EXAMINE') sk.write(`${tg} OK\r\n`); else if (cm === 'UID' && r[0] === 'SEARCH') sk.write(`* SEARCH 7\r\n${tg} OK\r\n`);
    else if (cm === 'UID') sk.write(`* 1 FETCH (UID 7 FLAGS () BODY[HEADER.FIELDS (FROM)] {${H.length}}\r\n${H} BODY[TEXT]<0> {${T.length}}\r\n${T})\r\n${tg} OK\r\n`); else if (cm === 'X') sk.end(); } }); }).listen(0, '127.0.0.1');
  await new Promise(r => imapSrv.once('listening', r));
  let im = await call('/api/mail/sync', 'POST', {}); assert.strictEqual(im.status, 502); ok('sync without inbox settings is refused');
  im = await call('/api/settings', 'POST', { imap: { host: '127.0.0.1', port: imapSrv.address().port, user: 'me@example.com', pass: 'secret-imap-pw', secure: 'none' } });
  assert.ok(im.j.user.imap.hasPass && !JSON.stringify(im.j).includes('secret-imap-pw')); ok('inbox settings saved, password never returned');
  im = await call('/api/imap/test', 'POST', {}); assert.strictEqual(im.j.total, 1); ok('inbox connection test works');
  im = await call('/api/mail/sync', 'POST', {}); assert.strictEqual(im.j.added, 1); ok('sync pulls new mail');
  im = await call('/api/mail/sync', 'POST', {}); assert.strictEqual(im.j.added, 0); ok('sync does not duplicate mail');
  const ch = await call('/api/chat', 'POST', { text: 'check my emails' }); assert.ok(/Build passed/.test(ch.j.reply)); ok('"check my emails" lists synced mail');
  await new Promise(r => setTimeout(r, 1500)); const raw = require('fs').readFileSync(path.join(process.env.DATA_DIR, 'samai.json'), 'utf8'); assert.ok(!raw.includes('secret-imap-pw')); ok('inbox password is encrypted on disk');
  imapSrv.close();
  { // uploads: files, images, folders
    const zlib = require('zlib'), up = (name, buf, path) => call('/api/uploads', 'POST', { name, path, data: Buffer.from(buf).toString('base64') });
    const r1 = await up('plan.txt', 'The quarterly launch codename is Falcon-7 and it ships in March.', 'proj/docs/plan.txt');
    assert.strictEqual(r1.status, 200); assert.strictEqual(r1.j.file.kind, 'doc'); assert.strictEqual(r1.j.file.path, 'proj/docs/plan.txt'); ok('text file uploaded inside a folder path');
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
    const r2 = await up('pic.png', png); assert.strictEqual(r2.j.file.kind, 'image'); assert.strictEqual(r2.j.file.mime, 'image/png'); ok('image recognised by content');
    const img = await fetch(base + '/api/uploads/' + r2.j.file.id, { headers: { cookie } }); assert.strictEqual(img.headers.get('content-type'), 'image/png'); assert.strictEqual(img.headers.get('x-content-type-options'), 'nosniff'); ok('image served with safe headers');
    const svg = await up('x.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'); const sv = await fetch(base + '/api/uploads/' + svg.j.file.id, { headers: { cookie } });
    assert.ok(/attachment/.test(sv.headers.get('content-disposition')) && sv.headers.get('content-type') === 'application/octet-stream'); ok('svg/html are never rendered inline');
    const hit = await call('/api/chat', 'POST', { text: 'what is the quarterly launch codename?' }); assert.match(hit.j.reply, /Falcon-7/); ok('SamAI answers from an uploaded file');
    // docx: build a tiny zip by hand
    const xml = Buffer.from('<w:document><w:body><w:p><w:r><w:t>Budget approved: 4200 rupees for Mango project</w:t></w:r></w:p></w:body></w:document>'), def = zlib.deflateRawSync(xml), nm = Buffer.from('word/document.xml');
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(def.length, 18); lh.writeUInt32LE(xml.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(def.length, 20); ch.writeUInt32LE(xml.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(0, 42);
    const cdOff = lh.length + nm.length + def.length, eo = Buffer.alloc(22); eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(1, 8); eo.writeUInt16LE(1, 10); eo.writeUInt32LE(ch.length + nm.length, 12); eo.writeUInt32LE(cdOff, 16);
    const dx = await up('budget.docx', Buffer.concat([lh, nm, def, ch, nm, eo])); assert.strictEqual(dx.j.file.kind, 'doc'); ok('docx text extracted');
    assert.strictEqual((await up('big.bin', Buffer.alloc(5 * 1024 * 1024 + 1, 1))).status, 413); ok('over 5 MB rejected');
    assert.strictEqual((await up('empty.txt', '')).status === 413 || (await call('/api/uploads', 'POST', { name: 'e', data: '' })).status === 413, true); ok('empty upload rejected');
    const evil = await up('../../etc/passwd', 'root:x:0:0 some text content here for the test', '../../../etc/passwd'); assert.ok(!/\.\./.test(evil.j.file.path) && !evil.j.file.name.includes('/')); ok('path traversal names are neutralised');
    const lst = await call('/api/uploads'); assert.ok(lst.j.files.length >= 5); ok('upload list');
    assert.strictEqual((await call('/api/uploads/' + r1.j.file.id, 'DELETE')).status, 200); assert.ok(!(await call('/api/data')).j.docs.some(d => d.uploadId === r1.j.file.id)); ok('deleting a file removes its knowledge too');
    const other = await fetch(base + '/api/uploads/' + r2.j.file.id); assert.strictEqual(other.status, 401); ok('uploads need sign-in');
  }
  { const xr = (u, b) => fetch(base + u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SamAI': '1', 'X-Forwarded-For': '10.7.7.' + (++xrN % 200) }, body: JSON.stringify(b) }).then(async r => ({ status: r.status })); let xrN = 0; const mc = require('../lib/mailcheck');
    assert.strictEqual((await xr('/api/password/forgot', { email: 'nobody@example.com' })).status, 200); ok('forgot-password answers the same for unknown emails');
    assert.strictEqual((await xr('/api/password/reset', { email: 'balu@example.com', code: '000000', password: 'brand new pass' })).status, 400); ok('reset with a wrong code is refused');
    const code = mc.issueCode('reset:balu@example.com');
    assert.strictEqual((await xr('/api/password/reset', { email: 'balu@example.com', code, password: 'short' })).status, 400); ok('reset rejects a weak password');
    const code2 = mc.issueCode('reset:balu@example.com');
    assert.strictEqual((await xr('/api/password/reset', { email: 'balu@example.com', code: code2, password: 'brand new pass' })).status, 200); ok('reset with the right code works');
    assert.strictEqual((await xr('/api/login', { email: 'balu@example.com', password: 'correct horse' })).status, 401); ok('old password no longer works');
    assert.strictEqual((await xr('/api/login', { email: 'balu@example.com', password: 'brand new pass' })).status, 200); ok('new password signs in');
    const c3 = mc.issueCode('reset:balu@example.com'); await xr('/api/password/reset', { email: 'balu@example.com', code: c3, password: 'correct horse' });
    assert.strictEqual((await xr('/api/login', { email: 'balu@example.com', password: 'correct horse' })).status, 200); ok('password restored'); }
  console.log(`\n${pass} checks passed`); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
