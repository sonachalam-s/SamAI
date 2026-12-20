'use strict';
/* SamAI web client. DOM is built with h() (never innerHTML with user data) so content cannot inject markup. */
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v; else if (v === true) e.setAttribute(k, ''); else e.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
const ICONS = {
  clip: 'M21 11.5l-8.6 8.6a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8.3-8.3', folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z', sun: 'M12 4V2m0 20v-2M4 12H2m20 0h-2M5.6 5.6 4.2 4.2m15.6 15.6-1.4-1.4M18.4 5.6l1.4-1.4M4.2 19.8l1.4-1.4M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
  check: 'M4 12l5 5L20 6', cal: 'M7 3v4m10-4v4M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6', people: 'M16 20v-1a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v1M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM20 20v-1a3.5 3.5 0 0 0-2.5-3.3M16.5 4.2a3.5 3.5 0 0 1 0 6.6',
  note: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5', book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11', bolt: 'M13 2 4 14h7l-1 8 9-12h-7z', grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', out: 'M9 4H5v16h4M16 8l4 4-4 4M20 12H9',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4', send: 'M4 12 20 4l-5 16-3-7z', brain: 'M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V4a3 3 0 0 0-3 0zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', plus: 'M12 5v14M5 12h14', play: 'M7 4v16l13-8z',
};
const icon = (n, cls = 'ico') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICONS[n]); s.append(p); return s; };

const TZ = () => new Date().getTimezoneOffset();
async function api(path, method = 'GET', body) {
  const o = { method, headers: { 'X-SamAI': '1' }, credentials: 'same-origin' };
  if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
  const r = await fetch(path, o); let j = {}; try { j = await r.json(); } catch { /* none */ }
  if (!r.ok) { const e = new Error(j.error || r.statusText); e.status = r.status; throw e; }
  return j;
}
const S = { user: null, data: null, view: 'assistant', voiceOut: false, hands: false, busy: false, mailFolder: 'inbox', mailSel: null, peopleTab: 'messages' };
try { Object.assign(S, JSON.parse(localStorage.getItem('samai_prefs') || '{}')); } catch { /* ignore */ }
const savePrefs = () => { try { localStorage.setItem('samai_prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('samai_prefs') || '{}'), voiceOut: S.voiceOut, hands: false })); } catch { /* ignore */ } };

function toast(title, body) { const t = h('div', { class: 'toast' }, h('b', {}, title), body ? h('span', {}, body) : null); $('#toasts').append(t); setTimeout(() => t.remove(), 6000); }
const fmtDT = ms => ms ? new Date(ms).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
const fmtD = ms => new Date(ms).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
const toLocalInput = ms => { const d = new Date(ms - TZ() * 60000); return d.toISOString().slice(0, 16); };
const fromLocalInput = v => (v ? new Date(v).getTime() : null);
const sortBy = (a, k, dir = 1) => a.slice().sort((x, y) => dir * ((x[k] ?? 9e15) - (y[k] ?? 9e15)));
async function refresh(rerender = true) { S.data = await api('/api/data'); if (rerender) render(); updateBadges(); }
async function guard(fn) { try { return await fn(); } catch (e) { if (e.status === 401) return boot(); toast('Something went wrong', e.message); } }

/* ---------- rich text for assistant replies (safe DOM) ---------- */
function inline(text) {
  const out = []; const re = /\*\*(.+?)\*\*/g; let last = 0, m;
  while ((m = re.exec(text))) { if (m.index > last) out.push(text.slice(last, m.index)); out.push(h('strong', {}, m[1])); last = re.lastIndex; }
  if (last < text.length) out.push(text.slice(last)); return out;
}
function rich(text) {
  const box = h('div'); let ul = null, code = null, lang = '';
  const flush = () => {
    const src = code.join('\n'), pre = h('pre', { class: 'code' }, h('code', {}, src));
    const bar = h('div', { class: 'codebar' }, h('span', {}, lang || 'code'), h('button', { type: 'button', class: 'copy', onclick: e => { const b = e.currentTarget; const done = () => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1500); }; try { navigator.clipboard.writeText(src).then(done, done); } catch { done(); } } }, 'Copy'));
    box.append(h('div', { class: 'codeblock' }, bar, pre)); code = null;
  };
  for (const line of String(text).split('\n')) {
    const fence = /^\s*```\s*([\w+#-]*)\s*$/.exec(line);
    if (code) { if (fence) flush(); else code.push(line); continue; }
    if (fence) { ul = null; code = []; lang = fence[1]; continue; }
    if (/^\s*[•\-] /.test(line)) { if (!ul) { ul = h('ul'); box.append(ul); } ul.append(h('li', {}, inline(line.replace(/^\s*[•\-] /, '')))); }
    else { ul = null; box.append(line.trim() ? h('p', {}, inline(line)) : h('div', { style: 'height:6px' })); }
  }
  if (code) flush();
  return box;
}

/* ---------- boot / auth ---------- */
async function boot() {
  try { const r = await api('/api/me'); S.user = r.user; S.permsInfo = r.permsInfo; await refresh(false); render(); startPolling(); }
  catch {
    S.user = null; const qs = new URLSearchParams(location.search); let pre = null;
    if (qs.get('oauth') === '1') { try { const r = await api('/api/oauth/pending'); if (r.email) pre = r; } catch { /* ignore */ } }
    const oerr = qs.get('oauth_error'); if (qs.has('oauth') || oerr) history.replaceState(null, '', location.pathname);
    renderAuth(pre ? 'register' : 'login', pre); if (oerr) { const e = $('.err'); if (e) e.textContent = oerr === 'cancelled' ? 'Sign-in was cancelled.' : oerr; }
  }
}
function renderAuth(mode = 'login', pre = null) {
  document.body.classList.remove('inapp');
  const app = $('#app'); app.replaceChildren();
  const reg = mode !== 'login';
  const err = h('div', { class: 'err', role: 'alert' });
  const name = h('input', { id: 'f-name', autocomplete: 'name', placeholder: 'Choose a username' });
  const email = h('input', { id: 'f-email', type: reg ? 'email' : 'text', autocomplete: reg ? 'email' : 'username', placeholder: reg ? 'you@example.com' : 'Email or username', required: true, autocapitalize: 'none', spellcheck: false });
  const pw = h('input', { id: 'f-pw', type: 'password', autocomplete: reg ? 'new-password' : 'current-password', placeholder: reg ? 'At least 8 characters' : 'Your password', required: true });
  const emailNote = h('div', { class: 'note', 'aria-live': 'polite' });
  const mpass = h('input', { id: 'f-mpass', type: 'password', autocomplete: 'off', placeholder: 'Your email password' }), mnote = h('div', { class: 'note', 'aria-live': 'polite' });
  const mconnect = h('input', { type: 'checkbox', id: 'f-mconn' }), cont = h('button', { type: 'button', class: 'btn primary wide' }, 'Verify and continue');
  let verified = false, skipped = false, viaProvider = false;
  const providers = h('div', { class: 'sso hide' }), orLine = h('div', { class: 'or hide' }, h('span', {}, reg ? 'or use your email and password' : 'or'));
  let openMode = false;
  const openLink = h('button', { type: 'button', class: 'link small hide', style: 'margin:-4px 0 12px;display:block' }, 'Skip the email check and continue (private/local server)');
  const ssoMsg = h('p', { class: 'note wait hide', style: 'margin:6px 0 0' });
  api('/api/oauth/providers').then(r => { openMode = !!r.open; openLink.classList.toggle('hide', !openMode); }).catch(() => {});
  const mailBox = h('div', { class: 'field mbox' }, h('label', { for: 'f-mpass' }, 'Password'), mpass, mnote,
    h('p', { class: 'muted small', style: 'margin:6px 0 0' }, 'Enter your valid email and password.'));
  const connectRow = h('label', { class: 'chk mbox' }, mconnect, 'Also let Sam read my inbox (read-only, password stored encrypted)');
  const skipLink = h('button', { type: 'button', class: 'link small', style: 'margin:-4px 0 12px;display:block' }, 'Forgot your email password? Get a code by email instead');
  const chipText = h('span', {}), chip = h('div', { class: 'vchip' }, h('span', { class: 'ok' }, '✓'), chipText, h('button', { type: 'button', class: 'link small', onclick: () => showStep(1) }, 'Change'));
  const code = h('input', { id: 'f-code', inputmode: 'numeric', maxlength: 6, autocomplete: 'one-time-code', placeholder: '6-digit code' });
  const sendCode = h('button', { type: 'button', class: 'btn' }, 'Send code');
  const codeRow = h('div', { class: 'field hide', id: 'code-row' }, h('label', { for: 'f-code' }, 'Email code'), h('div', { class: 'coderow' }, code, sendCode));
  let verifyOn = false;
  const pwNote = h('div', { class: 'note', 'aria-live': 'polite' });
  const submit = h('button', { class: 'btn primary wide' }, reg ? 'Create account' : 'Sign in');
  const samEl = SamUI.sam(230);
  let avatarIdx = Math.floor(Math.random() * SamUI.COUNT);
  const eye = h('button', { type: 'button', class: 'eye', title: 'Show or hide password', 'aria-label': 'Show or hide password', onclick: () => { pw.type = pw.type === 'password' ? 'text' : 'password'; eye.textContent = pw.type === 'password' ? 'Show' : 'Hide'; if (document.activeElement === pw || samEl.dataset.state === 'hide') samEl.setState(pw.type === 'password' ? 'hide' : 'idle'); } }, 'Show');
  let emailState = 'idle', seq = 0, timer = 0;
  const setNote = (el, kind, text) => { el.className = 'note ' + kind; el.textContent = text; };
  const nameNote = h('div', { class: 'note', 'aria-live': 'polite' }); let nameOk = false, ntimer = 0, nseq = 0;
  name.addEventListener('input', () => {
    clearTimeout(ntimer); const v = name.value.trim(); nameOk = false;
    if (!v) return setNote(nameNote, '', '');
    if (v.length < 3 || v.includes('@')) return setNote(nameNote, 'bad', 'Use 3 or more characters, without “@”');
    const mine = ++nseq; setNote(nameNote, 'wait', 'Checking…');
    ntimer = setTimeout(async () => { try { const r = await api('/api/username-check?name=' + encodeURIComponent(v)); if (mine !== nseq) return; nameOk = r.status === 'ok'; setNote(nameNote, nameOk ? 'good' : 'bad', (nameOk ? '✓ ' : '') + r.message); } catch { if (mine === nseq) setNote(nameNote, '', ''); } }, 300);
  });
  let step1, step2;
  const showStep = n => { if (!reg) return; if (n === 1) { verified = false; skipped = false; viaProvider = false; email.readOnly = false; setNote(mnote, '', ''); } step1.classList.toggle('hide', n !== 1); step2.classList.toggle('hide', n !== 2); chip.classList.toggle('hide', skipped || !verified); connectRow.classList.toggle('hide', !verified || viaProvider); codeRow.classList.toggle('hide', !(n === 2 && skipped && verifyOn && emailState === 'ok')); chipText.textContent = viaProvider ? ` ${email.value.trim()} confirmed by your provider` : ` ${email.value.trim()} confirmed with its mail server`; const sub = $('#auth-sub'); if (sub) sub.textContent = n === 1 ? 'Step 1 of 2: confirm your email' : 'Step 2 of 2: choose your username and password'; if (n === 2) { samEl.setState('happy', 900); name.focus(); } else mpass.focus(); };
  const syncSubmit = () => { submit.disabled = reg && (['taken', 'invalid', 'nodomain', 'nomailbox', 'checking'].includes(emailState) || (emailState === 'unverifiable' && !mpass.value)); };
  const checkEmail = () => {
    clearTimeout(timer); const v = email.value.trim();
    if (!reg || !v) { emailState = 'idle'; setNote(emailNote, '', ''); codeRow.classList.add('hide'); syncSubmit(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { emailState = 'idle'; setNote(emailNote, '', ''); syncSubmit(); return; }
    emailState = 'checking'; setNote(emailNote, 'wait', 'Checking…'); syncSubmit();
    const mine = ++seq;
    timer = setTimeout(async () => {
      try {
        const r = await Promise.race([api('/api/email-check?email=' + encodeURIComponent(v)), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 8000))]);
        if (mine !== seq) return;
        emailState = r.status; verifyOn = !!r.verify; codeRow.classList.toggle('hide', !(skipped && verifyOn && r.status === 'ok')); if (r.status === 'unverified' || r.status === 'unverifiable') setNote(emailNote, '', ''); else setNote(emailNote, r.status === 'ok' ? 'good' : 'bad', (r.status === 'ok' ? '✓ ' : '') + r.message); if (document.activeElement !== pw) samEl.setState(r.status === 'ok' ? 'happy' : 'no', 1100);
      } catch { if (mine !== seq) return; emailState = 'idle'; setNote(emailNote, '', ''); syncSubmit(); }
      syncSubmit();
    }, 350);
  };
  const checkPw = () => {
    if (!reg || !pw.value) return setNote(pwNote, '', '');
    const n = pw.value.length; setNote(pwNote, n >= 8 ? 'good' : 'bad', n >= 8 ? '✓ Good' : `${8 - n} more character${8 - n === 1 ? '' : 's'} needed`);
  };
  mpass.addEventListener('input', () => { setNote(mnote, '', ''); });
  email.addEventListener('input', () => { if (verified || skipped) showStep(1); });
  email.addEventListener('input', checkEmail); email.addEventListener('blur', checkEmail); pw.addEventListener('input', checkPw);
  pw.addEventListener('focus', () => { if (pw.type === 'password') samEl.setState('hide'); }); pw.addEventListener('blur', () => samEl.setState('idle'));
  sendCode.onclick = async () => {
    sendCode.disabled = true; err.textContent = '';
    try { await api('/api/register/code', 'POST', { email: email.value }); setNote(emailNote, 'good', '✓ Code sent. Check your inbox (and spam).'); code.focus(); }
    catch (x) { setNote(emailNote, 'bad', x.message); }
    setTimeout(() => { sendCode.disabled = false; sendCode.textContent = 'Resend'; }, 30000);
  };
  cont.onclick = async () => {
    err.textContent = ''; const v = email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return setNote(emailNote, 'bad', 'Enter a valid email address.');
    if (emailState === 'taken') return;
    if (!mpass.value) return setNote(mnote, 'bad', 'Enter the password (or app password) of this email.');
    cont.disabled = true; setNote(mnote, 'wait', 'Signing in to your mailbox…');
    try { const r = await api('/api/register/mailbox', 'POST', { email: v, mailPass: mpass.value }); verified = true; skipped = false; setNote(mnote, 'good', `✓ Confirmed with ${r.host}`); showStep(2); }
    catch (x) { const app = /@(?:gmail|googlemail|yahoo|icloud|me|outlook|hotmail|live)\./i.test(v) ? ' Gmail, Yahoo, iCloud and Outlook need an app password (made in your account’s security settings), not your normal password.' : ''; setNote(mnote, 'bad', x.message + (x.message === 'Invalid email or password' ? app : '')); samEl.setState('no', 900); }
    cont.disabled = false;
  };
  openLink.onclick = () => { if (['taken', 'invalid', 'nodomain'].includes(emailState) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) return setNote(emailNote, 'bad', emailNote.textContent || 'Enter a valid email first.'); skipped = true; verified = false; mpass.value = ''; showStep(2); };
  skipLink.onclick = () => { if (['taken', 'invalid', 'nodomain', 'nomailbox'].includes(emailState) || !email.value.trim()) return setNote(emailNote, 'bad', emailNote.textContent || 'Enter a valid email first.'); if (!verifyOn) return setNote(mnote, 'wait', 'Email codes are not switched on for this server yet. The server owner adds the SMTP_ lines in .env (see .env.example). Until then, use your email and its app password.'); skipped = true; verified = false; mpass.value = ''; showStep(2); codeRow.classList.remove('hide'); sendCode.onclick(); };
  const go = async e => {
    e.preventDefault(); err.textContent = '';
    if (reg && (name.value.trim().length < 3 || name.value.includes('@'))) { err.textContent = 'Choose a username of 3 or more characters, without “@”'; return name.focus(); }
    if (reg && pw.value.length < 8) { err.textContent = 'Password must be at least 8 characters'; return pw.focus(); }
    if (reg && skipped && verifyOn && !/^\d{6}$/.test(code.value.trim())) { err.textContent = 'Enter the 6-digit code we emailed you'; return code.focus(); }
    submit.disabled = true;
    try {
      const body = reg ? { name: name.value, email: email.value, password: pw.value, tz: TZ(), avatar: avatarIdx, code: code.value.trim(), mailPass: verified && !viaProvider ? mpass.value : '', connectInbox: verified && !viaProvider && mconnect.checked, oauth: viaProvider } : { email: email.value, password: pw.value };
      await api(reg ? '/api/register' : '/api/login', 'POST', body); samEl.setState('happy'); await new Promise(r => setTimeout(r, SamUI.reduce ? 0 : 650)); await boot();
    } catch (x) {
      err.textContent = x.message; samEl.setState('no', 1100);
      if (/already exists/.test(x.message)) { emailState = 'taken'; setNote(emailNote, 'bad', x.message); }
      syncSubmit(); if (emailState !== 'taken') submit.disabled = false;
    }
  };
  const switchTo = h('button', { type: 'button', class: 'link', onclick: () => renderAuth(reg ? 'login' : 'register') }, reg ? 'Sign in' : 'Create one');
  app.append(h('div', { class: 'auth' },
    SamUI.scene(samEl, h('div', { class: 'sc-copy' }, h('h1', {}, 'Your day, handled.'),
      h('p', {}, 'Tell SamAI what you need. It plans the steps, does the work, checks it and tells you what happened.'), h('small', {}, 'Runs on your own machine. No external AI service.'))),
    h('section', { class: 'form' }, h('form', { class: 'box', onsubmit: go, novalidate: true },
      h('h2', {}, reg ? 'Create your account' : 'Welcome back'),
      h('p', { class: 'muted sub', id: 'auth-sub' }, reg ? 'Step 1 of 2: confirm your email' : 'Sign in to continue.'),
      reg ? h('div', {}, providers, orLine, h('div', { class: 'field' }, h('label', { for: 'f-email' }, 'Email'), email, emailNote), mailBox, skipLink, openLink, cont) : h('div', {}, providers, orLine, h('div', { class: 'field' }, h('label', { for: 'f-email' }, 'Email or username'), email)),
      reg ? h('div', { class: 'hide' }, chip, h('div', { class: 'field' }, h('label', { for: 'f-name' }, 'Username'), name, nameNote), codeRow, h('div', { class: 'field' }, h('label', { for: 'f-pw' }, 'Create a SamAI password'), h('div', { class: 'pwrow' }, pw, eye), pwNote),
        h('div', { class: 'avrow' }, h('label', { class: 'small muted' }, 'Pick your avatar'), SamUI.picker(avatarIdx, i => { avatarIdx = i; samEl.setState('happy', 1000); }, 38)), connectRow, err, submit) : null,
      reg ? null : h('div', { class: 'field' }, h('label', { for: 'f-pw' }, 'Password'), h('div', { class: 'pwrow' }, pw, eye), pwNote),
      reg ? null : err, reg ? null : submit,
      reg ? null : h('p', { class: 'switch-line' }, h('button', { type: 'button', class: 'link small', onclick: () => renderForgot(email.value.includes('@') ? email.value.trim() : '') }, 'Forgot password?')),
      h('p', { class: 'switch-line muted' }, reg ? 'Already have an account? ' : 'New to SamAI? ', switchTo)))));
  if (reg) { step1 = email.closest('.box').children[2]; step2 = email.closest('.box').children[3]; showStep(1); if (pre) { email.value = pre.email; email.readOnly = true; verified = true; viaProvider = true; if (pre.name) { name.value = pre.name.replace(/@/g, ''); } showStep(2); name.dispatchEvent(new Event('input')); } }
  email.focus();
}

function renderForgot(prefill) {
  const app = document.getElementById('app'); app.replaceChildren();
  const email = h('input', { id: 'fp-email', type: 'email', autocomplete: 'email', placeholder: 'you@example.com', value: prefill || '' });
  const code = h('input', { id: 'fp-code', inputmode: 'numeric', maxlength: 6, autocomplete: 'one-time-code', placeholder: '6-digit code' });
  const pw = h('input', { id: 'fp-pw', type: 'password', autocomplete: 'new-password', placeholder: 'At least 8 characters' });
  const msg = h('div', { class: 'note', 'aria-live': 'polite' }), samEl = SamUI.sam(230);
  const say = (k, t) => { msg.className = 'note ' + k; msg.textContent = t; };
  const step2 = h('div', { class: 'hide' }, h('div', { class: 'field' }, h('label', { for: 'fp-code' }, 'Code from your email'), code), h('div', { class: 'field' }, h('label', { for: 'fp-pw' }, 'New password'), pw));
  const btn = h('button', { class: 'btn primary wide' }, 'Send code'); let stage = 1;
  const form = h('form', { class: 'box', novalidate: true, onsubmit: async e => {
    e.preventDefault(); btn.disabled = true; say('', '');
    try {
      if (stage === 1) {
        const r = await api('/api/password/forgot', 'POST', { email: email.value });
        stage = 2; step2.classList.remove('hide'); email.readOnly = true; btn.textContent = 'Set new password'; code.focus();
        say('good', 'If this email has a SamAI account, a 6-digit code is on its way (valid for 10 minutes).' + (r.serverMail ? '' : ' Codes can only be sent if email sending is set up on this server or saved in your account settings; otherwise ask the server owner to run tools/reset-password.js.'));
      } else {
        await api('/api/password/reset', 'POST', { email: email.value, code: code.value.trim(), password: pw.value });
        samEl.setState('happy'); say('good', '✓ Password changed. Sign in with your new password.'); setTimeout(() => renderAuth('login'), 1400); return;
      }
    } catch (x) { say('bad', x.message); samEl.setState('no', 900); }
    btn.disabled = false;
  } }, h('h2', {}, 'Reset your password'), h('p', { class: 'muted sub' }, 'We will email you a 6-digit code.'),
    h('div', { class: 'field' }, h('label', { for: 'fp-email' }, 'Email'), email), step2, msg, btn,
    h('p', { class: 'switch-line muted' }, h('button', { type: 'button', class: 'link', onclick: () => renderAuth('login') }, 'Back to sign in')));
  app.append(h('div', { class: 'auth' }, SamUI.scene(samEl, h('div', { class: 'sc-copy' }, h('h1', {}, 'Locked out?'), h('p', {}, 'No problem. Confirm your email and choose a new password.'))), h('section', { class: 'form' }, form)));
  email.focus();
}

/* ---------- shell ---------- */
const NAV = [['assistant', 'Assistant', 'chat'], ['today', 'Today', 'sun'], ['tasks', 'Tasks', 'check'], ['calendar', 'Calendar', 'cal'], ['mail', 'Mail', 'mail'], ['people', 'People', 'people'], ['notes', 'Notes & memory', 'note'], ['knowledge', 'Knowledge', 'book'], ['automation', 'Automation', 'bolt'], ['settings', 'Settings', 'gear']];
let chatEl = null;
function render() {
  if (!S.user) return renderAuth();
  document.body.classList.add('inapp'); SamUI.fx();
  const app = $('#app');
  let shell = $('.shell', app);
  if (!shell) {
    app.replaceChildren();
    shell = h('div', { class: 'shell' },
      h('nav', { class: 'side', 'aria-label': 'Main' }, h('div', { class: 'logo' }, h('img', { src: 'icon.svg', width: 30, height: 30, alt: '' }), 'SamAI'),
        h('div', { class: 'nav', id: 'nav' }), h('div', { class: 'me' }, h('span', { id: 'me-av' }), h('span', { id: 'me' }), h('button', { class: 'btn sm ghost', onclick: logout, title: 'Sign out' }, 'Sign out'))),
      h('main', { class: 'main', id: 'main' }),
      h('nav', { class: 'tabbar', id: 'tabbar', 'aria-label': 'Tabs' }));
    app.append(shell, h('div', { class: 'sheet hide', id: 'sheet', role: 'dialog', 'aria-label': 'More' }));
  }
  const nav = $('#nav'); nav.replaceChildren(...NAV.map(([id, label, ic]) => h('button', { 'aria-current': S.view === id ? 'page' : null, onclick: () => { S.view = id; render(); } }, icon(ic), h('span', {}, label), h('span', { class: 'badge hide', id: 'b-' + id }))));
  // phone layout: four main tabs, the rest live under "More"
  const go = id => { S.view = id; $('#sheet').classList.add('hide'); render(); };
  const MAIN = NAV.slice(0, 4), REST = NAV.slice(4), inRest = REST.some(x => x[0] === S.view);
  $('#tabbar').replaceChildren(...MAIN.map(([id, label, ic]) => h('button', { 'aria-current': S.view === id ? 'page' : null, onclick: () => go(id) }, icon(ic), h('span', {}, label))),
    h('button', { class: 'more', 'aria-current': inRest ? 'page' : null, 'aria-haspopup': 'dialog', onclick: () => $('#sheet').classList.toggle('hide') }, icon('grid'), h('span', {}, inRest ? (REST.find(x => x[0] === S.view) || [])[1].split(' ')[0] : 'More')));
  $('#sheet').replaceChildren(...REST.map(([id, label, ic]) => h('button', { 'aria-current': S.view === id ? 'page' : null, onclick: () => go(id) }, icon(ic), h('span', {}, label))),
    h('button', { class: 'out', onclick: () => { $('#sheet').classList.add('hide'); logout(); } }, icon('out'), h('span', {}, 'Sign out')));
  $('#me').textContent = S.user.name; $('#me-av').replaceChildren(SamUI.user(SamUI.idxOf(S.user), 32));
  const main = $('#main'); main.className = 'main' + (S.view === 'assistant' ? ' chatmain' : '');
  main.replaceChildren(VIEWS[S.view]());
  updateBadges();
}
function updateBadges() {
  if (!S.data) return;
  const un = S.data.emails.filter(e => e.folder === 'inbox' && !e.read).length, op = S.data.tasks.filter(t => !t.done).length;
  for (const [id, n] of [['mail', un], ['tasks', op]]) { const b = $('#b-' + id); if (b) { b.textContent = n; b.classList.toggle('hide', !n || id === 'tasks'); } }
}
async function logout() { try { await api('/api/logout', 'POST'); } catch { /* ignore */ } stopVoice(); chatEl = null; S.user = null; S.data = null; clearInterval(S.poll); renderAuth(); }

/* ---------- assistant ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, recOn = false, speaking = false;
const CHIPS = ['Summarize today', "What's on my calendar this week?", 'Show my tasks', 'Remind me to stretch in 30 minutes', 'Help'];
function msgNode(m) {
  const wrap = h('div', { class: 'msg ' + (m.role === 'user' ? 'user' : 'sam') });
  wrap.append(m.role === 'user' ? SamUI.user(SamUI.idxOf(S.user), 34) : SamUI.samMini(36));
  wrap.append(h('div', { class: 'bubble' }, m.role === 'user' ? m.text : rich(m.text)));
  if (m.role !== 'user') {
    if (m.card && m.card.sections && m.card.sections.length) wrap.append(h('div', { class: 'brief' }, m.card.sections.map(s => h('div', { class: 'card' }, h('h4', {}, s.title), h('ul', {}, s.items.map(i => h('li', {}, inline(i))))))));
    if (m.steps && m.steps.length && m.steps.some(s => s.status === 'failed' || s.status === 'unverified')) {
      const bad = m.steps.some(s => s.status === 'failed'), unv = m.steps.some(s => s.status === 'unverified');
      wrap.append(h('details', { class: 'trace' }, h('summary', {}, (bad ? '⚠ ' : '✓ ') + `${m.steps.length} step${m.steps.length > 1 ? 's' : ''}` + (bad ? ' (some failed)' : unv ? ' (unverified)' : ' done and verified')),
        h('ol', {}, m.steps.map(s => h('li', { class: 'st-' + s.status }, `${s.name}${s.verified === true ? ' · verified' : ''}${s.status === 'recovered' ? ' · recovered via fallback' : ''}${s.error ? ' · ' + s.error : ''}`)))));
    }
    if (m.actions && m.actions.length) wrap.append(h('div', { class: 'actions' }, m.actions.filter(a => /^(https?:|mailto:|tel:|sms:)/i.test(a.url)).map(a => h('a', { class: 'btn sm', href: a.url, target: a.type === 'open' ? '_blank' : null, rel: 'noopener noreferrer' }, a.label))));
    if (/say "allow web access"/.test(m.text)) { const q0 = S.lastQ; wrap.append(h('div', { class: 'actions' }, h('button', { class: 'btn sm primary', onclick: async () => { await ask('allow web access'); if (q0) await ask(q0); } }, 'Allow web access and answer this'))); }
    if (/Say \*\*"send it"\*\*|Say "yes" to confirm|Say \*\*"yes"\*\* to confirm|Send this now\?/.test(m.text)) wrap.append(h('div', { class: 'actions' }, h('button', { class: 'btn sm primary', onclick: () => ask('yes') }, 'Yes, send'), h('button', { class: 'btn sm', onclick: () => ask('no') }, 'Not now')));
  }
  return wrap;
}

/* ---------- uploads: files, images, folders ---------- */
const UP_MAX = 5 * 1024 * 1024;
const fmtSize = n => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
const toB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('Could not read ' + f.name)); r.readAsDataURL(f); });
/** items: [{file, path}] — uploaded one by one so a big folder never needs one huge request. */
async function uploadItems(items) {
  items = items.filter(x => x.file && !/(^|\/)(\.git|node_modules|\.DS_Store|Thumbs\.db)(\/|$)/.test(x.path || x.file.name));
  if (!items.length) return toast('Nothing to upload', 'The selection was empty.');
  if (items.length > 300) { toast('Too many files', 'Choose up to 300 files at a time.'); items = items.slice(0, 300); }
  const prog = h('div', { class: 'toast' }, h('b', {}, 'Uploading…'), h('span', {}, '0 / ' + items.length)); $('#toasts').append(prog);
  let ok = 0, text = 0, imgs = 0; const errs = [];
  for (const [i, it] of items.entries()) {
    prog.lastChild.textContent = `${i + 1} / ${items.length}  ${it.file.name}`;
    if (it.file.size > UP_MAX) { errs.push(`${it.file.name}: over 5 MB`); continue; }
    try { const r = await api('/api/uploads', 'POST', { name: it.file.name, path: it.path || it.file.name, data: await toB64(it.file) }); ok++; if (r.file.kind === 'doc') text++; if (r.file.kind === 'image') imgs++; }
    catch (e) { errs.push(`${it.file.name}: ${e.message}`); if (/space|keep up to/.test(e.message)) break; }
  }
  prog.remove();
  await refresh(false);
  const msg = `Uploaded ${ok} file${ok === 1 ? '' : 's'}` + (imgs ? `, ${imgs} image${imgs === 1 ? '' : 's'}` : '') + (text ? `. I read ${text} of them, so you can ask me about them.` : '.') + (errs.length ? `\n${errs.length} skipped: ${errs.slice(0, 3).join('; ')}` : '');
  toast(ok ? 'Upload finished' : 'Upload failed', msg);
  const feed = document.getElementById('feed'); if (feed && ok) { feed.querySelector('.hero')?.remove(); feed.append(msgNode({ role: 'sam', text: '📎 ' + msg })); feed.scrollTop = feed.scrollHeight; }
}
const fromInput = el => [...el.files].map(f => ({ file: f, path: f.webkitRelativePath || f.name }));
function readEntries(dir) { return new Promise(ok => { const all = [], rd = dir.createReader(); (function more() { rd.readEntries(es => { if (!es.length) return ok(all); all.push(...es); more(); }, () => ok(all)); })(); }); }
async function walkEntry(en, base = '') {
  if (en.isFile) return new Promise(ok => en.file(f => ok([{ file: f, path: base + en.name }]), () => ok([])));
  if (!en.isDirectory) return [];
  const out = []; for (const c of await readEntries(en)) out.push(...await walkEntry(c, base + en.name + '/')); return out;
}
async function itemsFromDrop(dt) {
  const ents = [...(dt.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (ents.length) { const out = []; for (const e of ents) out.push(...await walkEntry(e)); return out; }
  return [...(dt.files || [])].map(f => ({ file: f, path: f.name }));
}
function attachControls() {
  const mk = (attrs) => h('input', { type: 'file', class: 'hide', ...attrs });
  const fIn = mk({ multiple: true, 'aria-label': 'Choose files' }), iIn = mk({ multiple: true, accept: 'image/*', 'aria-label': 'Choose images' }), dIn = mk({ webkitdirectory: '', directory: '', multiple: true, 'aria-label': 'Choose a folder' });
  for (const el of [fIn, iIn, dIn]) el.addEventListener('change', async () => { const items = fromInput(el); el.value = ''; menu.classList.add('hide'); await uploadItems(items); });
  const menu = h('div', { class: 'attach-menu hide', role: 'menu' },
    h('button', { type: 'button', role: 'menuitem', onclick: () => fIn.click() }, 'Files'),
    h('button', { type: 'button', role: 'menuitem', onclick: () => iIn.click() }, 'Images'),
    h('button', { type: 'button', role: 'menuitem', onclick: () => dIn.click() }, 'Folder'));
  const btn = h('button', { type: 'button', class: 'round', title: 'Attach files, images or a folder', 'aria-label': 'Attach', 'aria-haspopup': 'menu', onclick: e => { e.stopPropagation(); menu.classList.toggle('hide'); } }, icon('clip'));
  document.addEventListener('click', () => menu.classList.add('hide'));
  return h('div', { class: 'attach' }, btn, menu, fIn, iIn, dIn);
}
function viewAssistant() {
  if (chatEl) return chatEl;
  const hdrSam = SamUI.sam(58), status = h('div', { class: 'status', id: 'sam-status' }, 'Ready');
  const feed = h('div', { class: 'feed', id: 'feed', role: 'log', 'aria-label': 'Conversation' });
  const input = h('textarea', { id: 'cmd', rows: 1, placeholder: window.matchMedia('(max-width:600px)').matches ? 'Message Sam…' : 'Ask or tell me anything…  (Enter to send)', 'aria-label': 'Message SamAI' });
  const mic = SR ? h('button', { class: 'round', id: 'mic', title: 'Speak a command', 'aria-label': 'Speak a command', onclick: () => (recOn ? stopVoice() : startVoice(false)), 'aria-pressed': 'false' }, icon('mic')) : null;
  const send = h('button', { class: 'round primary', title: 'Send', 'aria-label': 'Send', onclick: () => ask() }, icon('send'));
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); } });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(140, input.scrollHeight) + 'px'; });
  const hist = (S.data.chat || []);
  if (!hist.length) feed.append(h('div', { class: 'hero' }, SamUI.sam(150), h('h3', {}, `Hi ${S.user.name.split(' ')[0]}, I'm Sam`), h('p', {}, 'Give me a goal and I\u2019ll plan it, do it, check it and report back.')));
  if (hist.length) hist.forEach(m => feed.append(msgNode(m)));
  chatEl = h('section', { style: 'display:flex;flex-direction:column;height:100%;min-height:0' },
    h('div', { class: 'chat-head' }, hdrSam, h('div', { class: 'who' }, h('h2', {}, 'Sam'), status),
      h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: async () => { await guard(() => api('/api/chat/clear', 'POST')); feed.replaceChildren(msgNode({ role: 'sam', text: 'Conversation cleared. What next?' })); } }, 'Clear'))),
    feed,
    h('div', { class: 'composer' }, h('div', { class: 'chips' }, CHIPS.map(c => h('button', { class: 'chip', onclick: () => ask(c) }, c))),
      h('div', { class: 'inputrow' }, attachControls(), mic, input, send),
      h('div', { class: 'opts' },
        h('label', {}, h('input', { type: 'checkbox', checked: S.voiceOut, onchange: e => { S.voiceOut = e.target.checked; savePrefs(); if (!S.voiceOut) speechSynthesis.cancel(); } }), 'Speak replies'),
        SR ? h('label', {}, h('input', { type: 'checkbox', id: 'hands', onchange: e => (e.target.checked ? startVoice(true) : stopVoice()) }), 'Hands-free (say "Hey Sam, …")') : h('span', {}, 'Voice input is not supported in this browser (try Chrome, Edge or Safari).'))));
  ['dragenter', 'dragover'].forEach(ev => chatEl.addEventListener(ev, e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); chatEl.classList.add('dropping'); } }));
  chatEl.addEventListener('dragleave', e => { if (e.target === chatEl) chatEl.classList.remove('dropping'); });
  chatEl.addEventListener('drop', async e => { e.preventDefault(); chatEl.classList.remove('dropping'); uploadItems(await itemsFromDrop(e.dataTransfer)); });
  setTimeout(() => { feed.scrollTop = feed.scrollHeight; }, 0);
  return chatEl;
}
// Sam's action follows what you ask: web/news/knowledge = looking things up, tasks/mail/calendar = working, greetings = wave
function moodFor(text) {
  const t = String(text || '').toLowerCase();
  if (/^(?:hi+|hello+|hey+|hola|namaste|good (?:morning|afternoon|evening))\b/.test(t)) return 'wave';
  if (/\b(?:thanks|thank you|great|awesome)\b/.test(t) && t.length < 40) return 'happy';
  if (/\b(?:news|latest|current|today'?s? (?:price|rate)|price|weather|score|who|when|what is|what are|explain|define|search|find out|how (?:does|do|many|much))\b/.test(t)) return 'search';
  if (/\b(?:remind|alarm|add|create|schedule|draft|send|email|mail|message|call|task|note|delete|cancel|move|reschedule|mark|summari[sz]e|brief|run|open)\b/.test(t)) return 'work';
  return 'thinking';
}
function moodForReply(out) {
  const r = String((out && out.reply) || '');
  if (/^(?:sorry|i (?:don't|can't|couldn't|cannot)|that needs|i'm not sure|couldn't|no )/i.test(r) || (out && out.unknown)) return 'no';
  return 'happy';
}
const STATUS = { search: 'Looking it up…', work: 'On it…', wave: 'Hello!', idle: 'Ready', thinking: 'Thinking…', speaking: 'Speaking…', listening: 'Listening…', happy: 'Done', no: 'Ready', hide: 'Ready' };
function samSet(st, ms) {
  SamUI.samState(st, ms);
  const e = $('#sam-status'); if (!e) return;
  e.textContent = STATUS[st] || 'Ready'; e.classList.toggle('on', ['thinking', 'speaking', 'listening', 'search', 'work'].includes(st));
  if (ms) setTimeout(() => { if (e.isConnected && /Done|Ready/.test(e.textContent)) { e.textContent = 'Ready'; e.classList.remove('on'); } }, ms);
}
async function ask(text) {
  let input = $('#cmd'); text = (text ?? (input ? input.value : '')).trim(); if (!text || S.busy) return;
  S.view = 'assistant'; if (!$('#feed') || !input) { render(); input = $('#cmd'); }
  if (input) { input.value = ''; input.style.height = 'auto'; }
  if (!/^(?:allow web access|yes|no)$/i.test(text)) S.lastQ = text;
  const feed = $('#feed'); const hero = $('.hero', feed); if (hero) hero.remove(); feed.append(msgNode({ role: 'user', text }));
  const typing = h('div', { class: 'msg sam' }, SamUI.samMini(36), h('div', { class: 'bubble' }, h('span', { class: 'typing' }, h('i'), h('i'), h('i')))); feed.append(typing); feed.scrollTop = feed.scrollHeight;
  S.busy = true; samSet(moodFor(text));
  try {
    const out = await api('/api/chat', 'POST', { text, tz: TZ() });
    typing.replaceWith(msgNode({ role: 'sam', text: out.reply, steps: out.steps, actions: out.actions, card: out.card }));
    (out.actions || []).filter(a => a.auto && /^https?:/i.test(a.url)).forEach(a => window.open(a.url, '_blank', 'noopener'));
    if (S.voiceOut) say(out.speech || out.reply); else samSet(moodForReply(out), 1600);
    S.data = await api('/api/data'); updateBadges();
  } catch (e) { samSet('no', 1300); typing.replaceWith(msgNode({ role: 'sam', text: e.status === 401 ? 'Your session expired. Please sign in again.' : 'Sorry, that failed: ' + e.message })); if (e.status === 401) boot(); }
  S.busy = false; feed.scrollTop = feed.scrollHeight; input.focus();
}
// ---- voice: a smooth, clear female voice ----
const FEMALE = /\b(aria|jenny|zira|sonia|libby|neerja|swara|heera|samantha|karen|moira|tessa|serena|susan|hazel|catherine|emma|natasha|clara|ava|allison|fiona|veena|kalpana|female|woman|nova|joanna|salli|kendra|ivy|amy|lekha)\b/i;
const MALE = /\b(david|mark|daniel|alex|fred|ryan|guy|george|rishi|ravi|hemant|prabhat|thomas|james|oliver|male|man|liam|eric|brian|matthew)\b/i;
let voicesCache = [];
function loadVoices() { try { voicesCache = speechSynthesis.getVoices() || []; } catch { voicesCache = []; } return voicesCache; }
function rankVoice(v, lang) {
  let sc = 0; const n = v.name || '', l = (v.lang || '').toLowerCase(), want = lang.toLowerCase();
  if (MALE.test(n)) return -100;
  if (l === want) sc += 40; else if (l.split('-')[0] === want.split('-')[0]) sc += 25; else if (/^en/.test(l)) sc += 5; else return -50;
  if (/natural|neural|online/i.test(n)) sc += 60; else if (/google/i.test(n)) sc += 30; else if (/premium|enhanced/i.test(n)) sc += 25;
  if (FEMALE.test(n)) sc += 35; if (/female/i.test(n)) sc += 15;
  if (v.localService === false || /google|online/i.test(n)) sc += 3;
  return sc;
}
function femaleVoices() { const lang = navigator.language || 'en-US'; return loadVoices().map(v => [v, rankVoice(v, lang)]).filter(([, sc]) => sc > 0).sort((a, b) => b[1] - a[1]).map(x => x[0]); }
function chosenVoice() {
  let saved = ''; try { saved = (JSON.parse(localStorage.getItem('samai_prefs') || '{}').voice) || ''; } catch { /* ignore */ }
  const list = femaleVoices(); return list.find(v => v.name === saved) || list[0] || null;
}
function speechText(text) {
  return String(text).replace(/\bAnswer from (?:knowledge|SamAI|web)\b/g, '').replace(/https?:\/\/\S+/g, '').replace(/\*\*|`|_{2,}/g, '').replace(/[•★⚠✓●▸↗↙✖→←↔]/g, '').replace(/\(\s*\)/g, '')
    .replace(/(\d)\s*:\s*(\d\d)\s*(AM|PM)/gi, '$1 $2 $3').replace(/\n+/g, '. ').replace(/\.\s*\./g, '.').replace(/\s{2,}/g, ' ').trim();
}
function chunks(t) { const out = []; let cur = ''; for (const sRaw of t.match(/[^.!?;:]+[.!?;:]*\s*/g) || [t]) { if ((cur + sRaw).length > 170 && cur) { out.push(cur.trim()); cur = ''; } cur += sRaw; } if (cur.trim()) out.push(cur.trim()); return out.slice(0, 8); }
function say(text, opts = {}) {
  if (!('speechSynthesis' in window)) return;
  const clean = speechText(text).slice(0, 900); if (!clean) return;
  let rate = 0.97; try { rate = +(JSON.parse(localStorage.getItem('samai_prefs') || '{}').rate) || 0.97; } catch { /* ignore */ }
  const voice = chosenVoice(), parts = chunks(clean); speechSynthesis.cancel();
  parts.forEach((part, k) => {
    const u = new SpeechSynthesisUtterance(part); if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = navigator.language || 'en-US';
    u.rate = rate; u.pitch = 1.08; u.volume = 1;
    if (k === 0) u.onstart = () => { speaking = true; samSet('speaking'); };
    if (k === parts.length - 1) u.onend = u.onerror = () => { speaking = false; samSet(recOn ? 'listening' : 'idle'); if (opts.done) opts.done(); };
    speechSynthesis.speak(u);
  });
}
if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
// ---- voice input (speech recognition) ----
// Each session is tied to its own recognizer object, so a stale "end" event from a stopped session can never switch off a new one.
const WAKE = /^(?:(?:hey|ok|okay|hi|hello)[,\s]+)?(?:sam\s?ai|sam|sammy|samay)\b[,.!?\s]*(.+)/i;
let micBusyStart = false;
function micUI(on) { const m = $('#mic'); if (m) { m.classList.toggle('live', on); m.setAttribute('aria-pressed', on ? 'true' : 'false'); m.title = on ? 'Stop listening' : 'Speak a command'; } if (!on) { const hb = $('#hands'); if (hb) hb.checked = false; } }
function micProblem(code) {
  const T = {
    'not-allowed': ['Microphone blocked', 'Allow microphone access for this site (click the lock icon in the address bar), then try again.'],
    'service-not-allowed': ['Microphone blocked', 'Your browser or system is blocking speech recognition. Check the site permission and your system microphone privacy settings.'],
    'audio-capture': ['No microphone found', 'Connect a microphone or pick the right input device in your system sound settings.'],
    'network': ['Speech service unreachable', 'Your browser’s speech recognition needs an internet connection. You can still type.'],
    'language-not-supported': ['Language not supported', 'Your browser cannot recognise this language. Try Chrome or Edge.'],
    'no-speech': ['Didn’t hear anything', 'Tap the mic and speak a little closer or louder.']
  };
  return T[code] || null;
}
async function micPreflight() {
  if (!window.isSecureContext) return { ok: false, title: 'Microphone needs a secure page', body: 'Browsers only allow the microphone on https:// or http://localhost. Open SamAI through your https address (or localhost) to use voice.' };
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { ok: true };
  try {
    const st = await Promise.race([navigator.mediaDevices.getUserMedia({ audio: true }), new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { name: 'Timeout' })), 15000))]);
    st.getTracks().forEach(t => t.stop()); return { ok: true };
  } catch (e) {
    if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) return { ok: false, title: 'Microphone blocked', body: micProblem('not-allowed')[1] };
    if (e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError')) return { ok: false, title: 'No microphone found', body: micProblem('audio-capture')[1] };
    if (e && e.name === 'NotReadableError') return { ok: false, title: 'Microphone is busy', body: 'Another app is using the microphone. Close it and try again.' };
    return { ok: true }; // unknown reason: let the recognizer try and report its own error
  }
}
async function startVoice(hands) {
  if (!SR) return toast('Voice not available', 'Your browser has no speech recognition. Try Chrome, Edge or Safari.');
  if (micBusyStart) return; micBusyStart = true;
  try {
    stopVoice(); if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch { /* ignore */ } speaking = false; }
    samSet('listening'); micUI(true); if (hands) { const hb = $('#hands'); if (hb) hb.checked = true; }
    const pre = await micPreflight();
    if (!pre.ok) { toast(pre.title, pre.body); micUI(false); samSet('idle'); return; }
    const r = new SR(); rec = r; recOn = true; S.hands = !!hands;
    r.lang = navigator.language || 'en-US'; r.interimResults = true; r.continuous = !!hands; r.maxAlternatives = 1;
    let heard = '', sent = false, failed = false;
    const mine = () => rec === r;
    const input = () => $('#cmd');
    const deliver = txt => {
      txt = (txt || '').trim(); if (!txt) return;
      if (hands) { const m = txt.match(WAKE); if (!m) { const i = input(); if (i) i.value = ''; return; } txt = m[1].trim(); }
      sent = true; heard = '';
      if (S.busy) { const i = input(); if (i) { i.value = txt; i.focus(); } toast('One moment', 'I’m still answering. Your words are in the box, press Enter to send.'); return; }
      ask(txt);
    };
    r.onstart = () => { if (mine()) samSet('listening'); };
    r.onresult = ev => {
      if (!mine() || speaking) return;
      let interim = '', fin = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) { const t = ev.results[i][0].transcript; if (ev.results[i].isFinal) fin += t; else interim += t; }
      const i = input(); if (i) { i.value = (fin || interim).trim(); i.style.height = 'auto'; i.style.height = Math.min(140, i.scrollHeight) + 'px'; }
      if (fin.trim()) { sent = false; deliver(fin); } else heard = interim;
    };
    r.onerror = e => {
      if (!mine()) return; const code = e && e.error;
      if (code === 'aborted') return;
      if (code === 'no-speech') { if (!hands) { toast('Didn’t hear anything', micProblem('no-speech')[1]); } return; }
      const p = micProblem(code);
      failed = true; toast(p ? p[0] : 'Voice input stopped', p ? p[1] : 'The speech engine reported: ' + (code || 'unknown error') + '. You can still type.');
      recOn = false; S.hands = false;
    };
    r.onend = () => {
      if (!mine()) return;
      // some browsers end the session without marking the last phrase final: send what was heard
      if (!hands && heard.trim() && !sent && !failed) deliver(heard);
      heard = '';
      if (recOn && S.hands && !failed) { setTimeout(() => { if (mine() && recOn) { try { r.start(); } catch { /* ignore */ } } }, 250); return; }
      recOn = false; micUI(false); if (!speaking && !S.busy) samSet('idle');
    };
    try { r.start(); } catch (e) { toast('Could not start the microphone', String(e && e.message || e)); recOn = false; micUI(false); samSet('idle'); }
  } finally { micBusyStart = false; }
}
function stopVoice() {
  const was = recOn; const r = rec; recOn = false; S.hands = false; rec = null;
  try { r && r.abort(); } catch { /* ignore */ }
  micUI(false); if (was && !speaking && !S.busy) samSet('idle');
}

/* ---------- reminders polling ---------- */
function startPolling() {
  clearInterval(S.poll);
  const tick = async () => {
    try {
      const r = await api('/api/due?tz=' + TZ());
      for (const d of r.due) { toast(d.title, d.body); if (S.voiceOut) say(`${d.title}. ${d.body}`); if ('Notification' in window && Notification.permission === 'granted') new Notification('SamAI · ' + d.title, { body: d.body, icon: 'icon.svg' }); }
      if (r.due.length) { await refresh(false); if (S.view !== 'assistant') render(); }
    } catch (e) { if (e.status === 401) { clearInterval(S.poll); } }
  };
  tick(); S.poll = setInterval(() => { if (!document.hidden) tick(); }, 5000);
}

/* ---------- reusable bits ---------- */
const page = (title, sub, actions, ...body) => h('div', { class: 'page' }, h('header', {}, h('div', {}, h('h2', {}, title), sub ? h('div', { class: 'muted' }, sub) : null), actions || null), ...body);
const empty = (t, kind = 'spark') => h('div', { class: 'empty' }, SamUI.illus(kind), h('p', {}, t));
const countUp = (node, n) => { if (SamUI.reduce || n < 2) { node.textContent = n; return; } const t0 = performance.now(); (function f(now) { const k = Math.min(1, (now - t0) / 700); node.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); })(t0); };
const goView = v => { S.view = v; render(); };
const del = (coll, id) => h('button', { class: 'btn sm ghost danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => guard(async () => { await api(`/api/c/${coll}/${id}`, 'DELETE'); await refresh(); }) }, icon('trash'));
const field = (label, el) => h('div', { class: 'field grow' }, h('label', {}, label), el);
const mutate = (fn) => guard(async () => { await fn(); await refresh(); });

/* ---------- views ---------- */
const VIEWS = {
  assistant: viewAssistant,

  today() {
    const now = new Date(), hr = now.getHours(), d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const first = S.user.name.split(' ')[0];
    const open = S.data.tasks.filter(t => !t.done).length, doneN = S.data.tasks.filter(t => t.done).length;
    const evToday = S.data.events.filter(e => e.start >= d0 && e.start < d0 + 864e5).length;
    const rem = S.data.reminders.filter(r => !r.fired).length, unread = S.data.emails.filter(e => e.folder === 'inbox' && !e.read).length;
    const greet = hr < 5 ? 'Still up' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : hr < 21 ? 'Good evening' : 'Good night';
    const parts = [open && `${open} open task${open === 1 ? '' : 's'}`, evToday && `${evToday} event${evToday === 1 ? '' : 's'} today`, unread && `${unread} unread email${unread === 1 ? '' : 's'}`].filter(Boolean);
    const phase = hr < 5 || hr >= 20 ? 'night' : hr < 8 ? 'dawn' : hr < 17 ? 'day' : 'dusk';
    const sam = SamUI.sam(132); sam.setState('happy', 1400);
    const hero = h('div', { class: 'hero-today ' + phase }, SamUI.sky(now),
      h('div', { class: 'txt' }, h('h2', {}, `${greet}, ${first}`), h('p', {}, parts.length ? parts.join(' · ') : 'Nothing on your plate right now. Enjoy the free time.')), sam);
    const tile = (cls, ic, n, label, view) => { const num = h('b', {}, '0'); countUp(num, n); return h('button', { class: 'stat ' + cls, onclick: () => goView(view), 'aria-label': `${n} ${label}` }, icon(ic, 'ico ic'), num, h('span', {}, label)); };
    const pct = open + doneN ? Math.round(doneN / (open + doneN) * 100) : 0, C = 2 * Math.PI * 26;
    const ringSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); ringSvg.setAttribute('viewBox', '0 0 64 64'); ringSvg.setAttribute('class', 'ring'); ringSvg.setAttribute('width', 64); ringSvg.setAttribute('height', 64);
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); [['class', 'bg'], ['cx', 32], ['cy', 32], ['r', 26]].forEach(([k, v]) => bg.setAttribute(k, v));
    const fg = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); [['class', 'fg'], ['cx', 32], ['cy', 32], ['r', 26], ['stroke-dasharray', C], ['stroke-dashoffset', C], ['transform', 'rotate(-90 32 32)']].forEach(([k, v]) => fg.setAttribute(k, v));
    ringSvg.append(bg, fg); requestAnimationFrame(() => requestAnimationFrame(() => fg.setAttribute('stroke-dashoffset', C * (1 - pct / 100))));
    const progress = h('button', { class: 'stat', onclick: () => goView('tasks'), 'aria-label': `${pct} percent of tasks complete` }, h('div', { class: 'ring-wrap' }, ringSvg, h('em', {}, pct + '%')), h('b', {}, String(doneN)), h('span', {}, 'tasks completed'));
    const stats = h('div', { class: 'stats' }, tile('', 'check', open, 'open tasks', 'tasks'), tile('t2', 'cal', evToday, 'events today', 'calendar'), tile('t3', 'sun', rem, 'reminders waiting', 'calendar'), tile('t4', 'mail', unread, 'unread emails', 'mail'), progress);
    const box = h('div', { class: 'brief', style: 'margin-top:4px' }, h('div', { class: 'empty' }, 'Preparing your briefing…'));
    const load = () => guard(async () => {
      const r = await api('/api/briefing?tz=' + TZ()); box.replaceChildren();
      if (!r.card.sections.length) box.append(empty('Nothing scheduled and nothing needs attention.', 'spark'));
      r.card.sections.forEach(s => box.append(h('div', { class: 'card' }, h('h4', {}, s.title), h('ul', {}, s.items.map(i => h('li', {}, inline(i)))))));
      S.lastSpeech = r.speech;
    });
    load();
    return page('Today', new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: load }, 'Refresh'), h('button', { class: 'btn', onclick: () => say(S.lastSpeech || 'Nothing to read yet.') }, 'Read aloud'), h('button', { class: 'btn primary', onclick: () => ask('summarize tomorrow') }, 'Plan tomorrow')),
      hero, stats, h('div', { class: 'sec' }, 'Briefing'), box);
  },

  tasks() {
    const title = h('input', { placeholder: 'What needs doing?', 'aria-label': 'Task title' }), due = h('input', { type: 'datetime-local', 'aria-label': 'Due' });
    const pr = h('select', { 'aria-label': 'Priority' }, ['normal', 'high', 'low'].map(p => h('option', { value: p }, p)));
    const add = e => { e.preventDefault(); if (!title.value.trim()) return; mutate(() => api('/api/c/tasks', 'POST', { title: title.value.trim(), due: fromLocalInput(due.value), priority: pr.value })); };
    const open = sortBy(S.data.tasks.filter(t => !t.done), 'due'), done = S.data.tasks.filter(t => t.done).slice(-8);
    const row = t => h('li', { class: 'item' + (t.done ? ' done' : '') }, h('input', { type: 'checkbox', checked: t.done, 'aria-label': 'Done', onchange: e => { if (e.target.checked) SamUI.confetti(e.target); mutate(() => api('/api/c/tasks/' + t.id, 'PATCH', { done: e.target.checked })); } }),
      h('div', { class: 't' }, t.title, h('div', { class: 'muted small' }, t.due ? (t.due < Date.now() && !t.done ? '⚠ overdue · ' : '') + fmtDT(t.due) : 'No date')), t.priority !== 'normal' ? h('span', { class: 'pill ' + (t.priority === 'high' ? 'hi' : '') }, t.priority) : null, del('tasks', t.id));
    return page('Tasks', `${open.length} open`, null,
      h('form', { class: 'card row', onsubmit: add }, h('div', { class: 'grow' }, title), due, pr, h('button', { class: 'btn primary' }, icon('plus'), 'Add')),
      h('div', { class: 'sec' }, 'Open'), open.length ? h('ul', { class: 'list' }, open.map(row)) : empty('All clear. Tell the assistant "add task …" or use the form.', 'tasks'),
      done.length ? [h('div', { class: 'sec' }, 'Recently completed'), h('ul', { class: 'list' }, done.map(row))] : null);
  },

  calendar() {
    const t = h('input', { placeholder: 'Event title', 'aria-label': 'Event title' }), st = h('input', { type: 'datetime-local', 'aria-label': 'Starts' }), du = h('input', { type: 'number', value: 60, min: 5, step: 5, 'aria-label': 'Minutes', style: 'width:90px' }), lo = h('input', { placeholder: 'Location (optional)', 'aria-label': 'Location' });
    const addEv = e => { e.preventDefault(); const s = fromLocalInput(st.value); if (!t.value.trim() || !s) return toast('Add a title and start time'); mutate(() => api('/api/c/events', 'POST', { title: t.value.trim(), start: s, end: s + du.value * 60000, location: lo.value })); };
    const rt = h('input', { placeholder: 'Remind me to…', 'aria-label': 'Reminder' }), ra = h('input', { type: 'datetime-local', 'aria-label': 'When' });
    const addRm = e => { e.preventDefault(); const a = fromLocalInput(ra.value); if (!rt.value.trim() || !a) return toast('Add text and a time'); mutate(() => api('/api/c/reminders', 'POST', { text: rt.value.trim(), at: a })); };
    const evs = sortBy(S.data.events.filter(e => e.end > Date.now() - 864e5), 'start'); let lastDay = '';
    const rms = sortBy(S.data.reminders.filter(r => !r.fired), 'at');
    return page('Calendar & reminders', null, null, h('div', { class: 'grid2' },
      h('div', {}, h('h3', {}, 'Events'), h('form', { class: 'card', style: 'margin:10px 0', onsubmit: addEv }, h('div', { class: 'field' }, t), h('div', { class: 'row' }, h('div', { class: 'grow' }, st), du, h('span', { class: 'muted small' }, 'min')), h('div', { class: 'field', style: 'margin-top:10px' }, lo), h('button', { class: 'btn primary' }, 'Add event')),
        evs.length ? h('ul', { class: 'list' }, evs.map(e => { const k = fmtD(e.start), hd = k !== lastDay ? h('div', { class: 'sec' }, k) : null; lastDay = k; return [hd, h('li', { class: 'item' }, h('div', { class: 't' }, h('b', {}, e.title), h('div', { class: 'muted small' }, new Date(e.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' – ' + new Date(e.end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + (e.location ? ' · ' + e.location : ''))), del('events', e.id))]; })) : empty('Nothing scheduled.')),
      h('div', {}, h('h3', {}, 'Reminders'), h('form', { class: 'card', style: 'margin:10px 0', onsubmit: addRm }, h('div', { class: 'field' }, rt), h('div', { class: 'field' }, ra), h('button', { class: 'btn primary' }, 'Add reminder')),
        rms.length ? h('ul', { class: 'list' }, rms.map(r => h('li', { class: 'item' }, h('div', { class: 't' }, r.text, h('div', { class: 'muted small' }, fmtDT(r.at))), del('reminders', r.id)))) : empty('No upcoming reminders.'))));
  },

  mail() {
    const all = S.data.emails, folders = ['inbox', 'drafts', 'sent'].concat(all.some(e => e.folder === 'outbox') ? ['outbox'] : []);
    const list = sortBy(all.filter(e => e.folder === S.mailFolder), 'date', -1);
    const sel = all.find(e => e.id === S.mailSel) || null;
    const reader = h('div', { class: 'card reader' });
    if (!sel) reader.append(empty('Select an email, or ask: "check my emails", "draft an email to …".', 'mail'));
    else {
      const sums = h('div', { class: 'muted small' });
      reader.append(h('h3', {}, sel.subject), h('div', { class: 'muted small' }, `${sel.folder === 'inbox' ? 'From: ' + sel.from : 'To: ' + (sel.toName || sel.to)} · ${fmtDT(sel.date)}`), h('pre', {}, sel.body), sums,
        h('div', { class: 'row' },
          sel.folder === 'inbox' ? [h('button', { class: 'btn sm primary', onclick: () => prefill('reply to ' + sel.from.split('<')[0].trim() + ' saying ') }, 'Reply with Sam'), h('button', { class: 'btn sm', onclick: () => ask('read email from ' + sel.from.split('<')[0].trim()) }, 'Quick read')] : null,
          sel.folder === 'drafts' || sel.folder === 'outbox' ? h('button', { class: 'btn sm primary', onclick: () => { if (confirm(`Send this email to ${sel.toName || sel.to}?`)) guard(async () => { const r = await api(`/api/email/${sel.id}/send`, 'POST'); toast('Email', r.reply); (r.actions || []).forEach(a => window.open(a.url, '_blank', 'noopener')); S.mailFolder = 'sent'; await refresh(); }); } }, 'Send') : null,
          h('button', { class: 'btn sm danger', onclick: () => mutate(async () => { await api('/api/c/emails/' + sel.id, 'DELETE'); S.mailSel = null; }) }, 'Delete')));
    }
    const to = h('input', { placeholder: 'To (email address)', type: 'email' }), sub = h('input', { placeholder: 'Subject' }), body = h('textarea', { placeholder: 'Write your message…' });
    const compose = h('details', { class: 'card', style: 'margin-bottom:14px' }, h('summary', { style: 'cursor:pointer;font-weight:650' }, 'Compose or import an email'),
      h('div', { style: 'margin-top:12px' }, h('div', { class: 'field' }, to), h('div', { class: 'field' }, sub), h('div', { class: 'field' }, body),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => { if (!to.value || !sub.value) return toast('Add a recipient and subject'); mutate(async () => { await api('/api/c/emails', 'POST', { folder: 'drafts', to: to.value, toName: to.value, subject: sub.value, body: body.value }); S.mailFolder = 'drafts'; }); } }, 'Save draft'),
          h('button', { class: 'btn', title: 'Add an email you received (paste it) so SamAI can read, summarise and reply', onclick: () => { if (!sub.value) return toast('Add a subject'); mutate(async () => { await api('/api/c/emails', 'POST', { folder: 'inbox', from: to.value || 'Unknown', to: S.user.email, subject: sub.value, body: body.value, read: false }); S.mailFolder = 'inbox'; }); } }, 'Import as received'),
          h('button', { class: 'btn', onclick: () => prefill('draft an email to ') }, 'Let Sam draft it'))));
    return page('Mail', S.user.imap ? 'Connected to your inbox (read-only) · drafts are never sent without your confirmation' : 'Local mailbox · drafts are never sent without your confirmation', S.user.imap ? h('button', { class: 'btn', onclick: () => guard(async () => { const r = await api('/api/mail/sync', 'POST', {}); toast('Inbox updated', r.added ? `${r.added} new email${r.added > 1 ? 's' : ''}` : 'No new mail'); await refresh(); }) }, 'Check for new mail') : null, compose,
      h('div', { class: 'tabs', role: 'tablist', style: 'max-width:440px' }, folders.map(f => h('button', { role: 'tab', 'aria-selected': S.mailFolder === f, onclick: () => { S.mailFolder = f; S.mailSel = null; render(); } }, f[0].toUpperCase() + f.slice(1) + ' (' + all.filter(e => e.folder === f).length + ')'))),
      h('div', { class: 'mailgrid' }, h('div', { class: 'mlist' }, list.length ? list.map(e => h('button', { class: 'mrow' + (!e.read ? ' unread' : ''), 'aria-selected': S.mailSel === e.id, onclick: () => { S.mailSel = e.id; if (!e.read) { e.read = true; api('/api/c/emails/' + e.id, 'PATCH', { read: true }).then(() => updateBadges()); } render(); } }, h('b', {}, e.subject), h('span', { class: 'muted small' }, (e.folder === 'inbox' ? e.from.split('<')[0] : e.toName || e.to) + ' · ' + fmtDT(e.date)))) : [empty('Nothing here.')]), reader));
  },

  people() {
    const tabs = [['messages', 'Messages'], ['calls', 'Calls'], ['contacts', 'Contacts']];
    const body = h('div');
    if (S.peopleTab === 'messages') {
      const c = h('input', { placeholder: 'Contact', list: 'cl' }), ch = h('select', {}, ['sms', 'whatsapp'].map(x => h('option', { value: x }, x))), tx = h('input', { placeholder: 'Message' });
      const msgs = sortBy(S.data.messages, 'date', -1);
      body.append(h('datalist', { id: 'cl' }, S.data.contacts.map(x => h('option', { value: x.name }))),
        h('form', { class: 'card row', onsubmit: e => { e.preventDefault(); if (!c.value || !tx.value) return; mutate(() => api('/api/c/messages', 'POST', { contact: c.value, channel: ch.value, text: tx.value, dir: 'out', status: 'draft' })); } }, h('div', { class: 'grow' }, c), ch, h('div', { class: 'grow', style: 'flex:2' }, tx), h('button', { class: 'btn primary' }, 'Save draft')),
        h('div', { class: 'sec' }, 'Conversation log'),
        msgs.length ? h('ul', { class: 'list' }, msgs.map(m => h('li', { class: 'item' }, h('span', { class: 'pill ' + (m.dir === 'in' ? 'ok' : '') }, m.dir === 'in' ? 'in' : m.status), h('div', { class: 't' }, h('b', {}, m.contact), ' · ', m.text, h('div', { class: 'muted small' }, m.channel + ' · ' + fmtDT(m.date))),
          m.dir === 'out' && m.status === 'draft' ? h('button', { class: 'btn sm primary', onclick: () => { if (confirm(`Send to ${m.contact}?`)) guard(async () => { const r = await api(`/api/message/${m.id}/send`, 'POST'); toast('Message', r.reply); (r.actions || []).forEach(a => window.open(a.url, '_blank', 'noopener')); await refresh(); }); } }, 'Send') : null, del('messages', m.id)))) : empty('No messages yet. Try: "message Priya: running late".'));
    } else if (S.peopleTab === 'calls') {
      const calls = sortBy(S.data.calls, 'date', -1);
      body.append(calls.length ? h('ul', { class: 'list' }, calls.map(c => { const ct = S.data.contacts.find(x => x.name === c.contact); return h('li', { class: 'item' }, h('span', { class: 'pill ' + (c.dir === 'missed' ? 'bad' : '') }, c.dir), h('div', { class: 't' }, h('b', {}, c.contact), h('div', { class: 'muted small' }, fmtDT(c.date))), ct && ct.phone ? h('a', { class: 'btn sm', href: 'tel:' + ct.phone.replace(/[^\d+]/g, '') }, 'Call') : null, del('calls', c.id)); })) : empty('No calls logged. Say "call Raj" and I will log it and open the dialer.'));
    } else {
      const n = h('input', { placeholder: 'Name' }), p = h('input', { placeholder: 'Phone (+91…)' }), e = h('input', { placeholder: 'Email', type: 'email' });
      const sendImport = async list => { if (!list.length) return toast('No contacts found'); await guard(async () => { const r = await api('/api/contacts/import', 'POST', { contacts: list }); toast('Contacts imported', `${r.added} added${r.skipped ? `, ${r.skipped} already saved` : ''}`); await refresh(); }); };
      const parseVcf = txt => txt.replace(/\r?\n[ \t]/g, '').split(/BEGIN:VCARD/i).slice(1).map(card => { const g = re => { const m = card.match(re); return m ? m[1].trim() : ''; }; return { name: g(/^FN[^:\n]*:(.+)$/im) || g(/^N[^:\n]*:(.+)$/im).split(';').filter(Boolean).reverse().join(' '), phone: g(/^TEL[^:\n]*:(.+)$/im), email: g(/^EMAIL[^:\n]*:(.+)$/im) }; });
      const pick = async () => { try { const got = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: true }); await sendImport(got.map(c => ({ name: (c.name || [])[0] || '', phone: (c.tel || [])[0] || '', email: (c.email || [])[0] || '' }))); } catch (err) { if (err && err.name !== 'AbortError') toast('Could not open your contacts', 'Import a .vcf file instead.'); } };
      const vcf = h('input', { type: 'file', accept: '.vcf,text/vcard,text/x-vcard', class: 'hide', onchange: async ev => { const f = ev.target.files[0]; if (!f) return; if (f.size > 5e6) return toast('File too large'); await sendImport(parseVcf(await f.text())); ev.target.value = ''; } });
      const canPick = 'contacts' in navigator && 'ContactsManager' in window;
      const importCard = h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('b', {}, 'Bring in contacts from your device'), h('div', { class: 'muted small' }, canPick ? 'Choose people from your phone’s contact list, or import a .vcf file.' : 'Your browser can’t open the contact list directly. Export contacts as a .vcf file from your phone or Google Contacts and import it here.')), canPick ? h('button', { class: 'btn', onclick: pick }, 'Choose from device') : null, h('button', { class: 'btn', onclick: () => vcf.click() }, 'Import .vcf file'), vcf));
      body.append(importCard, h('div', { class: 'sec' }, 'Add manually'), h('form', { class: 'card row', onsubmit: ev => { ev.preventDefault(); if (!n.value) return; mutate(() => api('/api/c/contacts', 'POST', { name: n.value, phone: p.value, email: e.value })); } }, h('div', { class: 'grow' }, n), h('div', { class: 'grow' }, p), h('div', { class: 'grow' }, e), h('button', { class: 'btn primary' }, 'Add')),
        h('div', { class: 'sec' }, 'Contacts'), S.data.contacts.length ? h('ul', { class: 'list' }, S.data.contacts.map(c => h('li', { class: 'item' }, h('div', { class: 't' }, h('b', {}, c.name), h('div', { class: 'muted small' }, [c.phone, c.email].filter(Boolean).join(' · '))), c.phone ? h('a', { class: 'btn sm', href: 'tel:' + c.phone.replace(/[^\d+]/g, '') }, 'Call') : null, h('button', { class: 'btn sm', onclick: () => prefill('message ' + c.name + ': ') }, 'Message'), h('button', { class: 'btn sm', onclick: () => { const nn = prompt('Name', c.name); if (nn === null) return; const ph = prompt('Phone number', c.phone || ''); if (ph === null) return; const em = prompt('Email', c.email || ''); if (em === null) return; if (nn.trim()) mutate(() => api('/api/c/contacts/' + c.id, 'PATCH', { name: nn.trim(), phone: ph.trim(), email: em.trim() })); } }, 'Edit'), del('contacts', c.id)))) : empty('No contacts yet.'));
    }
    return page('People', 'Messaging and calls open your device’s own apps to deliver', null, h('div', { class: 'tabs', role: 'tablist', style: 'max-width:420px' }, tabs.map(([k, l]) => h('button', { role: 'tab', 'aria-selected': S.peopleTab === k, onclick: () => { S.peopleTab = k; render(); } }, l))), body);
  },

  notes() {
    const nb = h('textarea', { placeholder: 'Write a note…', 'aria-label': 'New note' }), mi = h('input', { placeholder: 'Something for me to remember…', 'aria-label': 'New memory' });
    return page('Notes & memory', null, null, h('div', { class: 'grid2' },
      h('div', {}, h('h3', {}, 'Notes'), h('form', { class: 'card', style: 'margin:10px 0', onsubmit: e => { e.preventDefault(); if (!nb.value.trim()) return; mutate(() => api('/api/c/notes', 'POST', { body: nb.value.trim() })); } }, h('div', { class: 'field' }, nb), h('button', { class: 'btn primary' }, 'Save note')),
        S.data.notes.length ? h('ul', { class: 'list' }, sortBy(S.data.notes, 'created', -1).map(n => h('li', { class: 'item' }, h('div', { class: 't' }, n.body, h('div', { class: 'muted small' }, fmtDT(n.created))), del('notes', n.id)))) : empty('No notes yet.')),
      h('div', {}, h('h3', {}, 'What SamAI remembers'), h('p', { class: 'muted small', style: 'margin:6px 0 10px' }, 'Only things you tell it to remember. Remove anything at any time. Passwords and card numbers are refused.'),
        h('form', { class: 'card row', style: 'margin-bottom:10px', onsubmit: e => { e.preventDefault(); if (!mi.value.trim()) return; mutate(() => api('/api/c/memory', 'POST', { raw: mi.value.trim() })); } }, h('div', { class: 'grow' }, mi), h('button', { class: 'btn primary' }, 'Remember')),
        S.data.memory.length ? h('ul', { class: 'list' }, S.data.memory.map(m => h('li', { class: 'item' }, h('div', { class: 't' }, m.raw), del('memory', m.id)))) : empty('Nothing yet. Say "remember that my sister’s birthday is 12 March".'))));
  },

  knowledge() {
    const t = h('input', { placeholder: 'Title (e.g. Company handbook)' }), x = h('textarea', { placeholder: 'Paste text here, or upload a .txt / .md file below', style: 'min-height:120px' });
    const up = h('input', { type: 'file', accept: '.txt,.md,.csv,.json,text/*', onchange: e => { const f = e.target.files[0]; if (!f) return; if (f.size > 400000) return toast('File too large', 'Keep it under 400 KB.'); const r = new FileReader(); r.onload = () => { x.value = String(r.result); if (!t.value) t.value = f.name; }; r.readAsText(f); } });
    const q = h('input', { placeholder: 'Ask anything: built-in knowledge, your documents, maths, conversions…' }), ans = h('div', { class: 'card hide', style: 'margin-top:10px' });
    const go = e => { e.preventDefault(); if (!q.value.trim()) return; guard(async () => { const r = await api('/api/chat', 'POST', { text: q.value, tz: TZ() }); ans.classList.remove('hide'); ans.replaceChildren(rich(r.reply), ...(r.actions || []).map(a => h('a', { class: 'btn sm', style: 'margin-top:8px', href: a.url, target: '_blank', rel: 'noopener noreferrer' }, a.label))); }); };
    return page('Knowledge', 'Ask questions and teach SamAI your own documents (answers cite the document)', null,
      h('form', { class: 'card', onsubmit: go }, h('div', { class: 'row' }, h('div', { class: 'grow' }, q), h('button', { class: 'btn primary' }, 'Ask')), ans),
      h('div', { class: 'sec' }, 'Your documents'),
      h('form', { class: 'card', onsubmit: e => { e.preventDefault(); if (!t.value || !x.value.trim()) return toast('Add a title and some text'); mutate(() => api('/api/c/docs', 'POST', { title: t.value, text: x.value })); } }, h('div', { class: 'field' }, t), h('div', { class: 'field' }, x), h('div', { class: 'row' }, up, h('button', { class: 'btn primary' }, 'Add to knowledge'))),
      h('div', { style: 'height:12px' }), S.data.docs.length ? h('ul', { class: 'list' }, S.data.docs.map(d => h('li', { class: 'item' }, h('div', { class: 't' }, h('b', {}, d.title), h('div', { class: 'muted small' }, d.text.length.toLocaleString() + ' characters')), del('docs', d.id)))) : empty('No documents yet. Built-in knowledge covers AI, computing, science, money, productivity and more.'));
  },

  automation() {
    const rn = h('input', { placeholder: 'Routine name (e.g. wrapup)' }), rs = h('textarea', { placeholder: 'One command per line, e.g.\nshow my tasks\nsummarize tomorrow', style: 'min-height:90px' });
    const files = S.user.perms.files;
    const fn = h('input', { placeholder: 'file name, e.g. notes/ideas.txt' }), ft = h('textarea', { class: 'editor', placeholder: 'File contents' });
    const sites = ['gmail', 'calendar', 'drive', 'github', 'youtube', 'maps', 'whatsapp'];
    return page('Automation', 'Routines chain commands; workspace files are sandboxed to your account', null,
      h('h3', {}, 'Routines'), h('p', { class: 'muted small', style: 'margin:4px 0 10px' }, 'Say “run morning routine” to the assistant, or press Run.'),
      S.data.routines.length ? h('ul', { class: 'list', style: 'margin-bottom:10px' }, S.data.routines.map(r => h('li', { class: 'item' }, h('div', { class: 't' }, h('b', {}, r.name), h('div', { class: 'muted small' }, r.steps.join(' → '))), h('button', { class: 'btn sm primary', onclick: () => ask('run ' + r.name + ' routine') }, icon('play'), 'Run'), del('routines', r.id)))) : empty('No routines yet.'),
      h('form', { class: 'card', onsubmit: e => { e.preventDefault(); if (!rn.value.trim() || !rs.value.trim()) return; mutate(() => api('/api/c/routines', 'POST', { name: rn.value.trim().toLowerCase(), steps: rs.value.split('\n') })); } }, h('div', { class: 'field' }, rn), h('div', { class: 'field' }, rs), h('button', { class: 'btn primary' }, 'Save routine')),
      h('div', { class: 'sec' }, 'Quick launch'), h('div', { class: 'row' }, sites.map(s => h('button', { class: 'btn sm', onclick: () => ask('open ' + s) }, s))),
      h('div', { class: 'sec' }, 'Workspace files'),
      !files ? h('div', { class: 'card' }, h('p', { style: 'margin:0 0 10px' }, 'File access is off. Turn it on to let SamAI create and read files in your private workspace folder.'), h('button', { class: 'btn primary', onclick: () => mutate(() => api('/api/settings', 'POST', { perms: { files: true } }).then(r => { S.user = r.user; })) }, 'Allow file access'))
        : [S.data.files.length ? h('ul', { class: 'list', style: 'margin-bottom:10px' }, S.data.files.map(f => h('li', { class: 'item' }, h('div', { class: 't' }, h('b', { class: 'mono' }, f.name), h('span', { class: 'muted small' }, ' ' + f.size + ' B')), h('button', { class: 'btn sm', onclick: () => guard(async () => { const r = await api('/api/file?name=' + encodeURIComponent(f.name)); fn.value = f.name; ft.value = r.text; }) }, 'Open'),
          h('button', { class: 'btn sm ghost danger', onclick: () => { if (confirm('Delete ' + f.name + '?')) guard(async () => { await api('/api/file?name=' + encodeURIComponent(f.name), 'DELETE'); await refresh(); }); } }, icon('trash'))))) : empty('Workspace is empty.'),
        h('form', { class: 'card', onsubmit: e => { e.preventDefault(); if (!fn.value.trim()) return; mutate(() => api('/api/file', 'PUT', { name: fn.value.trim(), text: ft.value })); } }, h('div', { class: 'field' }, fn), h('div', { class: 'field' }, ft), h('button', { class: 'btn primary' }, 'Save file'))]);
  },

  settings() {
    const nm = h('input', { value: S.user.name, 'aria-label': 'Name' });
    const sm = S.user.smtp || {}, host = h('input', { value: sm.host || '', placeholder: 'smtp.yourprovider.com' }), port = h('input', { value: sm.port || 587, type: 'number' }), su = h('input', { value: sm.user || '', autocomplete: 'off' }), sp = h('input', { type: 'password', placeholder: sm.hasPass ? '•••••••• (saved)' : 'App password', autocomplete: 'new-password' }), sf = h('input', { value: sm.from || '', placeholder: 'Sender address (optional)' });
    const im = S.user.imap || {}, ihost = h('input', { value: im.host || '', placeholder: 'imap.gmail.com' }), iport = h('input', { value: im.port || 993, type: 'number' }), iuser = h('input', { value: im.user || S.user.email || '', autocomplete: 'off' }), ipass = h('input', { type: 'password', placeholder: im.hasPass ? '•••••• (saved)' : 'App password', autocomplete: 'new-password' });
    const saveImap = async () => { const r = await api('/api/settings', 'POST', { imap: { host: ihost.value, port: iport.value, user: iuser.value, pass: ipass.value, secure: 'tls' } }); S.user = r.user; };
    const sec = h('select', {}, [['starttls', 'STARTTLS (587)'], ['tls', 'SSL/TLS (465)'], ['none', 'None (local test servers only)']].map(([v, l]) => h('option', { value: v, selected: (sm.secure || 'starttls') === v }, l)));
    const perms = Object.entries(S.permsInfo).map(([k, label]) => h('label', { class: 'switch' }, h('span', {}, h('b', {}, label), h('div', { class: 'muted small' }, ({ files: 'Create and read files in your private workspace folder', web: 'Let SamAI fetch web pages and summaries for you (it never visits private network addresses)', email: 'Read your local mailbox and draft emails. Sending always needs your OK', messages: 'Draft and log messages. Sending always needs your OK', calls: 'Log calls and open your dialer', tasks: 'Add, complete and schedule your to-dos and events', notes: 'Notes and the memory you approve', routines: 'Run multi-step routines' })[k])),
      h('input', { type: 'checkbox', role: 'switch', checked: !!S.user.perms[k], onchange: e => mutate(async () => { const r = await api('/api/settings', 'POST', { perms: { [k]: e.target.checked } }); S.user = r.user; }) })));
    const pw = h('input', { type: 'password', placeholder: 'Your password to confirm', autocomplete: 'current-password' });
    return page('Settings', S.user.email, null,
      h('div', { class: 'card' }, h('h3', { style: 'margin-bottom:6px' }, 'Access'), h('p', { class: 'muted small', style: 'margin:0 0 6px' }, 'SamAI can only do what you allow. You can also say “allow web access” or “revoke file access” in chat.'), perms),
      h('div', { class: 'sec' }, 'Appearance'), appearanceCard(),
      h('div', { class: 'sec' }, 'Voice'), voiceCard(),
      h('div', { class: 'sec' }, 'Profile'),
      h('div', { class: 'card' }, h('div', { class: 'small muted', style: 'margin-bottom:10px' }, 'Your avatar'), SamUI.picker(SamUI.idxOf(S.user), i => { chatEl = null; mutate(async () => { const r = await api('/api/settings', 'POST', { avatar: i }); S.user = r.user; }); }, 46)),
      h('form', { class: 'card row', onsubmit: e => { e.preventDefault(); mutate(async () => { const r = await api('/api/settings', 'POST', { name: nm.value }); S.user = r.user; }); } }, h('div', { class: 'grow' }, nm), h('button', { class: 'btn' }, 'Save name')),
      h('div', { class: 'sec' }, 'SamAI model (local AI)'), llmCard(),
      h('details', { class: 'adv' }, h('summary', {}, 'Advanced (optional): email sending and inbox'),
      h('div', { class: 'sec' }, 'Email sending'),
      h('form', { class: 'card', onsubmit: e => { e.preventDefault(); guard(async () => { const r = await api('/api/settings', 'POST', { smtp: { host: host.value, port: port.value, user: su.value, pass: sp.value, from: sf.value, secure: sec.value } }); S.user = r.user; toast('Saved', 'SMTP settings stored (password encrypted).'); render(); }); } },
        h('p', { class: 'muted small', style: 'margin:0 0 10px' }, 'Connect your own mail server (Gmail/Outlook app password, or any SMTP) so confirmed emails are really delivered. Without it, SamAI hands the draft to your mail app.'),
        h('div', { class: 'row' }, field('Host', host), field('Port', port), field('Security', sec)), h('div', { class: 'row' }, field('Username', su), field('Password', sp), field('From', sf)),
        h('div', { class: 'row' }, h('button', { class: 'btn primary' }, 'Save'), h('button', { type: 'button', class: 'btn', onclick: () => guard(async () => { await api('/api/smtp/test', 'POST', {}); toast('Test email sent', 'Check ' + S.user.email); }) }, 'Send test'), S.user.smtp ? h('button', { type: 'button', class: 'btn danger', onclick: () => mutate(async () => { const r = await api('/api/settings', 'POST', { smtp: null }); S.user = r.user; }) }, 'Remove') : null)),
      h('div', { class: 'sec' }, 'Read your inbox'),
      h('form', { class: 'card', onsubmit: e => { e.preventDefault(); guard(async () => { await saveImap(); toast('Saved', 'Inbox settings stored (password encrypted).'); render(); }); } },
        h('p', { class: 'muted small', style: 'margin:0 0 10px' }, 'Let Sam read your real inbox. SamAI only reads (it never marks, moves or deletes anything on your mail server). Gmail: host imap.gmail.com, port 993, an app password, and IMAP turned on in Gmail settings. Outlook: outlook.office365.com.'),
        h('div', { class: 'row' }, field('IMAP host', ihost), field('Port', iport)), h('div', { class: 'row' }, field('Username', iuser), field('Password', ipass)),
        h('div', { class: 'row' }, h('button', { class: 'btn primary' }, 'Save'), h('button', { type: 'button', class: 'btn', onclick: () => guard(async () => { await saveImap(); const r = await api('/api/imap/test', 'POST', {}); toast('Connected', `Found ${r.total} message${r.total === 1 ? '' : 's'} in your inbox.`); render(); }) }, 'Test connection'), S.user.imap ? h('button', { type: 'button', class: 'btn danger', onclick: () => mutate(async () => { const r = await api('/api/settings', 'POST', { imap: null }); S.user = r.user; }) }, 'Remove') : null)),
      ),
      h('div', { class: 'sec' }, 'Notifications'), h('div', { class: 'card row' }, h('span', { class: 'grow' }, 'Get reminder alerts even when SamAI is in a background tab.'), h('button', { class: 'btn', onclick: async () => { if (!('Notification' in window)) return toast('Not supported'); const p = await Notification.requestPermission(); toast('Notifications', p === 'granted' ? 'Enabled' : 'Not enabled (' + p + ')'); } }, 'Enable')),
      h('div', { class: 'sec' }, 'Your data'),
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('a', { class: 'btn', href: '/api/export' }, 'Export everything (JSON)')),
        h('div', { class: 'row', style: 'margin-top:14px' }, h('div', { class: 'grow' }, pw), h('button', { class: 'btn danger', onclick: () => { if (!pw.value) return toast('Enter your password'); if (confirm('Permanently delete your account and all data?')) guard(async () => { await api('/api/account', 'DELETE', { password: pw.value }); chatEl = null; S.user = null; renderAuth(); }); } }, 'Delete account'))));
  },
};
function voiceCard() {
  if (!('speechSynthesis' in window)) return h('div', { class: 'card muted small' }, 'Your browser does not support spoken replies.');
  let prefs = {}; try { prefs = JSON.parse(localStorage.getItem('samai_prefs') || '{}'); } catch { /* ignore */ }
  const save = patch => { try { localStorage.setItem('samai_prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('samai_prefs') || '{}'), ...patch })); } catch { /* ignore */ } };
  const sel = h('select', { 'aria-label': 'Voice' }), fill = () => { const l = femaleVoices(), cur = chosenVoice(); sel.replaceChildren(...(l.length ? l.map(v => h('option', { value: v.name, selected: cur && cur.name === v.name }, `${v.name} (${v.lang})`)) : [h('option', {}, 'Default voice')])); };
  fill(); setTimeout(fill, 600);
  sel.onchange = () => save({ voice: sel.value });
  const rate = h('input', { type: 'range', min: 0.75, max: 1.25, step: 0.05, value: prefs.rate || 0.97, 'aria-label': 'Speaking speed', onchange: e => save({ rate: +e.target.value }) });
  return h('div', { class: 'card' }, h('p', { class: 'muted small', style: 'margin:0 0 10px' }, 'Sam speaks with a clear female voice. The best available voice on your device is chosen automatically; pick another here if you like. Turn on “Speak replies” in the chat to hear answers.'),
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'small muted' }, 'Voice'), sel), h('div', { class: 'grow' }, h('div', { class: 'small muted' }, 'Speed'), rate), h('button', { class: 'btn', onclick: () => say('Hi, I am Sam, your personal assistant. How can I help you today?') }, 'Test voice')));
}
function appearanceCard() {
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Theme' });
  const sw = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Accent colour' }), lk = h('div', { class: 'look-row', role: 'group', 'aria-label': "Sam's colour" });
  const paint = () => {
    seg.replaceChildren(...[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([m, l]) => h('button', { type: 'button', 'aria-pressed': SamUI.theme.mode === m, onclick: () => { SamUI.setTheme({ mode: m }); paint(); } }, l)));
    sw.replaceChildren(...SamUI.accents.map(a => h('button', { type: 'button', class: 'sw', title: a, 'aria-label': a, 'aria-pressed': SamUI.theme.accent === a, style: `background:${SamUI.accentColor(a)}`, onclick: () => { SamUI.setTheme({ accent: a }); paint(); } })));
    lk.replaceChildren(...SamUI.looks.map((L, i) => h('button', { type: 'button', class: 'look', 'aria-pressed': SamUI.getLook() === i, onclick: () => { SamUI.setLook(i); SamUI.samState('happy', 1000); paint(); } }, h('i', { style: `background:radial-gradient(circle at 35% 30%,${L.s[0]},${L.s[1]} 55%,${L.s[2]})` }), L.name)));
  };
  paint();
  return h('div', { class: 'card', style: 'display:grid;gap:16px' },
    h('div', {}, h('div', { class: 'small muted', style: 'margin-bottom:8px' }, 'Theme'), seg),
    h('div', {}, h('div', { class: 'small muted', style: 'margin-bottom:8px' }, 'Accent colour'), sw),
    h('div', {}, h('div', { class: 'small muted', style: 'margin-bottom:8px' }, "Sam's colour"), lk),
    h('div', { class: 'small muted' }, 'Appearance is saved in this browser.'));
}
function llmCard() {
  const box = h('div', { class: 'card' }, h('div', { class: 'muted' }, 'Checking for a local model server…'));
  guard(async () => {
    const st = await api('/api/llm?refresh=1'); box.replaceChildren();
    const model = h('input', { value: st.model, list: 'mdl', 'aria-label': 'Model name' });
    const dl = h('datalist', { id: 'mdl' }, st.models.map(m => h('option', { value: m })));
    const on = h('input', { type: 'checkbox', role: 'switch', checked: st.enabled, });
    const save = () => mutate(async () => { const r = await api('/api/settings', 'POST', { llm: { enabled: on.checked, model: model.value } }); S.user = r.user; toast('Local model', on.checked ? 'Enabled with ' + model.value : 'Disabled'); });
    const par = h('input', { type: 'checkbox', role: 'switch', checked: st.parser !== false });
    par.addEventListener('change', () => mutate(async () => { const r = await api('/api/settings', 'POST', { llm: { enabled: on.checked, model: model.value, parser: par.checked } }); S.user = r.user; }));
    on.addEventListener('change', save);
    box.append(
      h('div', { class: 'row' }, h('span', { class: 'pill ' + (st.available ? 'ok' : 'bad') }, st.available ? (st.hosted ? 'Hosted model connected' + (st.provider ? ' · ' + st.provider : '') : 'Model server running') : 'Model server not detected'), st.available ? h('span', { class: 'muted small' }, st.models.length ? st.models.length + ' model(s) installed' : 'No models installed yet') : null),
      h('label', { class: 'switch' }, h('span', {}, h('b', {}, 'Use the SamAI model for open questions, writing and email polish'), h('div', { class: 'muted small' }, 'Actions (tasks, sending, files) are still done by SamAI’s own checked engine, never by the model. Model answers are labelled.')), on),
      h('label', { class: 'switch' }, h('span', {}, h('b', {}, 'Understand free-form requests'), h('div', { class: 'muted small' }, 'Lets the model rephrase messy requests (“I really should ring the dentist tomorrow”) into a command that SamAI’s engine checks and runs. It can never change permissions.')), par),
      h('div', { class: 'row' }, st.hosted ? h('div', { class: 'grow muted small' }, 'Model: ', h('b', {}, st.defaultModel), ' (set by the server owner with LLM_MODEL)') : h('div', { class: 'grow' }, h('label', {}, 'Model'), model, dl), st.hosted ? null : h('button', { class: 'btn', onclick: save }, 'Save model')),
      !st.available ? h('div', { class: 'muted small', style: 'margin-top:10px' }, 'It is on by default, but no model server is running yet, so Sam answers from built-in knowledge and the web instead. Start your model server (see README) and it is picked up automatically. Turn the switch off to never use it.') : null);
  });
  return box;
}
function prefill(text) { S.view = 'assistant'; render(); const i = $('#cmd'); if (i) { i.value = text; i.focus(); } }

boot();
