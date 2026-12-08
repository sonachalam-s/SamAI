// IMAP reader tested against a mock server (no internet needed).
const assert = require('assert'), net = require('net');
const imap = require('../lib/imap');
const MSGS = [
  { uid: 11, flags: '\\Seen', h: 'From: "Asha Rao" <asha@example.com>\r\nTo: me@example.com\r\nSubject: =?UTF-8?B?UTMgcmVwb3J0IOKAkyBwbGVhc2U=?=\r\nDate: Mon, 02 Nov 2026 09:00:00 +0530\r\nMessage-ID: <a1@example.com>\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n', t: 'Hi,=0D=0A=0D=0APlease send the numbers by tomorrow =E2=80=93 thanks.=0D=0A' },
  { uid: 12, flags: '', h: 'From: News <news@example.org>\r\nSubject: Weekly digest\r\nDate: Tue, 03 Nov 2026 10:00:00 +0000\r\nMessage-ID: <b2@example.org>\r\nContent-Type: multipart/alternative; boundary="XX"\r\n\r\n', t: '--XX\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + Buffer.from('Plain body here').toString('base64') + '\r\n--XX\r\nContent-Type: text/html\r\n\r\n<p>HTML body</p>\r\n--XX--\r\n' },
  { uid: 13, flags: '', h: 'From: Bo <bo@example.net>\r\nSubject: html only\r\nDate: Wed, 04 Nov 2026 08:00:00 +0000\r\nMessage-ID: <c3@example.net>\r\nContent-Type: text/html; charset=utf-8\r\n\r\n', t: '<html><body><p>Hello <b>there</b></p><p>Second&nbsp;line</p></body></html>' },
];
const seen = [];
const srv = net.createServer(s => {
  s.write('* OK mock IMAP ready\r\n'); let buf = '';
  s.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\r\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2); const [tag, cmd, ...rest] = line.split(' '); seen.push(line);
    if (cmd === 'LOGIN') s.write(rest[1] === '"goodpass"' ? `${tag} OK LOGIN completed\r\n` : `${tag} NO [AUTHENTICATIONFAILED] Invalid credentials\r\n`);
    else if (cmd === 'EXAMINE') s.write(`* 3 EXISTS\r\n${tag} OK [READ-ONLY] done\r\n`);
    else if (cmd === 'UID' && rest[0] === 'SEARCH') s.write(`* SEARCH 11 12 13\r\n${tag} OK done\r\n`);
    else if (cmd === 'UID' && rest[0] === 'FETCH') { let o = ''; MSGS.forEach((m, k) => { o += `* ${k + 1} FETCH (UID ${m.uid} FLAGS (${m.flags}) BODY[HEADER.FIELDS (FROM TO SUBJECT DATE MESSAGE-ID CONTENT-TYPE CONTENT-TRANSFER-ENCODING)] {${Buffer.byteLength(m.h)}}\r\n${m.h} BODY[TEXT]<0> {${Buffer.byteLength(m.t)}}\r\n${m.t})\r\n`; }); s.write(o + `${tag} OK FETCH done\r\n`); }
    else if (cmd === 'X') s.end(); } });
}).listen(0, '127.0.0.1', async () => {
  const cfg = { host: '127.0.0.1', port: srv.address().port, secure: 'none', user: 'me@example.com', pass: 'goodpass' };
  try {
    const r = await imap.fetchRecent(cfg, { limit: 10 });
    assert.strictEqual(r.total, 3); assert.strictEqual(r.messages.length, 3);
    const [a, b, c] = r.messages;
    assert.strictEqual(a.subject, 'UTF8-check'.length ? 'Q3 report – please' : ''); assert.strictEqual(a.seen, true); assert.match(a.from, /Asha Rao/);
    assert.match(a.body, /send the numbers by tomorrow – thanks/); console.log('  ok   RFC2047 subject, quoted-printable body, seen flag');
    assert.strictEqual(b.body, 'Plain body here'); console.log('  ok   multipart/alternative + base64 picks plain text');
    assert.match(c.body, /Hello there\nSecond line/); console.log('  ok   HTML-only mail converted to text');
    assert.ok(seen.some(l => /EXAMINE INBOX/.test(l)) && !seen.some(l => /SELECT|STORE|EXPUNGE|DELETE/.test(l))); assert.ok(seen.some(l => /BODY\.PEEK\[TEXT\]/.test(l))); console.log('  ok   read-only: EXAMINE + BODY.PEEK, never SELECT/STORE/EXPUNGE');
    await assert.rejects(imap.fetchRecent({ ...cfg, pass: 'wrong' }), /login failed.*Invalid credentials/i); console.log('  ok   wrong password gives a clear error');
    await assert.rejects(imap.fetchRecent({ ...cfg, port: 1 }), /ECONNREFUSED|timed out/); console.log('  ok   unreachable server gives an error');
    console.log('imap test passed'); srv.close();
  } catch (e) { console.error(e); srv.close(); process.exit(1); }
});
