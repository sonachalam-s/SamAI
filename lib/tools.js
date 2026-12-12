'use strict';
// Side-effecting tools: sandboxed workspace files and guarded web access.
const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const net = require('net');

// ---------- sandboxed per-user workspace ----------
function wsDir(root, uid) { const d = path.join(root, 'workspaces', uid); fs.mkdirSync(d, { recursive: true }); return d; }
function wsPath(root, uid, name) {
  const base = wsDir(root, uid);
  const clean = String(name).replace(/^[\/\\]+/, '');
  if (!clean || /[\0]/.test(clean)) throw new Error('invalid file name');
  const p = path.resolve(base, clean);
  if (p !== base && !p.startsWith(base + path.sep)) throw new Error('path escapes the workspace');
  return p;
}
const files = {
  list(root, uid) {
    const base = wsDir(root, uid), out = [];
    (function walk(dir, rel) {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const r = path.join(rel, e.name);
        if (e.isDirectory()) walk(path.join(dir, e.name), r);
        else out.push({ name: r, size: fs.statSync(path.join(dir, e.name)).size });
      }
    })(base, '');
    return out;
  },
  read(root, uid, name) { const p = wsPath(root, uid, name); if (!fs.existsSync(p)) throw new Error('file not found'); return fs.readFileSync(p, 'utf8').slice(0, 200000); },
  write(root, uid, name, text, append = false) {
    const p = wsPath(root, uid, name);
    if (text.length > 500000) throw new Error('content too large');
    fs.mkdirSync(path.dirname(p), { recursive: true });
    append ? fs.appendFileSync(p, text) : fs.writeFileSync(p, text);
    return p;
  },
  exists(root, uid, name) { return fs.existsSync(wsPath(root, uid, name)); },
  remove(root, uid, name) { const p = wsPath(root, uid, name); if (!fs.existsSync(p)) throw new Error('file not found'); fs.unlinkSync(p); },
};

// ---------- guarded web fetch ----------
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const x = ip.toLowerCase();
  return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80') || x.startsWith('::ffff:');
}
async function safeFetch(url, { maxBytes = 1500000, timeout = 8000, accept = 'text/html,text/plain,application/json', ua = '' } = {}) {
  let u = new URL(url);
  for (let hop = 0; hop < 4; hop++) {
    if (!/^https?:$/.test(u.protocol)) throw new Error('only http(s) URLs are allowed');
    if (u.username || u.password) throw new Error('credentials in URL are not allowed');
    const host = u.hostname.replace(/^\[|\]$/g, '');
    const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
    if (!addrs.length || addrs.some(a => privateIp(a.address))) throw new Error('blocked: address is private or internal');
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    let res;
    try { res = await fetch(u, { redirect: 'manual', signal: ctl.signal, headers: { 'user-agent': ua || 'SamAI/1.0', accept, ...(ua ? { 'accept-language': 'en-US,en;q=0.9' } : {}) } }); }
    finally { clearTimeout(t); }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { u = new URL(res.headers.get('location'), u); continue; }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const reader = res.body.getReader(); const chunks = []; let n = 0;
    while (true) { const { done, value } = await reader.read(); if (done) break; n += value.length; chunks.push(value); if (n > maxBytes) { await reader.cancel(); break; } }
    return { url: u.href, type: res.headers.get('content-type') || '', text: Buffer.concat(chunks).toString('utf8') };
  }
  throw new Error('too many redirects');
}
function htmlToText(html) {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const body = html.replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  return { title: title.replace(/\s+/g, ' ').trim(), text: body };
}
async function wikipedia(q) {
  const s = await safeFetch('https://en.wikipedia.org/w/api.php?action=opensearch&limit=1&format=json&search=' + encodeURIComponent(q), { accept: 'application/json' });
  const j = JSON.parse(s.text); const title = j[1] && j[1][0]; if (!title) return null;
  const r = await safeFetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title), { accept: 'application/json' });
  const o = JSON.parse(r.text); if (!o.extract) return null;
  return { title: o.title, text: o.extract, url: o.content_urls && o.content_urls.desktop && o.content_urls.desktop.page };
}

const SITES = { gmail: 'https://mail.google.com', youtube: 'https://www.youtube.com', google: 'https://www.google.com', maps: 'https://maps.google.com', calendar: 'https://calendar.google.com', drive: 'https://drive.google.com', github: 'https://github.com', linkedin: 'https://www.linkedin.com', whatsapp: 'https://web.whatsapp.com', twitter: 'https://x.com', x: 'https://x.com', facebook: 'https://www.facebook.com', instagram: 'https://www.instagram.com', wikipedia: 'https://www.wikipedia.org', amazon: 'https://www.amazon.in', flipkart: 'https://www.flipkart.com', netflix: 'https://www.netflix.com', outlook: 'https://outlook.live.com', slack: 'https://app.slack.com', notion: 'https://www.notion.so', zoom: 'https://zoom.us/join', meet: 'https://meet.google.com', stackoverflow: 'https://stackoverflow.com', chatgpt: 'https://chatgpt.com' };
function resolveSite(name) {
  const n = name.trim().toLowerCase().replace(/\s+/g, '');
  if (SITES[n]) return SITES[n];
  if (/^https?:\/\//.test(n)) return name.trim();
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/.test(n)) return 'https://' + n;
  return null;
}

module.exports = { files, safeFetch, htmlToText, wikipedia, resolveSite, wsDir, privateIp };
