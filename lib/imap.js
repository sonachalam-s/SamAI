'use strict';
// Minimal read-only IMAP client (implicit TLS on 993, or plain for local testing).
// Reads the newest messages from INBOX using EXAMINE + BODY.PEEK, so nothing is ever marked read,
// moved or deleted on the user's mail server. No third-party API or dependency.
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');

const q = s => '"' + String(s).replace(/[\r\n]+/g, '').replace(/(["\\])/g, '\\$1') + '"';

function connect(cfg, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const secure = cfg.secure === 'none' ? false : true, port = +cfg.port || (secure ? 993 : 143);
    const sock = secure ? tls.connect({ host: cfg.host, port, servername: cfg.host }) : net.connect({ host: cfg.host, port });
    const t = setTimeout(() => { sock.destroy(); reject(new Error('connection timed out')); }, timeoutMs);
    sock.once(secure ? 'secureConnect' : 'connect', () => { clearTimeout(t); resolve(sock); });
    sock.once('error', e => { clearTimeout(t); reject(e); });
  });
}

class Session {
  constructor(sock) { this.sock = sock; this.buf = ''; this.waiters = []; this.n = 0; this.prefix = 'S' + crypto.randomBytes(3).toString('hex').toUpperCase();
    sock.setTimeout(30000, () => sock.destroy(new Error('server stopped responding')));
    sock.on('data', d => { this.buf += d.toString('latin1'); this.pump(); });
    sock.on('error', e => this.dead(e)); sock.on('close', () => this.dead(new Error('connection closed')));
  }
  dead(e) { this.err = e; this.pump(); }
  pump() { const w = this.waiters[0]; if (!w) return; if (w.greeting) { const i = this.buf.indexOf('\r\n'); if (i >= 0) { const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 2); this.waiters.shift(); return /^\* (OK|PREAUTH)/i.test(line) ? w.res(line) : w.rej(new Error('unexpected greeting: ' + line.slice(0, 80))); } }
    else { const m = this.buf.match(new RegExp('(?:^|\\r\\n)' + w.tag + ' (OK|NO|BAD)([^\\r\\n]*)\\r\\n')); if (m) { const end = m.index + m[0].length, body = this.buf.slice(0, m.index); this.buf = this.buf.slice(end); this.waiters.shift(); return m[1] === 'OK' ? w.res(body) : w.rej(new Error(`${w.what} failed: ${m[2].trim() || m[1]}`)); } }
    if (this.err) { const x = this.waiters.shift(); x.rej(this.err); } }
  greeting() { return new Promise((res, rej) => { this.waiters.push({ greeting: true, res, rej }); this.pump(); }); }
  cmd(text, what) { const tag = this.prefix + (++this.n); return new Promise((res, rej) => { this.waiters.push({ tag, res, rej, what: what || text.split(' ')[0] }); this.sock.write(`${tag} ${text}\r\n`); this.pump(); }); }
  close() { try { this.sock.end('X LOGOUT\r\n'); } catch { /* */ } setTimeout(() => { try { this.sock.destroy(); } catch { /* */ } }, 500); }
}

// ---- MIME helpers ----
const dec = (buf, cs) => { try { return new TextDecoder((cs || 'utf-8').toLowerCase().replace(/^utf8$/, 'utf-8')).decode(buf); } catch { return buf.toString('utf8'); } };
function qp(s) { const b = []; s = s.replace(/=\r?\n/g, ''); for (let i = 0; i < s.length; i++) { if (s[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) { b.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; } else b.push(s.charCodeAt(i) & 255); } return Buffer.from(b); }
function decodeWords(s) { return String(s || '').replace(/(=\?[^?]+\?[bBqQ]\?[^?]*\?=)\s+(?==\?)/g, '$1').replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_, cs, enc, txt) => enc.toLowerCase() === 'b' ? dec(Buffer.from(txt, 'base64'), cs) : dec(qp(txt.replace(/_/g, ' ')), cs)); }
function parseHeaders(raw) { const h = {}; raw.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach(l => { const i = l.indexOf(':'); if (i > 0) { const k = l.slice(0, i).trim().toLowerCase(); if (!(k in h)) h[k] = l.slice(i + 1).trim(); } }); return h; }
const param = (v, name) => { const m = String(v || '').match(new RegExp(name + '\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))', 'i')); return m ? (m[1] || m[2]) : ''; };
function htmlToText(h) { return h.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); }
function bodyText(headers, raw) { // raw: latin1 string of the (possibly partial) body
  const ct = headers['content-type'] || 'text/plain', cte = (headers['content-transfer-encoding'] || '').toLowerCase(), cs = param(ct, 'charset') || 'utf-8';
  if (/^multipart\//i.test(ct)) {
    const bd = param(ct, 'boundary'); if (!bd) return '';
    const parts = raw.split('--' + bd).slice(1).filter(p => !/^--/.test(p)), got = { plain: '', html: '' };
    for (const part of parts) { const k = part.search(/\r?\n\r?\n/); if (k < 0) continue; const ph = parseHeaders(part.slice(0, k).replace(/^\r?\n/, '')), pb = part.slice(k).replace(/^\r?\n\r?\n/, ''), pct = (ph['content-type'] || 'text/plain').toLowerCase();
      if (/attachment/i.test(ph['content-disposition'] || '')) continue;
      if (pct.startsWith('multipart/')) { const t = bodyText(ph, pb); if (t && !got.plain) got.plain = t; } else if (pct.startsWith('text/plain') && !got.plain) got.plain = bodyText(ph, pb); else if (pct.startsWith('text/html') && !got.html) got.html = bodyText(ph, pb); }
    return got.plain || got.html;
  }
  let buf = cte === 'base64' ? Buffer.from(raw.replace(/[^A-Za-z0-9+/=]/g, ''), 'base64') : cte === 'quoted-printable' ? qp(raw) : Buffer.from(raw, 'latin1');
  const text = dec(buf, cs); return /text\/html/i.test(ct) ? htmlToText(text) : text.replace(/\r\n/g, '\n').trim();
}

// Pull literals out of an untagged FETCH response: returns [{seq, uid, flags, header, text}]
function parseFetch(resp) {
  const out = []; let i = 0;
  while (true) {
    const s = resp.indexOf('* ', i); if (s < 0) break; const eol = resp.indexOf('\r\n', s); if (eol < 0) break;
    const m = resp.slice(s, eol).match(/^\* (\d+) FETCH/); if (!m) { i = eol + 2; continue; }
    const item = { seq: +m[1], header: '', text: '' }; let pos = s;
    for (;;) {
      const e2 = resp.indexOf('\r\n', pos), line = resp.slice(pos, e2 < 0 ? resp.length : e2);
      const uid = line.match(/UID (\d+)/); if (uid && !item.uid) item.uid = +uid[1];
      const fl = line.match(/FLAGS \(([^)]*)\)/); if (fl) item.flags = fl[1];
      const lit = line.match(/(BODY\[[^\]]*\](?:<\d+>)?)\s*\{(\d+)\}$/);
      if (lit && e2 >= 0) { const n = +lit[2], st = e2 + 2; const chunk = resp.slice(st, st + n); if (/HEADER/i.test(lit[1])) item.header = chunk; else item.text = chunk; pos = st + n; continue; }
      if (e2 < 0) { pos = resp.length; break; }
      pos = e2 + 2; if (pos >= resp.length || /^\* \d+ FETCH/.test(resp.slice(pos, pos + 20))) break;
    }
    out.push(item); i = pos > s ? pos : eol + 2;
  }
  return out;
}

async function fetchRecent(cfg, { limit = 25 } = {}) {
  if (!cfg || !cfg.host || !cfg.user || !cfg.pass) throw new Error('inbox settings are incomplete');
  const sock = await connect(cfg), s = new Session(sock);
  try {
    await s.greeting();
    await s.cmd(`LOGIN ${q(cfg.user)} ${q(cfg.pass)}`, 'login');
    await s.cmd('EXAMINE INBOX', 'open inbox');
    const sr = await s.cmd('UID SEARCH ALL', 'search'); const m = sr.match(/\* SEARCH([^\r\n]*)/); const uids = m ? m[1].trim().split(/\s+/).filter(Boolean).map(Number) : [];
    const pick = uids.slice(-Math.max(1, Math.min(limit, 100)));
    let msgs = [];
    if (pick.length) {
      const fr = await s.cmd(`UID FETCH ${pick.join(',')} (UID FLAGS BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE MESSAGE-ID CONTENT-TYPE CONTENT-TRANSFER-ENCODING)] BODY.PEEK[TEXT]<0.60000>)`, 'fetch');
      msgs = parseFetch(fr).map(it => { const h = parseHeaders(it.header), date = Date.parse(h.date || '') || Date.now(), body = bodyText(h, it.text).slice(0, 8000);
        return { uid: it.uid, mid: (h['message-id'] || '').trim() || `imap:${cfg.user}:${it.uid}`, from: decodeWords(h.from || ''), to: decodeWords(h.to || ''), subject: decodeWords(h.subject || '(no subject)'), date, body, seen: /\\Seen/i.test(it.flags || '') }; });
    }
    return { total: uids.length, messages: msgs.sort((a, b) => a.date - b.date) };
  } finally { s.close(); }
}

const PROVIDERS = { 'gmail.com': 'imap.gmail.com', 'googlemail.com': 'imap.gmail.com', 'outlook.com': 'outlook.office365.com', 'hotmail.com': 'outlook.office365.com', 'live.com': 'outlook.office365.com', 'msn.com': 'outlook.office365.com', 'office365.com': 'outlook.office365.com', 'yahoo.com': 'imap.mail.yahoo.com', 'yahoo.in': 'imap.mail.yahoo.com', 'yahoo.co.in': 'imap.mail.yahoo.com', 'ymail.com': 'imap.mail.yahoo.com', 'icloud.com': 'imap.mail.me.com', 'me.com': 'imap.mail.me.com', 'zoho.com': 'imap.zoho.com', 'aol.com': 'imap.aol.com', 'gmx.com': 'imap.gmx.com', 'proton.me': null, 'protonmail.com': null };
function guessHost(email) { const d = String(email).split('@')[1]; if (!d) return null; const k = d.toLowerCase(); return k in PROVIDERS ? PROVIDERS[k] : 'imap.' + k; }
async function test(cfg) { const r = await fetchRecent(cfg, { limit: 1 }); return { total: r.total }; }
module.exports = { fetchRecent, test, guessHost, decodeWords, bodyText, parseHeaders, parseFetch };
