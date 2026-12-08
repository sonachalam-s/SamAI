'use strict';
// Web research test with a fake fetcher (no real network). Run: node test/web.test.js
const assert = require('assert'), os = require('os'), path = require('path'), fs = require('fs');
const Tl = require('../lib/tools'), Web = require('../lib/web'), agent = require('../lib/agent');

const DDG = `<html><body>
<div class="result results_links"><h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Fcapital&amp;rut=abc">Capital of Australia - Example Atlas</a></h2>
<a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Fcapital">Canberra is the capital city of <b>Australia</b>, located in the Australian Capital Territory.</a></div>
<div class="result"><a rel="nofollow" class="result__a" href="https://duckduckgo.com/y.js?ad_provider=x">Sponsored ad</a></div>
<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D1">Video about Australia</a><a class="result__snippet" href="#">A video tour of Sydney and Melbourne.</a></div>
</body></html>`;
const PAGE = '<html><title>Atlas</title><body><p>Canberra was selected as the capital of Australia in 1908 as a compromise between Sydney and Melbourne. It is the largest inland city in the country.</p><p>Buy our cookies today for a great price and free shipping on every order!</p></body></html>';
const calls = [];
Tl.safeFetch = async (url) => {
  calls.push(url);
  if (url.startsWith('https://html.duckduckgo.com/html/')) return { url, type: 'text/html', text: DDG };
  if (url.startsWith('https://example.org/capital')) return { url, type: 'text/html', text: PAGE };
  if (url.includes('wikipedia.org/w/api.php')) return { url, type: 'application/json', text: JSON.stringify({ query: { search: [{ title: 'Canberra' }] } }) };
  if (url.includes('rest_v1/page/summary/Canberra')) return { url, type: 'application/json', text: JSON.stringify({ title: 'Canberra', extract: 'Canberra is the capital city of Australia. Founded following the federation of the colonies of Australia, it is the largest inland city in the country.', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Canberra' } } }) };
  throw new Error('unexpected fetch ' + url);
};
(async () => {
  const parsed = Web.parseDdgHtml(DDG);
  assert.strictEqual(parsed.length, 2, 'ad result dropped'); assert.strictEqual(parsed[0].url, 'https://example.org/capital'); assert.ok(/Canberra is the capital/.test(parsed[0].snippet)); console.log('  ok   parses DuckDuckGo results, decodes links, drops ads');
  const r = await Web.research('capital of australia');
  assert.ok(r && r.passages.length && /Canberra/.test(r.passages[0].text)); assert.ok(!r.passages.some(p => /cookies/.test(p.text)), 'irrelevant page text filtered'); console.log('  ok   picks passages that answer the question');
  assert.ok(!calls.some(u => /youtube/.test(u)), 'video pages not fetched'); console.log('  ok   skips video/social pages');

  const d = { tasks: [], reminders: [], events: [], notes: [], memory: [], emails: [], messages: [], calls: [], contacts: [], routines: [], docs: [], chat: [], audit: [] };
  const mk = web => ({ uid: 'u', user: { name: 'baLu', email: 'b@example.com' }, d, off: 0, perms: { ...agent.DEFAULT_PERMS, web }, root: fs.mkdtempSync(path.join(os.tmpdir(), 'w-')), save() {}, depth: 0 });
  let out = await agent.handle(mk(true), 'when was canberra founded');
  assert.ok(/Canberra|Founded/.test(out.reply) && /Answer from SamAI/.test(out.reply) && !/Answer from web/.test(out.reply) && !/example\.org|https?:/.test(out.reply) && !(out.actions || []).length); console.log('  ok   answers an unknown question from the web, with sources');
  { // web answers: no site names/links, repeated bullets and empty headings removed, labelled like model answers
    const Tl2 = require('../lib/tools'); const orig = Tl2.safeFetch;
    Tl2.safeFetch = async u => u.includes('duckduckgo') ? { type: 'text/html', text: '<div class="result"><a class="result__a" href="https://coindesk.com/a">Crypto</a><a class="result__snippet">Crypto sell-off on quantum fears</a></div>' } : { type: 'text/html', text: '<a href="/1">Bitcoin falls below $60,000 as quantum security fears spread across the market</a>' };
    const bad = 'In short: Crypto fell (see coindesk.com).\n\nKey details:\n- Bitcoin fell below $60,000 as quantum fears spread.\n- Bitcoin fell below $60,000 as quantum fears spread across markets.\n\nWhy it matters: Networks must upgrade.\n\nWhat to watch next:';
    const c = mk(true); c.llm = async () => bad;
    const o = await agent.handle(c, 'latest news about crypto and quantum');
    assert.ok(!/coindesk|https?:/.test(o.reply) && (o.reply.match(/Bitcoin fell/g) || []).length === 1 && !/What to watch next:\s*(?:\n|$)/.test(o.reply.replace(/\n\nAnswer from SamAI\s*$/, '')) && /Answer from SamAI/.test(o.reply) && !(o.actions || []).length);
    Tl2.safeFetch = orig; console.log('  ok   web answer is clean: no sites, no repeats, no empty headings');
  }
  out = await agent.handle(mk(false), 'which city hosted the 1908 games');
  assert.ok(/allow web access/.test(out.reply)); console.log('  ok   web off: no network use, offers to allow web access');
  const before = calls.length; await agent.handle(mk(false), 'when was zorbland founded'); assert.strictEqual(calls.length, before); console.log('  ok   no fetch when web access is off');
  Tl.safeFetch = async () => { throw new Error('offline'); };
  out = await agent.handle(mk(true), 'what is a zxqv plorb'); assert.ok(/don't have a confident|allow web|Search the web/.test(out.reply)); console.log('  ok   offline: degrades to a clear message');
  console.log('web research test passed');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
