'use strict';
// SamAI server: accounts, sessions, REST API and static hosting. Zero dependencies (Node 18+).
const http = require('http');
// optional .env file next to server.js (KEY=value per line); real environment variables win
let ENV_FOUND = false;
try { for (const l of require('fs').readFileSync(require('path').join(__dirname, '.env'), 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2'); } ENV_FOUND = true; } catch { /* no .env */ }
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Store, uid: newId } = require('./lib/store');
const agent = require('./lib/agent');
const Tl = require('./lib/tools');
const smtp = require('./lib/smtp');
const imap = require('./lib/imap');
const oauth = require('./lib/oauth');
const llm = require('./lib/llm');

const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const PUBLIC = path.join(__dirname, 'public');
const SECURE_COOKIES = process.env.SECURE_COOKIES === '1';
const SESSION_MS = 14 * 864e5;
fs.mkdirSync(DATA_DIR, { recursive: true });
const store = new Store(path.join(DATA_DIR, 'samai.json'));
const db = store.db;
// The local model is ON by default (it only runs if a model server is reachable); users can switch it off in Settings.
const llmOn = u => (u.llm ? !!u.llm.enabled : true);
const llmParserOn = u => !(u.llm && u.llm.parser === false);
const unameKey = n => String(n || '').trim().toLowerCase();
const usernameTaken = n => Object.values(db.users).some(u => unameKey(u.name) === unameKey(n));
const validUsername = n => /^[^@\s][^@]{1,58}[^@\s]$/.test(n) ? true : false;
// one-time migration: web search is now on by default for existing accounts
for (const u of Object.values(db.users)) if (u.perms && !u.webDefaultOn) { u.perms.web = true; u.webDefaultOn = true; }
const byEmail = new Map(Object.values(db.users).map(u => [u.email, u.id])); // O(1) login lookup

// ---- secret for encrypting stored SMTP passwords ----
const keyFile = path.join(DATA_DIR, 'secret.key');
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
const KEY = Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'hex');
const enc = s => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv); const b = Buffer.concat([c.update(s, 'utf8'), c.final()]); return [iv, c.getAuthTag(), b].map(x => x.toString('base64')).join('.'); };
const dec = s => { const [iv, tag, b] = s.split('.').map(x => Buffer.from(x, 'base64')); const d = crypto.createDecipheriv('aes-256-gcm', KEY, iv); d.setAuthTag(tag); return Buffer.concat([d.update(b), d.final()]).toString('utf8'); };

// ---- passwords & sessions ----
const scrypt = require('util').promisify(crypto.scrypt);
const hashPw = async (pw, salt) => (await scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 })).toString('hex'); // async: never blocks the event loop
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const DUMMY_SALT = crypto.randomBytes(16).toString('hex');
async function verifyPw(user, pw) {
  const h = await hashPw(pw, user ? user.salt : DUMMY_SALT);
  return !!user && crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(user.hash, 'hex'));
}
function startSession(res, userId) {
  const tok = crypto.randomBytes(32).toString('hex');
  db.sessions[sha(tok)] = { uid: userId, exp: Date.now() + SESSION_MS };
  store.save();
  res.setHeader('Set-Cookie', `samai_sid=${tok}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${SECURE_COOKIES ? '; Secure' : ''}`);
}
function cookie(req, name) { const m = (req.headers.cookie || '').match(new RegExp('(?:^|; )' + name + '=([^;]+)')); return m ? m[1] : null; }
function sessionUser(req) {
  const tok = cookie(req, 'samai_sid'); if (!tok) return null;
  const s = db.sessions[sha(tok)]; if (!s) return null;
  if (s.exp < Date.now()) { delete db.sessions[sha(tok)]; return null; }
  return db.users[s.uid] || null;
}

// ---- rate limiting ----
const hits = new Map();
function limited(key, max, ms) {
  const now = Date.now(); const a = (hits.get(key) || []).filter(t => now - t < ms);
  a.push(now); hits.set(key, a); return a.length > max;
}
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (!a.length || now - a[a.length - 1] > 3600e3) hits.delete(k); for (const [k, s] of Object.entries(db.sessions)) if (s.exp < now) delete db.sessions[k]; }, 600e3).unref();

// ---- data model ----
const EMPTY = () => ({ tasks: [], reminders: [], events: [], notes: [], memory: [], emails: [], messages: [], calls: [], contacts: [], routines: [], docs: [], uploads: [], chat: [], audit: [] });
function dataOf(u) { const d = db.data[u.id] || (db.data[u.id] = EMPTY()); for (const [k, v] of Object.entries(EMPTY())) if (!d[k]) d[k] = v; return d; }
const SPEC = {
  tasks: { title: 's', due: 'n', priority: 's', done: 'b' }, reminders: { text: 's', at: 'n', fired: 'b' },
  events: { title: 's', start: 'n', end: 'n', location: 's', type: 's' }, notes: { title: 's', body: 's' }, memory: { raw: 's' },
  emails: { folder: 's', from: 's', to: 's', toName: 's', subject: 's', body: 's', read: 'b' },
  messages: { contact: 's', channel: 's', dir: 's', text: 's', status: 's', read: 'b' }, calls: { contact: 's', dir: 's', duration: 'n', note: 's', status: 's' },
  contacts: { name: 's', phone: 's', email: 's', notes: 's' }, routines: { name: 's', steps: 'a' }, docs: { title: 's', text: 's' },
};
const ENUM = { priority: ['low', 'normal', 'high'], folder: ['inbox', 'drafts', 'sent', 'outbox'], channel: ['sms', 'whatsapp', 'telegram', 'other'], dir: ['in', 'out', 'missed'], status: ['draft', 'sent', 'received', 'logged', 'scheduled'] };
function sanitize(coll, body) {
  const out = {};
  for (const [k, t] of Object.entries(SPEC[coll])) {
    if (!(k in body)) continue; let v = body[k];
    if (t === 's') { v = String(v ?? '').slice(0, coll === 'docs' ? 500000 : 20000); if (ENUM[k] && v && !ENUM[k].includes(v)) throw new Error(`invalid ${k}`); }
    else if (t === 'n') { v = v === null || v === '' ? null : Number(v); if (v !== null && !isFinite(v)) throw new Error(`invalid ${k}`); }
    else if (t === 'b') v = !!v;
    else if (t === 'a') v = (Array.isArray(v) ? v : String(v).split(/\n|;/)).map(x => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 30);
    out[k] = v;
  }
  return out;
}
const REQUIRED = { tasks: ['title'], reminders: ['text', 'at'], events: ['title', 'start'], notes: ['body'], memory: ['raw'], contacts: ['name'], routines: ['name'], docs: ['title', 'text'], emails: ['subject'], messages: ['contact', 'text'], calls: ['contact'] };

function publicUser(u) {
  const im = u.imap ? { host: u.imap.host, port: u.imap.port, user: u.imap.user, secure: u.imap.secure, hasPass: !!u.imap.pass, last: u.imap.last || null } : null;
  const s = u.smtp ? { host: u.smtp.host, port: u.smtp.port, user: u.smtp.user, from: u.smtp.from, secure: u.smtp.secure, hasPass: !!u.smtp.pass } : null;
  return { id: u.id, name: u.name, email: u.email, perms: u.perms, smtp: s, imap: im, llm: { enabled: llmOn(u), model: (u.llm && u.llm.model) || llm.DEFAULT_MODEL, parser: !(u.llm && u.llm.parser === false) }, created: u.created, avatar: Number.isInteger(u.avatar) ? u.avatar : null };
}
// Prove a person owns a mailbox by logging in to its real mail server with the password they typed.
// The server is derived from the address's domain (never user-supplied) and private addresses are refused.
async function verifyMailbox(email, pass) {
  const ov = process.env.EMAIL_IMAP_OVERRIDE; let cfg;
  if (ov) { const [host, port, secure] = ov.split(':'); cfg = { host, port: +port, secure: secure || 'tls' }; }
  else {
    const host = imap.guessHost(email);
    if (!host) throw Object.assign(new Error("That provider doesn't allow password sign-in checks (e.g. Proton). Use the emailed-code option instead."), { code: 400 });
    let addrs; try { addrs = await require('dns').promises.lookup(host, { all: true }); } catch { throw Object.assign(new Error('Invalid email or password'), { code: 400 }); }
    if (!addrs.length || addrs.some(a => Tl.privateIp(a.address))) throw Object.assign(new Error("Couldn't verify this mailbox automatically."), { code: 400 });
    cfg = { host, port: 993, secure: 'tls' };
  }
  try { await imap.test({ ...cfg, user: email, pass }); return cfg; }
  catch (e) {
    const m = String(e.message);
    if (/login|authenticat|credential|password|application-specific|invalid|AUTHENTICATIONFAILED|NO /i.test(m) && !/ECONN|ENOTFOUND|timed out|closed/i.test(m)) throw Object.assign(new Error('Invalid email or password'), { code: 400 });
    throw Object.assign(new Error('Couldn\u2019t reach your mail server. Please try again.'), { code: 502 });
  }
}
const publicUrl = () => (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const oauthPending = new Map(); // one-time token -> { email, name, exp }
const setOv = (res, tok, age) => res.setHeader('Set-Cookie', `samai_ov=${tok}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${SECURE_COOKIES ? '; Secure' : ''}`);
const lastSync = new Map();
async function syncInbox(u, force) {
  const c = u.imap; if (!c || !c.host) throw new Error('Inbox is not connected. Add it in Settings → Advanced → Read your inbox.');
  const prev = lastSync.get(u.id); if (!force && prev && Date.now() - prev < 20000) return { added: 0, total: null, cached: true };
  const r = await imap.fetchRecent({ ...c, pass: c.pass ? dec(c.pass) : '' }, { limit: 30 });
  lastSync.set(u.id, Date.now());
  const d = dataOf(u), have = new Set(d.emails.map(e => e.mid).filter(Boolean)); let added = 0;
  for (const m of r.messages) {
    if (have.has(m.mid)) continue;
    d.emails.push({ id: newId(), folder: 'inbox', from: m.from || '(unknown)', to: m.to || u.email, subject: m.subject, body: m.body || '(no text content)', date: m.date, read: m.seen, mid: m.mid, source: 'imap' }); added++;
  }
  const imapMail = d.emails.filter(e => e.source === 'imap').sort((a, b) => b.date - a.date);
  if (imapMail.length > 300) { const drop = new Set(imapMail.slice(300).map(e => e.id)); d.emails = d.emails.filter(e => !drop.has(e.id)); }
  c.last = Date.now(); store.save(); return { added, total: r.total };
}
function mkCtx(u, off) {
  const d = dataOf(u);
  const ctx = { uid: u.id, user: u, d, off: Number.isFinite(+off) ? +off : 0, perms: u.perms, root: DATA_DIR, save: () => store.save(), depth: 0 };
  if (llmOn(u)) {
    ctx.llm = msgs => llm.chat(msgs, { model: (!llm.HOSTED && u.llm && u.llm.model) || llm.DEFAULT_MODEL });
    if (llmParserOn(u)) ctx.llmParse = msgs => llm.chat(msgs, { model: llm.PARSER_MODEL || (!llm.HOSTED && u.llm && u.llm.model) || llm.DEFAULT_MODEL, temperature: 0, maxTokens: 80, timeout: 30000 });
  }
  if (u.smtp && u.smtp.host) ctx.sendMail = m => smtp.send({ ...u.smtp, pass: u.smtp.pass ? dec(u.smtp.pass) : '' }, m);
  if (u.imap && u.imap.host) ctx.syncMail = () => syncInbox(u);
  return ctx;
}

// ---- http helpers ----
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
function send(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(b); }
function readBody(req, limit = 1.2e6) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > limit) { reject(Object.assign(new Error('payload too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (!n) return resolve({}); try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(Object.assign(new Error('invalid JSON'), { code: 400 })); } });
    req.on('error', reject);
  });
}
const SEC_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; media-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
};
const dns = require('dns').promises;
const mailcheck = require('./lib/mailcheck');
const uploads = require('./lib/uploads');
const SERVER_SMTP = mailcheck.serverSmtp();
// Local/private use: with no email sending, no sign-in provider and no https PUBLIC_URL configured, nothing can prove an address,
// so sign-up works with a plain email check. Once any proof is configured (or the site is public https) proof is required.
// ALLOW_UNVERIFIED_SIGNUP=1 forces this on, =0 forces it off.
const openSignup = () => { const f = process.env.ALLOW_UNVERIFIED_SIGNUP; if (f === '1') return true; if (f === '0') return false; const o = oauth.config(); return !SERVER_SMTP && !Object.keys(oauth.BASE).some(k => o[k]) && !/^https:/i.test(process.env.PUBLIC_URL || ''); }; // when set, sign-up requires an emailed code
const PROBE = process.env.EMAIL_PROBE !== '0';
// Default: an address is rejected only when its mail server says the mailbox does not exist. Many networks block outbound
// port 25, so a check that cannot be completed shows a notice but is allowed. Set EMAIL_STRICT=1 to reject those too,
// or (best) configure SMTP_* so a confirmation code is emailed.
const STRICT = PROBE && process.env.EMAIL_STRICT === '1';
const UNVERIFIABLE = "We couldn't confirm that this mailbox exists. Check the spelling, or use an address whose mail server answers checks. (Admin: set SMTP_HOST/SMTP_USER/SMTP_PASS so SamAI can email a confirmation code instead.)";
const UNVERIFIED_NOTE = "Looks valid, but this network can't confirm the mailbox exists. Please double-check the spelling.";
const dnsCache = new Map(); // domain -> {ok, t}
// Does the domain exist and accept mail? Only a definite "no such domain / no mail records" answer
// is treated as failure; timeouts or an offline server fail open so sign-up never breaks without internet.
const STRICT_DNS = process.env.EMAIL_PROBE !== '0' && process.env.EMAIL_STRICT === '1';
async function domainAcceptsMail(domain) {
  if (process.env.EMAIL_DNS_CHECK === '0') return true;
  const hit = dnsCache.get(domain); if (hit && Date.now() - hit.t < 3600e3) return hit.ok;
  const withTimeout = p => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), 3000))]);
  let ok = true;
  try {
    const mx = await withTimeout(dns.resolveMx(domain));
    ok = mx.some(m => m.exchange && m.exchange !== '.');
    if (!ok) throw Object.assign(new Error('null mx'), { code: 'ENODATA' });
  } catch (e) {
    if (e.code === 'ENOTFOUND' || e.code === 'ENODATA') {
      try { await withTimeout(dns.resolve4(domain)); ok = true; } catch (e2) { ok = !(e2.code === 'ENOTFOUND' || e2.code === 'ENODATA'); }
    } else ok = !STRICT_DNS;
  }
  if (dnsCache.size > 2000) dnsCache.clear();
  dnsCache.set(domain, { ok, t: Date.now() });
  return ok;
}
const validAvatar = a => (Number.isInteger(a) && a >= 0 && a < 20 ? a : undefined);
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length < 200;

// ---- API ----
async function api(req, res, url) {
  const ip = (process.env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
  if (limited('ip:' + ip, 600, 60e3)) return send(res, 429, { error: 'Too many requests' });
  if (req.method !== 'GET' && req.headers['x-samai'] !== '1') return send(res, 403, { error: 'Missing X-SamAI header' });
  const p = url.pathname, M = req.method;
  let body = {};
  if (M !== 'GET' && M !== 'DELETE' || (M === 'DELETE' && Number(req.headers['content-length'] || 0) > 0)) body = await readBody(req, p === '/api/uploads' ? 9.6e6 : undefined);

  if (p === '/api/health') return send(res, 200, { ok: true, users: Object.keys(db.users).length });
  if (p === '/api/username-check' && M === 'GET') {
    if (limited('uchk:' + ip, 60, 60e3)) return send(res, 429, { error: 'Too many checks, slow down' });
    const n = String(url.searchParams.get('name') || '').trim();
    if (!validUsername(n)) return send(res, 200, { status: 'invalid', message: 'Use 3 or more characters, without “@”' });
    return send(res, 200, usernameTaken(n) ? { status: 'taken', message: 'That username is taken' } : { status: 'ok', message: 'Username is available' });
  }
  if (p === '/api/email-check' && M === 'GET') {
    if (limited('echk:' + ip, 40, 60e3)) return send(res, 429, { error: 'Too many checks, slow down' });
    const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
    if (!validEmail(email)) return send(res, 200, { status: 'invalid', message: 'Enter a valid email address' });
    if (byEmail.has(email)) return send(res, 200, { status: 'taken', message: 'An account with this email already exists. Sign in instead.' });
    if (!(await domainAcceptsMail(email.split('@')[1]))) return send(res, 200, { status: 'nodomain', message: "That email domain doesn't seem to exist" });
    const verify = !!SERVER_SMTP;
    if (!verify && PROBE) {
      const st = await mailcheck.mailboxStatus(email);
      if (st === 'missing') return send(res, 200, { status: 'nomailbox', message: "This email address doesn't exist", verify });
      if (st === 'exists') return send(res, 200, { status: 'ok', message: 'Email exists and is available', verify });
      if (STRICT) return send(res, 200, { status: 'unverifiable', message: UNVERIFIABLE, verify });
      return send(res, 200, { status: 'unverified', message: UNVERIFIED_NOTE, verify });
    }
    return send(res, 200, { status: 'ok', message: verify ? 'Email is available. We will send you a code to confirm it.' : 'Email is available', verify });
  }
  if (p === '/api/register/code' && M === 'POST') {
    if (!SERVER_SMTP) return send(res, 400, { error: 'Email codes are not enabled on this server' });
    const email = String(body.email || '').trim().toLowerCase();
    if (limited('code-ip:' + ip, 10, 3600e3) || limited('code:' + email, 3, 600e3)) return send(res, 429, { error: 'Too many codes requested, try again later' });
    if (!validEmail(email)) return send(res, 400, { error: 'Enter a valid email address' });
    if (byEmail.has(email)) return send(res, 409, { error: 'An account with this email already exists. Sign in instead.' });
    if (!(await domainAcceptsMail(email.split('@')[1]))) return send(res, 400, { error: "That email domain doesn't seem to exist" });
    const code = mailcheck.issueCode(email);
    try { await smtp.send(SERVER_SMTP, { to: email, subject: 'Your SamAI verification code', body: `Your SamAI code is ${code}\n\nIt expires in 10 minutes. If you did not request it, ignore this email.` }); }
    catch (e) { mailcheck.dropCode(email); return send(res, 502, { error: 'Could not send the code: ' + String(e.message || e).slice(0, 120) }); }
    return send(res, 200, { ok: true });
  }
  // Which web sources can this server reach? Shows counts only (no secrets); limited so it cannot be used to hammer other sites.
  if (p === '/api/web/check' && M === 'GET') {
    if (limited('webcheck:' + ip, 6, 3600000)) return send(res, 429, { error: 'Too many checks. Try again later.' });
    const Web = require('./lib/web'), Live = require('./lib/live'), Tl = require('./lib/tools');
    const probe = async (name, fn) => { const t0 = Date.now(); try { const r = await fn(); return [name, { ok: !!(Array.isArray(r) ? r.length : r), results: Array.isArray(r) ? r.length : r ? 1 : 0, ms: Date.now() - t0 }]; } catch (e) { return [name, { ok: false, error: String(e.message || e).slice(0, 80), ms: Date.now() - t0 }]; } };
    const rows = await Promise.all([
      probe('search_service_key', () => Web.apiSearch('current gold price')),
      probe('search_bing', () => Web.bingSearch('current gold price', Tl.safeFetch)),
      probe('search_duckduckgo', () => Web.webSearch('current gold price', async (u, o) => { if (!/duckduckgo/.test(u)) throw new Error('skip'); return Tl.safeFetch(u, o); })),
      probe('news_google', () => Web.googleNews('india', Tl.safeFetch)),
      probe('news_bing', () => Web.bingNews('india', Tl.safeFetch)),
      probe('wikipedia', () => Web.article('frontend development')),
      probe('live_gold_price', () => Live.quote('gold price today'))
    ]);
    return send(res, 200, { build: { commit: String(process.env.RENDER_GIT_COMMIT || 'unknown').slice(0, 7), node: process.version, searchKey: Web.keyed() || 'none' }, ...Object.fromEntries(rows) });
  }
  if (p === '/api/oauth/providers' && M === 'GET') return send(res, 200, (() => { const o = oauth.config(), r = {}; for (const k of Object.keys(oauth.BASE)) r[k] = !!o[k]; r.open = openSignup(); return r; })());
  if (p === '/api/oauth/start' && M === 'GET') {
    if (limited('oas:' + ip, 20, 60e3)) return send(res, 429, { error: 'Too many attempts' });
    const prov = url.searchParams.get('provider'); const OAUTH = oauth.config(); if (!OAUTH[prov]) return send(res, 404, { error: 'That sign-in method is not enabled' });
    res.writeHead(302, { Location: oauth.begin(OAUTH, prov, publicUrl() + '/api/oauth/callback') }); return res.end();
  }
  if (p === '/api/oauth/callback' && M === 'GET') {
    const OAUTH = oauth.config(); const back = q => { res.writeHead(302, { Location: '/?' + q }); res.end(); };
    if (url.searchParams.get('error')) return back('oauth_error=cancelled');
    try {
      const who = await oauth.finish(OAUTH, url.searchParams.get('state') || '', url.searchParams.get('code') || '', publicUrl() + '/api/oauth/callback');
      const existing = db.users[byEmail.get(who.email)];
      if (existing) { startSession(res, existing.id); res.writeHead(302, { Location: '/', 'Set-Cookie': res.getHeader('Set-Cookie') }); return res.end(); }
      const tok = crypto.randomBytes(24).toString('hex'); oauthPending.set(tok, { email: who.email, name: who.name, exp: Date.now() + 15 * 60e3 });
      for (const [k, v] of oauthPending) if (v.exp < Date.now()) oauthPending.delete(k);
      setOv(res, tok, 900); res.writeHead(302, { Location: '/?oauth=1', 'Set-Cookie': res.getHeader('Set-Cookie') }); return res.end();
    } catch (e) { return back('oauth_error=' + encodeURIComponent(e.message.slice(0, 100))); }
  }
  if (p === '/api/oauth/pending' && M === 'GET') {
    const v = oauthPending.get(cookie(req, 'samai_ov') || ''); if (!v || v.exp < Date.now()) return send(res, 200, {});
    return send(res, 200, { email: v.email, name: v.name });
  }
  if (p === '/api/register/mailbox' && M === 'POST') {
    if (limited('mbx:' + ip, 8, 600e3)) return send(res, 429, { error: 'Too many checks, try again in a few minutes' });
    const email = String(body.email || '').trim().toLowerCase(), mp = String(body.mailPass || '');
    if (!validEmail(email) || !mp) return send(res, 400, { error: 'Enter your email and its password' });
    if (byEmail.has(email)) return send(res, 409, { error: 'An account with this email already exists. Sign in instead.' });
    try { const c = await verifyMailbox(email, mp); return send(res, 200, { ok: true, host: c.host }); } catch (e) { return send(res, e.code || 502, { error: e.message }); }
  }
  if (p === '/api/register' && M === 'POST') {
    if (limited('auth:' + ip, 10, 60e3)) return send(res, 429, { error: 'Too many attempts, try again in a minute' });
    const name = String(body.name || '').trim().slice(0, 60), email = String(body.email || '').trim().toLowerCase(), pw = String(body.password || '');
    if (!validUsername(name)) return send(res, 400, { error: 'Choose a username of 3 or more characters, without “@”' });
    if (usernameTaken(name)) return send(res, 409, { error: 'That username is taken. Choose another.' });
    if (!validEmail(email)) return send(res, 400, { error: 'Enter a valid email address' });
    if (pw.length < 8 || pw.length > 200) return send(res, 400, { error: 'Password must be at least 8 characters' });
    if (byEmail.has(email)) return send(res, 409, { error: 'An account with this email already exists. Sign in instead.' });
    const mailPass = String(body.mailPass || ''); let mailCfg = null, viaOauth = null;
    if (body.oauth === true) { const tk = cookie(req, 'samai_ov') || '', pv = oauthPending.get(tk); if (!pv || pv.exp < Date.now() || pv.email !== email) return send(res, 400, { error: 'Your Google/Microsoft confirmation expired. Please start again.' }); viaOauth = tk; }
    if (viaOauth) { /* provider confirmed the address */ }
    else if (mailPass) {
      if (limited('mbx:' + ip, 8, 600e3)) return send(res, 429, { error: 'Too many checks, try again in a few minutes' });
      try { mailCfg = await verifyMailbox(email, mailPass); } catch (e) { return send(res, e.code || 502, { error: e.message }); }
    }
    else if (!(await domainAcceptsMail(email.split('@')[1]))) return send(res, 400, { error: "That email domain doesn't seem to exist" });
    if (viaOauth || mailCfg) { /* proven: the provider or the real mail server confirmed this address */ }
    else if (SERVER_SMTP) { if (!mailcheck.checkCode(email, body.code)) return send(res, 400, { error: 'Enter the 6-digit code we emailed you (it may have expired)' }); }
    else if (!openSignup()) return send(res, 400, { error: 'Please confirm your email with its password, or continue with Google/Microsoft.' });
    else if (PROBE) { const st = await mailcheck.mailboxStatus(email); if (st === 'missing') return send(res, 400, { error: "This email address doesn't exist" }); if (st !== 'exists' && STRICT) return send(res, 400, { error: UNVERIFIABLE }); }
    if (byEmail.has(email)) return send(res, 409, { error: 'An account with this email already exists. Sign in instead.' });
    const salt = crypto.randomBytes(16).toString('hex');
    const u = { id: newId() + newId(), name, email, avatar: validAvatar(body.avatar), salt, hash: await hashPw(pw, salt), perms: { ...agent.DEFAULT_PERMS }, created: Date.now(), emailVerified: !!(mailCfg || viaOauth) };
    if (mailCfg && body.connectInbox === true) u.imap = { host: mailCfg.host, port: mailCfg.port, user: email, secure: mailCfg.secure, pass: enc(mailPass) };
    db.users[u.id] = u; byEmail.set(email, u.id); const ctx = mkCtx(u, body.tz); if (body.sample === true) agent.seed(ctx);
    if (viaOauth) oauthPending.delete(viaOauth);
    startSession(res, u.id); store.save();
    return send(res, 201, { user: publicUser(u) });
  }
  // ---- forgot password: emailed 6-digit code, then a new password ----
  if (p === '/api/password/forgot' && M === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    if (limited('fp-ip:' + ip, 10, 3600e3) || limited('fp:' + email, 3, 600e3)) return send(res, 429, { error: 'Too many requests, try again in a few minutes' });
    if (!validEmail(email)) return send(res, 400, { error: 'Enter a valid email address' });
    const u = db.users[byEmail.get(email)];
    // sender: the server's SMTP if configured, otherwise the account's own saved SMTP (the code goes to the account's own address)
    const cfg = SERVER_SMTP || (u && u.smtp && u.smtp.host ? { ...u.smtp, pass: u.smtp.pass ? dec(u.smtp.pass) : '' } : null);
    if (u && cfg) {
      const code = mailcheck.issueCode('reset:' + email);
      try { await smtp.send(cfg, { to: email, subject: 'Your SamAI password reset code', body: `Your SamAI password reset code is ${code}\n\nIt expires in 10 minutes. If you did not ask for it, ignore this email and your password stays the same.` }); }
      catch (e) { mailcheck.dropCode('reset:' + email); console.error('[reset-code] send failed:', String(e.message || e).slice(0, 200)); }
    }
    // same answer whether or not the account exists, so this cannot be used to find accounts
    return send(res, 200, { ok: true, serverMail: !!SERVER_SMTP });
  }
  if (p === '/api/password/reset' && M === 'POST') {
    const email = String(body.email || '').trim().toLowerCase(), pw = String(body.password || '');
    if (limited('rp-ip:' + ip, 15, 3600e3) || limited('rp:' + email, 10, 600e3)) return send(res, 429, { error: 'Too many attempts, try again in a few minutes' });
    if (pw.length < 8 || pw.length > 200) return send(res, 400, { error: 'Password must be at least 8 characters' });
    const u = db.users[byEmail.get(email)];
    if (!u || !mailcheck.checkCode('reset:' + email, body.code)) return send(res, 400, { error: 'That code is wrong or has expired. Ask for a new one.' });
    u.salt = crypto.randomBytes(16).toString('hex'); u.hash = await hashPw(pw, u.salt);
    for (const [k, s] of Object.entries(db.sessions)) if (s.uid === u.id) delete db.sessions[k]; // sign out everywhere
    store.save(); return send(res, 200, { ok: true });
  }
  if (p === '/api/login' && M === 'POST') {
    const idf = String(body.email || body.id || '').trim().toLowerCase();
    if (limited('auth:' + ip, 10, 60e3) || limited('login:' + idf, 8, 300e3)) return send(res, 429, { error: 'Too many attempts, try again in a few minutes' });
    const cands = idf.includes('@') ? [db.users[byEmail.get(idf)]].filter(Boolean) : Object.values(db.users).filter(x => unameKey(x.name) === idf).slice(0, 3);
    let u = null; const pw = String(body.password || '');
    if (!cands.length) await verifyPw(undefined, pw); // keep timing similar
    for (const c of cands) if (await verifyPw(c, pw)) { u = c; break; }
    if (!u) return send(res, 401, { error: 'Incorrect email or username, or password' });
    startSession(res, u.id); return send(res, 200, { user: publicUser(u) });
  }
  if (p === '/api/logout' && M === 'POST') {
    const tok = cookie(req, 'samai_sid'); if (tok) { delete db.sessions[sha(tok)]; store.save(); }
    res.setHeader('Set-Cookie', 'samai_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return send(res, 200, { ok: true });
  }

  const u = sessionUser(req);
  if (!u) return send(res, 401, { error: 'Please sign in' });
  const d = dataOf(u);
  const tz = url.searchParams.get('tz') ?? body.tz;

  if (p === '/api/me') return send(res, 200, { user: publicUser(u), permsInfo: agent.PERMS });
  if (p === '/api/data') { const { audit, chat, ...rest } = d; return send(res, 200, { ...rest, chat: chat.slice(-60), files: u.perms.files ? Tl.files.list(DATA_DIR, u.id) : [] }); }
  if (p === '/api/chat' && M === 'POST') {
    if (limited('chat:' + u.id, 60, 60e3)) return send(res, 429, { error: 'Slow down a little' });
    const text = String(body.text || '').trim().slice(0, 4000); if (!text) return send(res, 400, { error: 'Empty message' });
    const ctx = mkCtx(u, tz);
    const out = await agent.handle(ctx, text);
    d.chat.push({ role: 'user', text, ts: Date.now() }, { role: 'sam', text: out.reply, ts: Date.now(), steps: out.steps, actions: out.actions, card: out.card });
    if (d.chat.length > 200) d.chat.splice(0, d.chat.length - 200);
    store.save(); return send(res, 200, out);
  }
  if (p === '/api/chat/clear' && M === 'POST') { d.chat.length = 0; store.save(); return send(res, 200, { ok: true }); }
  if (p === '/api/briefing') { const out = await agent.handle(mkCtx(u, tz), 'summarize today'); return send(res, 200, out); }
  if (p === '/api/due') {
    const now = Date.now(), out = [];
    d.reminders.forEach(r => { if (!r.fired && r.at <= now) { r.fired = true; out.push({ kind: 'reminder', title: 'Reminder', body: r.text }); } });
    d.events.forEach(e => { if (!e.notified && e.start - now <= 10 * 60e3 && e.start > now - 5 * 60e3) { e.notified = true; out.push({ kind: 'event', title: 'Starting soon', body: `${e.title} in ${Math.max(0, Math.round((e.start - now) / 60000))} min` }); } });
    if (out.length) store.save(); return send(res, 200, { due: out });
  }
  if (p === '/api/settings' && M === 'POST') {
    if (body.name !== undefined) u.name = String(body.name).trim().slice(0, 60) || u.name;
    if (body.avatar !== undefined) { const a = validAvatar(body.avatar); if (a === undefined) return send(res, 400, { error: 'Invalid avatar' }); u.avatar = a; }
    if (body.perms && typeof body.perms === 'object') for (const k of Object.keys(agent.PERMS)) if (k in body.perms) u.perms[k] = !!body.perms[k];
    if (body.llm && typeof body.llm === 'object') { const m = String(body.llm.model || '').trim().slice(0, 80); if (m && !/^[\w.:\/-]+$/.test(m)) return send(res, 400, { error: 'Invalid model name' }); u.llm = { enabled: !!body.llm.enabled, model: m || (u.llm && u.llm.model) || llm.DEFAULT_MODEL, parser: body.llm.parser === undefined ? !(u.llm && u.llm.parser === false) : !!body.llm.parser }; }
    if (body.smtp === null) delete u.smtp;
    else if (body.smtp) {
      const s = body.smtp, prev = u.smtp || {};
      u.smtp = { host: String(s.host || '').trim().slice(0, 200), port: +s.port || 587, user: String(s.user || '').trim().slice(0, 200), from: String(s.from || s.user || '').trim().slice(0, 200), secure: ['tls', 'starttls', 'none'].includes(s.secure) ? s.secure : undefined, pass: s.pass ? enc(String(s.pass)) : prev.pass };
    }
    if (body.imap === null) delete u.imap;
    else if (body.imap) {
      const s = body.imap, prev = u.imap || {};
      u.imap = { host: String(s.host || '').trim().slice(0, 200), port: +s.port || 993, user: String(s.user || '').trim().slice(0, 200), secure: s.secure === 'none' ? 'none' : 'tls', pass: s.pass ? enc(String(s.pass)) : prev.pass, last: prev.last };
    }
    store.save(); return send(res, 200, { user: publicUser(u) });
  }
  if (p === '/api/imap/test' && M === 'POST') {
    if (!u.imap || !u.imap.host) return send(res, 400, { error: 'Save your inbox settings first' });
    if (limited('imap:' + u.id, 10, 60000)) return send(res, 429, { error: 'Too many attempts, wait a minute.' });
    try { const r = await imap.test({ ...u.imap, pass: u.imap.pass ? dec(u.imap.pass) : '' }); return send(res, 200, { ok: true, total: r.total }); }
    catch (e) { return send(res, 502, { error: 'Inbox connection failed: ' + e.message }); }
  }
  if (p === '/api/mail/sync' && M === 'POST') {
    if (limited('sync:' + u.id, 20, 60000)) return send(res, 429, { error: 'Too many refreshes, wait a minute.' });
    try { const r = await syncInbox(u, true); return send(res, 200, r); } catch (e) { return send(res, 502, { error: e.message }); }
  }
  if (p === '/api/smtp/test' && M === 'POST') {
    if (!u.smtp || !u.smtp.host) return send(res, 400, { error: 'Save your SMTP settings first' });
    try { await smtp.send({ ...u.smtp, pass: u.smtp.pass ? dec(u.smtp.pass) : '' }, { to: u.email, subject: 'SamAI test message', body: 'Your SamAI email sending is working.' }); return send(res, 200, { ok: true }); }
    catch (e) { return send(res, 502, { error: 'SMTP failed: ' + e.message }); }
  }
  if (p === '/api/llm') { const st = await llm.status(url.searchParams.get('refresh') === '1'); return send(res, 200, { ...st, defaultModel: llm.DEFAULT_MODEL, enabled: llmOn(u), model: (u.llm && u.llm.model) || llm.DEFAULT_MODEL, parser: !(u.llm && u.llm.parser === false) }); }
  if (p === '/api/contacts/import' && M === 'POST') {
    const list = Array.isArray(body.contacts) ? body.contacts.slice(0, 500) : []; let added = 0, skipped = 0;
    const norm = x => String(x || '').replace(/[^\d+]/g, '');
    for (const c of list) {
      const name = String(c.name || '').trim().slice(0, 200), phone = String(c.phone || '').trim().slice(0, 40), email = String(c.email || '').trim().toLowerCase().slice(0, 200);
      if (!name && !phone && !email) { skipped++; continue; }
      const nm = name || email || phone;
      const dup = d.contacts.find(x => (phone && norm(x.phone) && norm(x.phone) === norm(phone)) || (email && x.email && x.email.toLowerCase() === email) || (!phone && !email && x.name.toLowerCase() === nm.toLowerCase()));
      if (dup) { skipped++; continue; }
      d.contacts.push({ id: newId(), created: Date.now(), name: nm, phone, email, notes: '' }); added++;
    }
    store.save(); return send(res, 200, { added, skipped });
  }
  if (p === '/api/clear-sample' && M === 'POST') { agent.clearSample(d); store.save(); return send(res, 200, { ok: true }); }
  if (p === '/api/export') { res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="samai-export.json"' }); return res.end(JSON.stringify({ user: publicUser(u), data: d }, null, 2)); }
  if (p === '/api/account' && M === 'DELETE') {
    if (!(await verifyPw(u, String(body.password || '')))) return send(res, 403, { error: 'Password incorrect' });
    uploads.removeAll(DATA_DIR, u.id); delete db.data[u.id]; delete db.users[u.id]; byEmail.delete(u.email); for (const [k, s] of Object.entries(db.sessions)) if (s.uid === u.id) delete db.sessions[k];
    try { fs.rmSync(path.join(DATA_DIR, 'workspaces', u.id), { recursive: true, force: true }); } catch { /* none */ }
    store.save(); res.setHeader('Set-Cookie', 'samai_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return send(res, 200, { ok: true });
  }

  let mm;
  if ((mm = p.match(/^\/api\/email\/([a-f0-9]+)\/send$/)) && M === 'POST') {
    if (!u.perms.email) return send(res, 403, { error: 'Email access is turned off in Settings' });
    return send(res, 200, await agent.doSendEmail(mkCtx(u, tz), mm[1]));
  }
  if ((mm = p.match(/^\/api\/message\/([a-f0-9]+)\/send$/)) && M === 'POST') {
    if (!u.perms.messages) return send(res, 403, { error: 'Messaging access is turned off in Settings' });
    return send(res, 200, agent.doSendMessage(mkCtx(u, tz), mm[1]));
  }
  if (p === '/api/audit') return send(res, 200, { audit: d.audit.slice(-40).reverse() });

  // ---- uploads: files, images and folders ----
  if (p === '/api/uploads' && M === 'GET') return send(res, 200, { files: d.uploads, limits: { file: uploads.MAX_FILE, total: uploads.MAX_TOTAL, count: uploads.MAX_COUNT } });
  if (p === '/api/uploads' && M === 'POST') {
    if (limited('up:' + u.id, 400, 600e3)) return send(res, 429, { error: 'Too many uploads, wait a few minutes' });
    const b64 = String(body.data || ''); if (!b64 || b64.length > 7.2e6) return send(res, 413, { error: 'File is too large (5 MB max)' });
    try {
      const meta = uploads.save(DATA_DIR, u.id, d.uploads, { name: body.name, path: body.path, buf: Buffer.from(b64, 'base64') });
      if (meta.text) { const doc = { id: newId(), title: meta.path, text: meta.text, created: Date.now(), uploadId: meta.id }; d.docs.push(doc); meta.docId = doc.id; delete meta.text; }
      d.uploads.push(meta); store.save(); return send(res, 200, { file: meta });
    } catch (e) { return send(res, e.code || 400, { error: e.message }); }
  }
  { const um = p.match(/^\/api\/uploads\/(\w{6,32})$/);
    if (um) {
      const f = d.uploads.find(x => x.id === um[1]); if (!f) return send(res, 404, { error: 'No such file' });
      if (M === 'DELETE') { uploads.remove(DATA_DIR, u.id, f.id); d.uploads = d.uploads.filter(x => x.id !== f.id); if (f.docId) d.docs = d.docs.filter(x => x.id !== f.docId); store.save(); return send(res, 200, { ok: true }); }
      if (M === 'GET') {
        let buf; try { buf = uploads.read(DATA_DIR, u.id, f.id); } catch { return send(res, 404, { error: 'File is missing on the server' }); }
        const inline = f.kind === 'image', ct = f.mime || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': ct, 'Content-Length': buf.length, 'Content-Disposition': (inline ? 'inline' : 'attachment') + '; filename*=UTF-8\'\'' + encodeURIComponent(f.name), 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'" });
        return res.end(buf);
      }
    } }

  // workspace files
  if (p === '/api/file') {
    if (!u.perms.files) return send(res, 403, { error: 'File access is turned off in Settings' });
    try {
      const name = url.searchParams.get('name') || body.name;
      if (M === 'GET') return send(res, 200, { name, text: Tl.files.read(DATA_DIR, u.id, name) });
      if (M === 'PUT') { Tl.files.write(DATA_DIR, u.id, name, String(body.text || '')); return send(res, 200, { ok: true }); }
      if (M === 'DELETE') { Tl.files.remove(DATA_DIR, u.id, name); return send(res, 200, { ok: true }); }
    } catch (e) { return send(res, 400, { error: e.message }); }
  }

  // generic CRUD
  const m = p.match(/^\/api\/c\/([a-z]+)(?:\/([a-f0-9]+))?$/);
  if (m && Object.hasOwn(SPEC, m[1])) {
    const coll = m[1], list = d[coll], id = m[2];
    try {
      if (M === 'POST' && !id) {
        const rec = sanitize(coll, body);
        for (const k of REQUIRED[coll] || []) if (rec[k] === undefined || rec[k] === '' || rec[k] === null) return send(res, 400, { error: `${k} is required` });
        const now = Date.now(); const item = { id: newId(), created: now, ...rec };
        if (coll === 'tasks') Object.assign(item, { done: false, priority: rec.priority || 'normal', due: rec.due ?? null });
        if (coll === 'reminders') item.fired = false;
        if (coll === 'events') item.end = rec.end || rec.start + 3600e3;
        if (coll === 'memory') item.text = item.raw, item.source = 'added in app';
        if (coll === 'notes') item.title = rec.title || rec.body.split(/\s+/).slice(0, 6).join(' ');
        if (coll === 'emails') Object.assign(item, { folder: rec.folder || 'drafts', from: rec.from || u.email, date: now, read: rec.read ?? true });
        if (coll === 'messages') Object.assign(item, { date: now, dir: rec.dir || 'out', status: rec.status || 'draft', channel: rec.channel || 'sms', read: true });
        if (coll === 'calls') Object.assign(item, { date: now, dir: rec.dir || 'out', status: rec.status || 'logged', duration: rec.duration || 0 });
        if (coll === 'routines') item.steps = rec.steps || [];
        list.push(item); store.save(); return send(res, 201, item);
      }
      const item = list.find(x => x.id === id); if (!item && id) return send(res, 404, { error: 'Not found' });
      if (M === 'PATCH' && item) { const rec = sanitize(coll, body); Object.assign(item, rec); if (coll === 'memory' && rec.raw) item.text = rec.raw; store.save(); return send(res, 200, item); }
      if (M === 'DELETE' && item) { list.splice(list.indexOf(item), 1); store.save(); return send(res, 200, { ok: true }); }
    } catch (e) { return send(res, 400, { error: e.message }); }
  }
  return send(res, 404, { error: 'Not found' });
}

// ---- static ----
const zlib = require('zlib');
const staticCache = new Map();
function loadStatic(file) {
  let st; try { st = fs.statSync(file); } catch { return null; }
  if (!st.isFile()) return null;
  const c = staticCache.get(file);
  if (c && c.mtime === st.mtimeMs) return c;
  const buf = fs.readFileSync(file), type = MIME[path.extname(file)] || 'application/octet-stream';
  const gz = /^(text|application\/(json|manifest)|image\/svg)/.test(type) && buf.length > 512 ? zlib.gzipSync(buf, { level: 9 }) : null;
  const ent = { mtime: st.mtimeMs, buf, gz, type, etag: '"' + crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16) + '"' };
  staticCache.set(file, ent); return ent;
}
function serveStatic(req, res, url) {
  let rel; try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  if (rel === '/') rel = '/index.html';
  let file = path.resolve(PUBLIC, '.' + rel);
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  let ent = loadStatic(file);
  if (!ent) { if (path.extname(rel)) { res.writeHead(404); return res.end('Not found'); } ent = loadStatic(path.join(PUBLIC, 'index.html')); }
  if (!ent) { res.writeHead(500); return res.end('error'); }
  const h = { 'Content-Type': ent.type, 'Cache-Control': 'no-cache', ETag: ent.etag, Vary: 'Accept-Encoding', ...SEC_HEADERS };
  if (req.headers['if-none-match'] === ent.etag) { res.writeHead(304, h); return res.end(); }
  const useGz = ent.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (useGz) h['Content-Encoding'] = 'gzip';
  res.writeHead(200, h); res.end(req.method === 'HEAD' ? undefined : useGz ? ent.gz : ent.buf);
}

const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SEC_HEADERS)) res.setHeader(k, v);
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serveStatic(req, res, url);
  } catch (e) {
    const code = e.code === 413 || e.code === 400 ? e.code : 500;
    if (code === 500) console.error(e);
    if (!res.headersSent) send(res, code, { error: code === 500 ? 'Internal error' : e.message });
  }
});
server.requestTimeout = 30000;
if (require.main === module) server.listen(PORT, HOST, () => { console.log(`SamAI running on http://localhost:${PORT}  (data: ${DATA_DIR})`); console.log(ENV_FOUND ? '.env: loaded' : '.env: NOT FOUND next to server.js (it must be named exactly .env)'); console.log(SERVER_SMTP ? `Email codes: ON (${SERVER_SMTP.host}:${SERVER_SMTP.port} as ${SERVER_SMTP.user || 'no user'}) - test with: node tools/test-mail.js you@example.com` : 'Email codes: OFF (set BREVO_API_KEY, or SMTP_HOST)'); });
module.exports = { server, store };
