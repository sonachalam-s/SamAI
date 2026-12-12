'use strict';
// Does this mailbox really exist? Two independent mechanisms, no third-party service:
//  1. probe(): asks the address's own mail server (SMTP RCPT TO, no message is sent). Best effort: many networks
//     block outbound port 25 and some servers accept everything, so "unknown" is a normal answer and never blocks sign-up.
//  2. a 6-digit code emailed through the server's own SMTP account (SMTP_* env vars): the only real proof of ownership.
const net = require('net'), dns = require('dns').promises, crypto = require('crypto');
const { privateIp } = require('./tools');

const REJECT = /(user|mailbox|recipient|address|account|exist|unknown|invalid|no such|not found|unavailable)/i;
const POLICY = /(spam|block|blacklist|blocklist|policy|reputation|rbl|denied|relay|authenticat|greylist)/i;

function dialog(address, port, email, { timeout, helo, from }) {
  return new Promise(resolve => {
    let done = false, step = 0, buf = '', acc = '';
    const sock = net.connect({ host: address, port });
    sock.setTimeout(timeout);
    const finish = r => { if (done) return; done = true; try { sock.destroy(); } catch { /* closed */ } resolve(r); };
    const say = c => sock.write(c + '\r\n');
    const handle = (code, text) => {
      if (step === 0) { if (code !== 220) return finish('unknown'); say('EHLO ' + helo); step = 1; }
      else if (step === 1) { if (code !== 250) return finish('unknown'); say(`MAIL FROM:<${from}>`); step = 2; }
      else if (step === 2) { if (code !== 250) return finish('unknown'); say(`RCPT TO:<${email}>`); step = 3; }
      else if (step === 3) {
        try { say('QUIT'); } catch { /* closed */ }
        if (code === 250 || code === 251) return finish('exists');
        if ([550, 551, 553, 554].includes(code) && REJECT.test(text) && !POLICY.test(text)) return finish('missing');
        return finish('unknown');
      }
    };
    sock.on('data', d => {
      buf += d.toString('latin1'); let m;
      while ((m = buf.match(/^(\d{3})([ -])([^\r\n]*)\r?\n/))) { buf = buf.slice(m[0].length); acc += ' ' + m[3]; if (m[2] === ' ') { const t = acc; acc = ''; handle(+m[1], t); } }
    });
    sock.on('error', () => finish('unknown')); sock.on('timeout', () => finish('unknown')); sock.on('close', () => finish('unknown'));
  });
}

/** -> 'exists' | 'missing' | 'unknown' */
async function probe(email, opts = {}) {
  const { resolveMx = d => dns.resolveMx(d), lookup = h => dns.lookup(h, { all: true }), port = 25, timeout = 4000, helo = 'samai.local', from = 'verify@samai.local', allowPrivate = false } = opts;
  let mx; try { mx = (await resolveMx(email.split('@')[1])).filter(m => m.exchange && m.exchange !== '.').sort((a, b) => a.priority - b.priority).slice(0, 2); } catch { return 'unknown'; }
  for (const m of mx) {
    let addrs; try { addrs = await lookup(m.exchange); } catch { continue; }
    const a = addrs.find(x => allowPrivate || !privateIp(x.address)); if (!a) continue; // never talk to internal addresses
    const r = await dialog(a.address, port, email, { timeout, helo, from });
    if (r !== 'unknown') return r;
  }
  return 'unknown';
}

const cache = new Map(); // email -> {state, t}
async function mailboxStatus(email, opts) {
  const hit = cache.get(email); if (hit && Date.now() - hit.t < 3600e3) return hit.state;
  let state = await probe(email, opts);
  if (state === 'exists') { // catch-all servers say yes to everything, which proves nothing
    const [, dom] = email.split('@'); const fake = await probe('zz' + crypto.randomBytes(6).toString('hex') + '@' + dom, opts);
    if (fake === 'exists') state = 'unknown';
  }
  if (cache.size > 2000) cache.clear();
  cache.set(email, { state, t: Date.now() }); return state;
}

// ---- emailed verification codes (kept in memory, 10 minutes, 5 tries) ----
const codes = new Map();
const h = (code, email) => crypto.createHash('sha256').update(code + '|' + email).digest();
function issueCode(email) {
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  codes.set(email, { hash: h(code, email), exp: Date.now() + 600e3, tries: 0 }); return code;
}
function checkCode(email, code) {
  const r = codes.get(email); if (!r || Date.now() > r.exp) return false;
  if (++r.tries > 5) { codes.delete(email); return false; }
  const ok = crypto.timingSafeEqual(h(String(code || '').trim(), email), r.hash);
  if (ok) codes.delete(email); return ok;
}
const dropCode = email => codes.delete(email);

function serverSmtp(env = process.env) {
  // BREVO_API_KEY sends over HTTPS (works where SMTP ports are blocked, e.g. Render's free plan) and wins over SMTP_* when both are set
  if (env.BREVO_API_KEY) { const from = env.BREVO_FROM || env.SMTP_FROM || env.SMTP_USER || ''; return { api: 'brevo', key: String(env.BREVO_API_KEY).trim(), from, apiUrl: env.BREVO_API_URL || '', host: 'api.brevo.com', port: 443, user: from }; }
  if (!env.SMTP_HOST) return null;
  return { host: env.SMTP_HOST, port: +env.SMTP_PORT || 587, user: env.SMTP_USER || '', pass: /gmail|google/i.test(env.SMTP_HOST) ? String(env.SMTP_PASS || '').replace(/\s+/g, '') : (env.SMTP_PASS || ''), from: env.SMTP_FROM || env.SMTP_USER || '', secure: ['tls', 'starttls', 'none'].includes(env.SMTP_SECURE) ? env.SMTP_SECURE : 'starttls' };
}

module.exports = { probe, mailboxStatus, issueCode, checkCode, dropCode, serverSmtp };
