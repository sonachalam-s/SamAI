'use strict';
// Search on a cloud server: DuckDuckGo blocks the request, Bing / the news feeds / the price APIs still answer. No real network.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const Tl = require('../lib/tools'), Web = require('../lib/web'), Live = require('../lib/live'), agent = require('../lib/agent');

const b64 = s => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const bingPage = items => `<ol id="b_results">${items.map(([u, t, s]) => `<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?!&&p=x1&u=a1${b64(u)}&ntb=1">${t}</a></h2><div class="b_caption"><p class="b_lineclamp2">Dec 11, 2026 &middot; ${s}</p></div></li>`).join('')}<li class="b_algo"><h2><a href="https://www.bing.com/images/search?q=x">Images</a></h2></li></ol>`;
const rss = items => `<?xml version="1.0"?><rss><channel>${items.map(([t, src, link, desc]) => `<item><title>${t}</title><link>${link}</link><pubDate>Fri, 11 Dec 2026 10:00:00 GMT</pubDate><description>${desc || '&lt;a href="x"&gt;' + t + '&lt;/a&gt;&amp;nbsp;&amp;nbsp;&lt;font&gt;' + src + '&lt;/font&gt;'}</description><source url="https://x.example">${src}</source></item>`).join('')}</channel></rss>`;
const WIKI = 'Front-end web development is the practice of building the part of a website or application that users see and interact with directly in the browser, using HTML, CSS and JavaScript.\n== HTML ==\nHTML defines the structure and content of a page, such as headings, links, forms and images, and gives it meaning for browsers and screen readers.\n== CSS ==\nCSS controls the layout, colours, fonts and responsive behaviour of a page so that it adapts to phones, tablets and desktop screens.\n== JavaScript ==\nJavaScript adds behaviour such as handling clicks, validating forms, and loading data without reloading the page, often with frameworks like React.\n';

const MESSY = `<html><head><title>Gold rallies | Example Finance</title><meta property="og:description" content="Gold climbed to a record as the dollar slid after the central bank signalled rate cuts next year."><meta property="article:published_time" content="2026-12-11T08:00:00Z"></head><body>
<nav><a>Home</a><a>Markets</a></nav><div class="cookie-banner"><p>We use cookies to improve your experience on this website and for advertising.</p></div>
<article><h1>Gold rallies</h1><p>Gold climbed to $4,100 an ounce on Friday, its highest level this year, as the dollar slid after the central bank signalled it would cut interest rates next year. Investors often buy gold when borrowing costs fall because it pays no interest.</p><p>Analysts said demand from central banks in Asia remained strong, with purchases running at their fastest pace in a decade, which has provided a floor under prices during recent pullbacks.</p><div class="related-articles"><p>Related: Ten stocks to watch before the market opens this week and what they mean for you</p></div><p>Silver also rose, gaining 2.1% to $52 an ounce, while platinum was steady near $1,650 as industrial demand stayed muted.</p></article>
<footer><p>Copyright 2026 Example Finance. All rights reserved and subject to terms of use.</p></footer></body></html>`;
let world;
const calls = [];
Tl.safeFetch = async (url, o = {}) => {
  calls.push({ url, ua: o.ua });
  const u = new URL(url), h = u.hostname;
  if (world.offline) throw new Error('offline');
  if (h.endsWith('duckduckgo.com')) return { url, type: 'text/html', text: '<html><body><div class="anomaly-modal">Unfortunately, bots use DuckDuckGo too.</div></body></html>' }; // blocked: a page with no results
  if (h === 'www.bing.com' && u.pathname === '/search') { const q = u.searchParams.get('q'); return { url, type: 'text/html', text: world.bing ? world.bing(q) : bingPage([]) }; }
  if (h === 'news.google.com') { if (!world.news) throw new Error('HTTP 503'); return { url, type: 'text/xml', text: rss(world.news) }; }
  if (h === 'www.bing.com' && u.pathname === '/news/search') { if (!world.news) throw new Error('HTTP 503'); return { url, type: 'text/xml', text: rss(world.news.slice(1).map(([t, s, l]) => [t, s, 'http://www.bing.com/news/apiclick.aspx?ref=x&url=' + encodeURIComponent(l.replace('news.google.com/rss/articles', 'example.org/n')), 'Short text for ' + t])) }; }
  if (h === 'example.org' && u.pathname === '/gold-article') return { url, type: 'text/html', text: MESSY };
  if (h === 'api.gold-api.com') { if (!world.gold) throw new Error('HTTP 500'); return { url, type: 'application/json', text: JSON.stringify({ name: 'Gold', price: 4100.5, symbol: 'XAU', updatedAt: '2026-12-11T10:00:00Z' }) }; }
  if (h === 'open.er-api.com') return { url, type: 'application/json', text: JSON.stringify({ rates: { INR: 90, USD: 1, EUR: 0.9 } }) };
  if (h === 'api.coingecko.com') return { url, type: 'application/json', text: JSON.stringify({ bitcoin: { usd: 99000, inr: 8900000, usd_24h_change: -2.5 } }) };
  if (h === 'en.wikipedia.org' && u.pathname === '/w/api.php') {
    if (u.searchParams.get('list') === 'search') return { url, type: 'application/json', text: JSON.stringify({ query: { search: world.wikiHits || (world.wiki ? [{ title: 'Front-end web development' }] : []) } }) };
    return { url, type: 'application/json', text: JSON.stringify({ query: { pages: { 1: { title: 'Front-end web development', extract: WIKI } } } }) };
  }
  throw new Error('unexpected ' + url);
};
const d = { tasks: [], reminders: [], events: [], notes: [], memory: [], emails: [], messages: [], calls: [], contacts: [], routines: [], docs: [], chat: [], audit: [] };
const ctx = () => ({ uid: 'u', user: { name: 'baLu', email: 'b@example.com' }, d, off: 330, perms: { ...agent.DEFAULT_PERMS, web: true }, root: fs.mkdtempSync(path.join(os.tmpdir(), 's-')), save() {}, depth: 0 });
const ok = m => console.log('  ok   ' + m);
const clean = r => assert.ok(!/Answer from web|https?:|duckduckgo|bing|google|wikipedia/i.test(r.reply) && !(r.actions || []).length, 'no sites or links: ' + r.reply.slice(0, 200));

(async () => {
  // parsers
  const pb = Web.parseBing(bingPage([['https://example.org/gold', 'Gold price today', 'Gold is trading at $4,100 per ounce.']]));
  assert.strictEqual(pb.length, 1); assert.strictEqual(pb[0].url, 'https://example.org/gold'); assert.ok(/^Gold is trading/.test(pb[0].snippet)); ok('Bing results: real link decoded, date prefix dropped, internal links ignored');
  const pr = Web.parseRss(rss([['Sensex jumps 500 points as IT stocks rally - Example Times', 'Example Times', 'https://news.google.com/rss/articles/CBM1']]));
  assert.strictEqual(pr[0].title, 'Sensex jumps 500 points as IT stocks rally'); assert.strictEqual(pr[0].host, 'Example Times'); assert.strictEqual(pr[0].snippet, ''); ok('news feed: outlet suffix removed, no duplicate text');
  const pr2 = Web.parseRss(rss([['Oil falls', 'X', 'http://www.bing.com/news/apiclick.aspx?url=' + encodeURIComponent('https://example.org/oil'), 'Oil prices fell on Friday as supply concerns eased across the market.']]));
  assert.strictEqual(pr2[0].url, 'https://example.org/oil'); assert.ok(/supply concerns/.test(pr2[0].snippet)); ok('Bing News feed: real link and snippet');

  // DuckDuckGo blocked, Bing works
  world = { bing: () => bingPage([['https://example.org/gold', 'Gold price today', 'Gold is trading at $4,100 per ounce as investors seek safe havens after the rate decision.']]) };
  const r = await Web.research('gold demand safe havens'); assert.ok(r && /safe havens/.test(r.passages[0].text)); ok('DuckDuckGo blocked: Bing still gives results');
  assert.ok(calls.filter(c => /bing|duckduckgo/.test(c.url)).every(c => /Mozilla/.test(c.ua || '')), 'search requests use a browser-like identity'); ok('search requests do not announce themselves as a bot');

  // live price
  world = { gold: true, bing: () => bingPage([['https://example.org/gold', 'Gold', 'Gold edged higher to $4,098 an ounce on Friday as the dollar softened and investors looked ahead to central bank decisions next week.']]) };
  let out = await agent.handle(ctx(), 'tell the today gold price');
  assert.ok(/\$4,100\.50/.test(out.reply)); assert.ok(/₹1,?\d{2},?\d{3} per 10 g/.test(out.reply), 'rupee value per 10 g'); assert.ok(!/confident offline answer/.test(out.reply)); clean(out); assert.ok(/Answer from SamAI/.test(out.reply)); ok('"tell the today gold price" gives the live price, rupee value, and the researched context');
  world.gold = false; out = await agent.handle(ctx(), 'current gold price'); assert.ok(!/confident offline answer/.test(out.reply) && /4,098/.test(out.reply)); ok('price API down: still answered from the web');
  const q1 = await Live.quote('bitcoin price now'); assert.ok(/\$99,000\.00/.test(q1.text) && /fallen by \*\*2\.50%/.test(q1.text)); ok('crypto price with 24h change');
  const q2 = await Live.quote('usd to inr rate today'); assert.ok(/1 USD = 90\.00 INR/.test(q2.text)); ok('currency rate');
  assert.strictEqual(await Live.quote('what is the history of gold'), null); ok('non-price questions are not treated as price questions');

  // news
  world = { news: [['Sensex jumps 500 points as IT stocks rally - Example Times', 'Example Times', 'https://news.google.com/rss/articles/A'], ['Parliament passes the new data protection amendment bill - Daily Sample', 'Daily Sample', 'https://news.google.com/rss/articles/B'], ['ISRO confirms the next crewed mission launch window for March - Sample Post', 'Sample Post', 'https://news.google.com/rss/articles/C'], ['Heavy rain alert issued for coastal Tamil Nadu this weekend - Test Herald', 'Test Herald', 'https://news.google.com/rss/articles/D']] };
  out = await agent.handle(ctx(), 'what are the today current news');
  assert.ok(/Sensex jumps/.test(out.reply) && /ISRO/.test(out.reply) && !/News is information about/.test(out.reply)); clean(out); assert.ok(!/Example Times|Daily Sample/.test(out.reply)); ok('"current news" lists today\'s headlines (no encyclopedia text, no outlet names)');
  world = { news: null }; out = await agent.handle(ctx(), 'what are the today current news');
  assert.ok(/couldn't load the latest headlines/.test(out.reply) && !/News is information/.test(out.reply)); ok('feeds down: clear message, not an article about what "news" means');

  // other questions
  out = await agent.handle(ctx(), 'wt you can able to do'); assert.ok(/I'm \*\*SamAI\*\*/.test(out.reply) && !/confident offline/.test(out.reply)); assert.ok(!/allow web access/i.test(out.reply)); ok('"wt you can able to do" shows what SamAI can do');
  world = { wiki: true, bing: () => bingPage([['https://example.org/fe', 'Frontend', 'Frontend developers work with HTML, CSS and JavaScript to build interfaces.']]) };
  out = await agent.handle(ctx(), 'explain the concepts in froantend developer'); assert.ok(/HTML/.test(out.reply) && /CSS/.test(out.reply) && /JavaScript/.test(out.reply) && !/confident offline/.test(out.reply)); clean(out); ok('"explain the concepts in froantend developer" gives a detailed answer');
  world = { offline: true }; out = await agent.handle(ctx(), 'explain the testing methods'); assert.ok(!/^\*\*Interview tips/.test(out.reply) && /testing/i.test(out.reply)); ok('no unrelated "closest match" (testing methods no longer returns Interview tips)');
  out = await agent.handle(ctx(), 'tell me about photosynthesis in desert plants'); assert.ok(/Closest match|Photosynthesis/.test(out.reply)); ok('a genuine partial match is still shown');
  // reading a messy page
  const pg = Web.readPage(MESSY);
  assert.strictEqual(pg.paragraphs.length, 3, 'three article paragraphs, got ' + JSON.stringify(pg.paragraphs)); assert.ok(!pg.paragraphs.some(x => /cookies|Related:|Copyright|Home/.test(x))); assert.strictEqual(pg.date, '2026-12-11'); assert.ok(/record/.test(pg.description)); assert.strictEqual(pg.title, 'Gold rallies | Example Finance'); ok('page reader keeps the article, drops menu, cookie banner, related links and footer');
  const wn = Web.windows(pg.paragraphs); assert.ok(wn.length >= 3 && wn.some(x => /Investors often buy gold/.test(x) && /\$4,100/.test(x))); ok('passages keep a fact together with its reason');
  const ld = Web.readPage('<html><script type="application/ld+json">' + JSON.stringify({ '@type': 'NewsArticle', datePublished: '2026-12-10', articleBody: 'First paragraph of the story is long enough to count as text here.\nSecond paragraph of the story is also long enough to count as text here.\nThird paragraph of the story also has enough words to be kept as text.' + ' x'.repeat(60) }) + '</script><body><p>menu</p></body></html>');
  assert.strictEqual(ld.paragraphs.length, 3); assert.strictEqual(ld.date, '2026-12-10'); ok('structured article text (JSON-LD) is used when a site provides it');

  // local model: gets clean page text + knowledge notes, answer is tidied
  let sent = null;
  const llmCtx = () => ({ ...ctx(), llm: async msgs => { sent = msgs; return 'Gold has climbed this week because borrowing costs are expected to fall.\n\n- Gold reached $4,100 an ounce, its highest this year, according to example.org.\n- Silver rose 2.1%.\n\nOverall, lower rates are lifting gold.'; } });
  world = { gold: false, bing: () => bingPage([['https://example.org/gold-article', 'Gold rallies', 'Gold climbed to $4,100 an ounce on Friday.']]) };
  out = await agent.handle(llmCtx(), 'why is gold rising today');
  const prompt = sent[sent.length - 1].content;
  assert.ok(/\$4,100 an ounce/.test(prompt) && /dollar slid/.test(prompt), 'page text reached the model: ' + prompt.slice(0, 700)); assert.ok(!/We use cookies|Related:|Copyright 2026/.test(prompt), 'no page furniture sent to the model'); ok('local model receives clean article text, not menus or banners');
  assert.ok(/Silver rose/.test(out.reply) && !/example\.org/.test(out.reply) && /Answer from SamAI/.test(out.reply)); ok('model answer is tidied (no site names) and labelled as SamAI');
  sent = null; out = await agent.handle(llmCtx(), 'tell me about photosynthesis in desert plants');
  assert.ok(sent && /Reference notes/.test(sent[sent.length - 1].content) && /Photosynthesis/.test(sent[sent.length - 1].content)); ok('local model is given matching knowledge-base notes as background');
  world = { gold: false, bing: () => bingPage([['https://example.org/gold-article', 'Gold rallies', 'Gold climbed to $4,100 an ounce on Friday.']]) };
  out = await agent.handle(ctx(), 'why is gold rising today'); assert.ok(/central bank|dollar|4,100/.test(out.reply) && !/Writing, rewriting/.test(out.reply)); ok('"why ..." questions work with no local model (answered from the web, not a "writing" message)');
  out = await agent.handle(ctx(), 'write a poem about rain'); assert.ok(/Writing, rewriting/.test(out.reply)); ok('real writing jobs still need the model');
  // lookalike encyclopedia pages are rejected; acronyms are spelled out
  assert.strictEqual(Web.expandTerms('what is DBMS'), 'what is database management system'); assert.strictEqual(Web.expandTerms('explain the opps in python'), 'explain the object-oriented programming in python'); assert.strictEqual(Web.expandTerms('the os is here'), 'the os is here'); ok('acronyms (DBMS, OOPs) are spelled out; ordinary words are left alone');
  world = { wikiHits: [{ title: 'DBm', snippet: 'dBm is a unit of power level expressed using a logarithmic decibel scale' }], bing: () => bingPage([['https://example.org/dbms', 'DBMS', 'A database management system (DBMS) is software that stores, organizes and retrieves data, and controls who can access it and how it is kept consistent.']]) };
  out = await agent.handle(ctx(), 'What is DBMS'); assert.ok(/database management system/i.test(out.reply) && !/decibel|milliwatt/i.test(out.reply), out.reply.slice(0, 400)); ok('"What is DBMS" no longer returns the dBm (decibel) article');
  world = { wikiHits: [{ title: 'Rainbow Serpent', snippet: 'a common deity, rock python, Aboriginal' }], bing: () => bingPage([['https://example.org/oop', 'OOP in Python', 'Object-oriented programming in Python organises code into classes and objects, using encapsulation, inheritance, polymorphism and abstraction to model real things.']]) };
  out = await agent.handle(ctx(), 'explain the opps in python'); assert.ok(/inheritance|polymorphism/i.test(out.reply) && !/Rainbow|Aboriginal/i.test(out.reply)); ok('"explain the opps in python" gives object-oriented programming, not the Rainbow Serpent');

  // search services with an API key: used first, for both web results and news
  const http = require('http'); let seen = null;
  const mock = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => { seen = { method: req.method, url: req.url, h: req.headers, body: b }; res.setHeader('content-type', 'application/json');
    const news = /news/.test(req.url) || /"topic":"news"/.test(b);
    if (process.env.SERPER_API_KEY) return res.end(JSON.stringify(news ? { news: [{ title: 'Serper headline about the budget session', link: 'https://example.org/s1', snippet: 'Lawmakers debate the budget.', source: 'Example' }] } : { organic: [/budget/.test(b) ? { title: 'Budget session', link: 'https://example.org/bs', snippet: 'Lawmakers debate the budget as the session opens, with 12 bills listed for the first week.' } : { title: 'Gold today', link: 'https://example.org/g', snippet: 'Gold is trading at $4,100 an ounce today after the rate decision.' }] }));
    if (process.env.TAVILY_API_KEY) return res.end(JSON.stringify({ results: [{ title: 'Gold today', url: 'https://example.org/g', content: 'Gold is trading at $4,100 an ounce today after the rate decision.' }] }));
    return res.end(JSON.stringify(news ? { results: [{ title: 'Brave headline about the budget session', url: 'https://example.org/b1', description: 'Lawmakers debate the budget.', meta_url: { hostname: 'example.org' } }] } : { web: { results: [{ title: 'Gold today', url: 'https://example.org/g', description: 'Gold is trading at $4,100 an ounce today after the rate decision.' }] } })); }); });
  await new Promise(r => mock.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + mock.address().port;
  const clear = () => { for (const k of ['SERPER_API_KEY', 'TAVILY_API_KEY', 'BRAVE_API_KEY']) delete process.env[k]; };
  clear(); assert.strictEqual(Web.keyed(), ''); assert.deepStrictEqual(await Web.apiSearch('x'), []); ok('no key: the search service is skipped');
  process.env.SERPER_API_KEY = 'sk'; process.env.SERPER_URL = base; let rs = await Web.apiSearch('gold price');
  assert.strictEqual(seen.h['x-api-key'], 'sk'); assert.ok(/\/search$/.test(seen.url) && /gold price/.test(seen.body)); assert.ok(rs[0].url === 'https://example.org/g' && /4,100/.test(rs[0].snippet)); let nw = await Web.apiSearch('budget', { news: true }); assert.ok(/\/news$/.test(seen.url) && nw[0].feed && /budget session/.test(nw[0].title)); ok('Serper: web and news results');
  clear(); process.env.TAVILY_API_KEY = 'tk'; process.env.TAVILY_URL = base; rs = await Web.apiSearch('gold price'); assert.strictEqual(seen.h.authorization, 'Bearer tk'); assert.ok(/4,100/.test(rs[0].snippet)); ok('Tavily: results');
  clear(); process.env.BRAVE_API_KEY = 'bk'; process.env.BRAVE_URL = base; rs = await Web.apiSearch('gold price'); assert.strictEqual(seen.h['x-subscription-token'], 'bk'); assert.ok(/4,100/.test(rs[0].snippet)); nw = await Web.apiSearch('budget', { news: true }); assert.ok(/news\/search/.test(seen.url) && nw[0].feed); ok('Brave: web and news results');
  clear(); process.env.SERPER_API_KEY = 'sk'; process.env.SERPER_URL = base; world = { offline: true }; // every scraped source is down; only the keyed service works
  out = await agent.handle(ctx(), 'why is gold rising today'); assert.ok(/4,100/.test(out.reply) && !/confident offline/.test(out.reply)); ok('keyed search service rescues an answer when every scraped source is blocked');
  out = await agent.handle(ctx(), 'latest news about the budget'); assert.ok(/budget/i.test(out.reply) && /Lawmakers debate/i.test(out.reply), out.reply.slice(0, 500)); ok('keyed search service gives headlines when the feeds are blocked');
  clear(); mock.close();
  console.log('search test passed'); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
