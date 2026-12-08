'use strict';
// Minimal SMTP client (implicit TLS on 465, STARTTLS on 587, or plain for local testing).
// Lets SamAI send mail through the user's OWN mail server; no third-party API.
const net = require('net');
const tls = require('tls');

function send(cfg, { to, subject, body }) {
  return new Promise((resolve, reject) => {
    const secure = cfg.secure || (cfg.port === 465 ? 'tls' : 'starttls');
    let sock, buf = '', step = 0, done = false, upgraded = false;
    const fail = e => { if (!done) { done = true; try { sock.destroy(); } catch { /* */ } reject(e instanceof Error ? e : new Error(e)); } };
    const finish = () => { if (!done) { done = true; try { sock.end(); } catch { /* */ } resolve(true); } };
    const clean = s => String(s).replace(/[\r\n]+/g, ' ');
    const from = cfg.from || cfg.user;
    const msgId = `<${Date.now()}.${Math.random().toString(36).slice(2)}@samai>`;
    const data = [`From: ${clean(from)}`, `To: ${clean(to)}`, `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`, `Date: ${new Date().toUTCString()}`, `Message-ID: ${msgId}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', Buffer.from(body).toString('base64').replace(/.{1,76}/g, '$&\r\n')].join('\r\n');
    const seq = [];
    const plan = () => {
      seq.length = 0;
      seq.push({ cmd: `EHLO samai.local`, ok: 250 });
      if (secure === 'starttls' && !upgraded) seq.push({ cmd: 'STARTTLS', ok: 220, upgrade: true });
      else {
        if (cfg.user && cfg.pass) seq.push({ cmd: 'AUTH LOGIN', ok: 334 }, { cmd: Buffer.from(cfg.user).toString('base64'), ok: 334 }, { cmd: Buffer.from(cfg.pass).toString('base64'), ok: 235 });
        seq.push({ cmd: `MAIL FROM:<${clean(from).replace(/.*<|>.*/g, '')}>`, ok: 250 }, { cmd: `RCPT TO:<${clean(to)}>`, ok: [250, 251] }, { cmd: 'DATA', ok: 354 }, { cmd: data + '\r\n.', ok: 250 }, { cmd: 'QUIT', ok: 221, last: true });
      }
    };
    let pos = -1; // -1 = waiting for greeting
    const advance = () => { pos++; const s = seq[pos]; if (!s) return; sock.write(s.cmd + '\r\n'); };
    const onData = chunk => {
      buf += chunk.toString();
      let nl;
      while ((nl = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, nl); buf = buf.slice(nl + 2);
        const m = line.match(/^(\d{3})([ -])/); if (!m) continue; if (m[2] === '-') continue;
        const code = +m[1];
        if (pos === -1) { if (code !== 220) return fail('server greeting: ' + line); plan(); advance(); continue; }
        const s = seq[pos]; const oks = [].concat(s.ok);
        if (!oks.includes(code)) return fail(`SMTP ${code}: ${line.slice(4)}`);
        if (s.last) return finish();
        if (s.upgrade) {
          sock.removeAllListeners('data');
          const t = tls.connect({ socket: sock, servername: cfg.host, rejectUnauthorized: cfg.rejectUnauthorized !== false }, () => { sock = t; upgraded = true; sock.on('data', onData); sock.on('error', fail); plan(); pos = -1; seq.length = 0; plan(); pos = -1; advance(); });
          t.on('error', fail); return;
        }
        advance();
      }
    };
    const opts = { host: cfg.host, port: cfg.port, servername: cfg.host, rejectUnauthorized: cfg.rejectUnauthorized !== false };
    sock = secure === 'tls' ? tls.connect(opts) : net.connect(opts);
    sock.setTimeout(15000, () => fail('SMTP timeout'));
    sock.on('data', onData); sock.on('error', fail);
    sock.on('close', () => { if (!done) fail('connection closed early'); });
  });
}
module.exports = { send };
