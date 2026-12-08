'use strict';
// "Continue with Google / Microsoft": OpenID Connect authorization-code flow with PKCE.
// Optional. Enabled only when an admin sets the client id/secret env vars. It proves the person controls the
// email address (the provider says so), so no mailbox password or emailed code is needed.
const crypto = require('crypto');

const BASE = {
  google: { label: 'Google', auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scope: 'openid email profile' },
  yahoo: { label: 'Yahoo', auth: 'https://api.login.yahoo.com/oauth2/request_auth', token: 'https://api.login.yahoo.com/oauth2/get_token', scope: 'openid openid2 email profile' },
  github: { label: 'GitHub', auth: 'https://github.com/login/oauth/authorize', token: 'https://github.com/login/oauth/access_token', scope: 'read:user user:email', github: true },
  microsoft: { label: 'Microsoft', auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', scope: 'openid email profile' },
};
const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function config(env = process.env) {
  const out = {};
  for (const k of Object.keys(BASE)) {
    const U = k.toUpperCase(), id = env[U + '_CLIENT_ID'], secret = env[U + '_CLIENT_SECRET'];
    if (id && secret) out[k] = { ...BASE[k], auth: env['OAUTH_AUTH_URL_' + U] || BASE[k].auth, token: env['OAUTH_TOKEN_URL_' + U] || BASE[k].token, emails: env['OAUTH_EMAILS_URL_' + U], id, secret };
  }
  return out;
}

const states = new Map(); // state -> { provider, verifier, exp }
function begin(cfg, provider, redirectUri) {
  const p = cfg[provider]; if (!p) throw new Error('provider not enabled');
  const state = b64u(crypto.randomBytes(24)), verifier = b64u(crypto.randomBytes(32)), nonce = b64u(crypto.randomBytes(12));
  states.set(state, { provider, verifier, nonce, exp: Date.now() + 10 * 60e3 });
  for (const [k, v] of states) if (v.exp < Date.now()) states.delete(k);
  const q = new URLSearchParams({ client_id: p.id, redirect_uri: redirectUri, response_type: 'code', scope: p.scope, state, nonce, code_challenge: b64u(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', prompt: 'select_account' });
  return p.auth + (p.auth.includes('?') ? '&' : '?') + q;
}

async function finish(cfg, state, code, redirectUri, fetchImpl = fetch) {
  const st = states.get(state); states.delete(state);
  if (!st || st.exp < Date.now()) throw new Error('This sign-in link expired. Please try again.');
  const p = cfg[st.provider]; if (!p) throw new Error('provider not enabled');
  const r = await fetchImpl(p.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: p.id, client_secret: p.secret, code_verifier: st.verifier }).toString(), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (p.github) { // plain OAuth2: ask GitHub for the verified primary email
    if (!r.ok || !j.access_token) throw new Error('The provider did not confirm your sign-in.');
    const ur = await fetchImpl(p.emails || 'https://api.github.com/user/emails', { headers: { Authorization: 'Bearer ' + j.access_token, Accept: 'application/vnd.github+json', 'User-Agent': 'SamAI' }, signal: AbortSignal.timeout(15000) });
    const list = await ur.json().catch(() => []); const pick = Array.isArray(list) && (list.find(e => e.primary && e.verified) || list.find(e => e.verified));
    if (!pick) throw new Error('No verified email on that GitHub account.');
    return { email: String(pick.email).toLowerCase(), name: '', provider: 'github' };
  }
  if (!r.ok || !j.id_token) throw new Error('The provider did not confirm your sign-in.');
  // The id_token came straight from the provider's token endpoint over TLS, so it is trusted without a signature check (OIDC core 3.1.3.7).
  let c; try { c = JSON.parse(Buffer.from(j.id_token.split('.')[1], 'base64url').toString('utf8')); } catch { throw new Error('Unreadable response from the provider.'); }
  if (c.nonce && c.nonce !== st.nonce) throw new Error('Sign-in check failed. Please try again.');
  if (c.aud && ![].concat(c.aud).includes(p.id)) throw new Error('Sign-in check failed. Please try again.');
  const email = String(c.email || c.preferred_username || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('The provider did not share an email address.');
  if (st.provider === 'google' && c.email_verified === false) throw new Error('That Google email is not verified.');
  return { email, name: String(c.name || '').trim().slice(0, 60), provider: st.provider };
}
module.exports = { config, begin, finish, BASE };
