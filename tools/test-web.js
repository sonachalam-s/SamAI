#!/usr/bin/env node
'use strict';
// Shows which web sources this machine can reach, and what SamAI would answer.
//   node tools/test-web.js                     -> checks every source
//   node tools/test-web.js "gold price today"  -> also asks SamAI that question with web access on
const Web = require('../lib/web'), Live = require('../lib/live'), Tl = require('../lib/tools');
const probe = async (name, fn) => { const t0 = Date.now(); try { const r = await fn(); const n = Array.isArray(r) ? r.length : r ? 1 : 0; console.log(`${n ? 'OK    ' : 'EMPTY '} ${name.padEnd(20)} ${n} result(s)  ${Date.now() - t0} ms`); } catch (e) { console.log(`FAIL   ${name.padEnd(20)} ${String(e.message || e).slice(0, 90)}`); } };
(async () => {
  await probe('search_service_key', () => Web.apiSearch('current gold price'));
  await probe('search_bing', () => Web.bingSearch('current gold price', Tl.safeFetch));
  await probe('search_duckduckgo', () => Web.webSearch('current gold price', async (u, o) => { if (!/duckduckgo/.test(u)) throw new Error('skip'); return Tl.safeFetch(u, o); }));
  await probe('news_google', () => Web.googleNews('india', Tl.safeFetch));
  await probe('news_bing', () => Web.bingNews('india', Tl.safeFetch));
  await probe('wikipedia', () => Web.article('frontend development'));
  await probe('live_gold_price', () => Live.quote('gold price today'));
  const q = process.argv.slice(2).join(' ');
  if (q) {
    const agent = require('../lib/agent'), os = require('os'), fs = require('fs'), path = require('path');
    const d = { tasks: [], reminders: [], events: [], notes: [], memory: [], emails: [], messages: [], calls: [], contacts: [], routines: [], docs: [], chat: [], audit: [] };
    const ctx = { uid: 'cli', user: { name: 'you', email: 'you@example.com' }, d, off: 330, perms: { ...agent.DEFAULT_PERMS, web: true }, root: fs.mkdtempSync(path.join(os.tmpdir(), 'tw-')), save() {}, depth: 0 };
    const out = await agent.handle(ctx, q); console.log('\n' + out.reply);
  }
})();
