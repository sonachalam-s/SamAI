'use strict';
// Automatic web research without any API key: search results from DuckDuckGo's public HTML page,
// the top pages read through the SSRF-guarded fetcher, Wikipedia as a backup, then the passages that
// best match the question are picked. Everything goes through safeFetch (public addresses only).
const Tl = require('./tools');
const { BM25, tok } = require('./nlp');

const decode = s => String(s).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&rsquo;|&lsquo;/g, "'").replace(/&ldquo;|&rdquo;/g, '"').replace(/&ndash;|&mdash;/g, '-').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, ' ');
const strip = s => decode(String(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const STOP = new Set('the a an of to in on for and or is are was were what who whom which when where why how does do did can you your me my i it this that with about tell explain define meaning current latest'.split(' '));
const keyTerms = q => [...new Set(tok(q))].filter(t => t.length > 2 && !STOP.has(t));

function realUrl(h) {
  h = decode(h); const m = h.match(/[?&]uddg=([^&]+)/);
  if (m) { try { return decodeURIComponent(m[1]); } catch { return ''; } }
  return h.startsWith('//') ? 'https:' + h : h;
}
const attr = (a, n) => { const m = a.match(new RegExp(n + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i')); return m ? (m[2] ?? m[3]) : ''; };

/** Parse DuckDuckGo's html.duckduckgo.com result page. */
function parseDdgHtml(html) {
  const out = []; const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi; let m;
  while ((m = re.exec(html))) {
    const cls = attr(m[1], 'class');
    if (/\bresult__a\b/.test(cls)) { const url = realUrl(attr(m[1], 'href')); if (/^https?:\/\//.test(url) && !/duckduckgo\.com\/y\.js/.test(url)) out.push({ url, title: strip(m[2]), snippet: '' }); }
    else if (/\bresult__snippet\b/.test(cls) && out.length && !out[out.length - 1].snippet) out[out.length - 1].snippet = strip(m[2]);
  }
  return out;
}
/** Parse the lighter lite.duckduckgo.com page (used if the main page is blocked). */
function parseDdgLite(html) {
  const out = []; const re = /<a\b([^>]*)>([\s\S]*?)<\/a>|<td\b[^>]*class=['"][^'"]*result-snippet[^'"]*['"][^>]*>([\s\S]*?)<\/td>/gi; let m;
  while ((m = re.exec(html))) {
    if (m[1] !== undefined) { if (/result-link/.test(attr(m[1], 'class'))) { const url = realUrl(attr(m[1], 'href')); if (/^https?:\/\//.test(url)) out.push({ url, title: strip(m[2]), snippet: '' }); } }
    else if (out.length && !out[out.length - 1].snippet) out[out.length - 1].snippet = strip(m[3]);
  }
  return out;
}

/** Remove chatty lead-ins so the search engine gets the real topic ("Hey Sam, can you fetch me details regarding X" -> "X"). */
function cleanQuery(q) {
  let s = String(q || '').trim();
  s = s.replace(/^(?:hey|hi|hello|ok|okay)\s+sam\b[\s,.!:;-]*/i, '').replace(/^sam\b[\s,.!:;-]*/i, '');
  s = s.replace(/^(?:can|could|would|will)\s+you\s+(?:please\s+)?(?:able\s+to\s+)?/i, '').replace(/^please\s+/i, '');
  s = s.replace(/^(?:fetch|get|find|search(?:\s+for)?|look\s*up|tell|give|show|bring|pull(?:\s+up)?|check)\s+(?:me\s+)?(?:the\s+|some\s+)?(?:details|info|information|updates?|news)?\s*(?:on|about|regarding|for|of)?\s+/i, (m) => (/news/i.test(m) ? 'news ' : ''));
  s = s.replace(/^(?:details|info|information)\s+(?:on|about|regarding)\s+/i, '').replace(/^(?:how\s+about|what\s+about)\s+/i, '');
  return s.replace(/[?!.]+$/, '').replace(/\s+/g, ' ').trim() || String(q || '').trim();
}
const isNews = q => /\b(news|headlines?|latest|breaking|current\s+(?:affairs|events|news?)|(?:current|latest|today'?s?)\s+new\b|what(?:'s| is)\s+happening|happening\s+(?:now|today|around)|today'?s\s+(?:news|top))\b/i.test(String(q));

async function ddg(q, fetcher, recent) {
  const df = recent ? '&df=w' : '';
  const attempts = [['https://html.duckduckgo.com/html/?q=', parseDdgHtml, df], ['https://lite.duckduckgo.com/lite/?q=', parseDdgLite, df]];
  for (const [base, parse, extra] of attempts) {
    try { const r = await fetcher(base + encodeURIComponent(q) + extra, { timeout: 7000, maxBytes: 500000 }); const res = parse(r.text); if (res.length) return res; } catch { /* try next */ }
  }
  return [];
}
async function wikiSearch(q, fetcher) {
  const s = JSON.parse((await fetcher('https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=2&format=json&srsearch=' + encodeURIComponent(q), { accept: 'application/json', timeout: 6000 })).text);
  const hits = (s.query && s.query.search) || []; const out = [];
  for (const h of hits) {
    try { const o = JSON.parse((await fetcher('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(h.title), { accept: 'application/json', timeout: 6000 })).text);
      if (o.extract) out.push({ title: o.title, text: o.extract, url: o.content_urls && o.content_urls.desktop && o.content_urls.desktop.page }); } catch { /* skip */ }
  }
  return out;
}

/** Full Wikipedia article (plain text) split into sections, for "explain / tell me about" questions. */
async function article(q, fetcher = Tl.safeFetch) {
  q = cleanQuery(q);
  const j = async u => JSON.parse((await fetcher(u, { accept: 'application/json', timeout: 7000, maxBytes: 900000 })).text);
  const hits = ((await j('https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=3&format=json&srsearch=' + encodeURIComponent(q))).query || {}).search || [];
  if (!hits.length) return null;
  const terms = keyTerms(q);
  const best = hits.find(h => { const have = new Set(tok(h.title)); return terms.some(t => have.has(t)); }) || hits[0];
  const pg = Object.values(((await j('https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&titles=' + encodeURIComponent(best.title))).query || {}).pages || {})[0];
  if (!pg || !pg.extract) return null;
  const parts = pg.extract.split(/\n=+\s*([^=\n]+?)\s*=+\n/); // intro, title, text, title, text...
  const sections = []; for (let i = 1; i < parts.length; i += 2) if (parts[i + 1] && parts[i + 1].trim().length > 80 && !/^(?:see also|references|external links|further reading|notes|bibliography|sources|citations|footnotes)$/i.test(parts[i])) sections.push({ title: parts[i], text: parts[i + 1].trim() });
  return { title: pg.title, url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(pg.title.replace(/ /g, '_')), intro: parts[0].trim(), sections };
}
const SKIP_FILE = /\.(pdf|zip|docx?|xlsx?|pptx?|mp4|mp3)(\?|$)/i, SKIP_HOST = /(^|\.)(youtube\.com|youtu\.be|facebook\.com|instagram\.com|x\.com|twitter\.com|tiktok\.com|pinterest\.[a-z.]+|reddit\.com)$/i;
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const SKIP_PAGE = { test: u => SKIP_FILE.test(u) || SKIP_HOST.test(hostOf(u)) };
const sentences = t => t.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/).map(s => s.trim()).filter(s => s.length >= 40 && s.length <= 420);

/**
 * research(question, { fetcher }) -> { passages: [{text, url, title}], sources: [{title,url}] } or null
 * `question` should already be the cleaned topic ("prime minister of india"). fetcher defaults to the guarded fetch.
 */
/** "the latest news about crypto and geopolitics" -> "crypto and geopolitics"; "today's news around the world" -> "world". */
function newsTopic(q) {
  const t = cleanQuery(q).toLowerCase().replace(/['’]s\b/g, '').replace(/[?!.,]/g, ' ').replace(/\b(?:the|a|an|latest|newest|recent|breaking|current|todays?|today's|now|news|headlines?|details?|updates?|info|information|about|regarding|concerning|on|around|of|for|me|top|major|tell|show|give|fetch|get|please|can|you|movements?|moves?|moving|happening|going|trend|trends|status|what|whats|is|are|in|to|any|with|new)\b/g, ' ').replace(/\s+/g, ' ').trim();
  return t.replace(/\bxauusdt\b/g, 'xauusd').replace(/\bxagusdt\b/g, 'xagusd');
}
/** Headlines mode for news questions: the search results themselves (title + snippet + source) are the answer. */
async function headlines(q, { fetcher = Tl.safeFetch } = {}) {
  const topic = newsTopic(q), parts = topic ? topic.split(/\s+(?:and|&|plus)\s+/).filter(Boolean).slice(0, 3) : [];
  const queries = parts.length ? parts.map(p => p + ' news') : ['world news today'];
  const lists = await Promise.all(queries.map(async qq => { let res = []; try { res = await ddg(qq, fetcher, true); } catch { /* none */ } if (!res.length) { try { res = await ddg(qq, fetcher, false); } catch { /* none */ } } return res; }));
  const seen = new Set(), items = [], per = Math.max(2, Math.ceil(5 / queries.length));
  for (let k = 0; k < per && items.length < 6; k++) for (const l of lists) { const r = l[k]; if (!r) continue; const key = hostOf(r.url) + new URL(r.url).pathname; if (seen.has(key)) continue; seen.add(key); items.push({ title: r.title, snippet: r.snippet, url: r.url, host: hostOf(r.url) }); }
  if (!items.length) return null;
  const pages = items.filter(x => !SKIP_PAGE.test(x.url)).slice(0, 4);
  const got = await Promise.allSettled(pages.map(x => fetcher(x.url, { timeout: 6000, maxBytes: 700000 })));
  const stories = []; got.forEach((g, i) => { if (g.status === 'fulfilled' && /html|text/i.test(g.value.type || 'text/html')) stories.push(...storyLines(g.value.text, pages[i].host).slice(0, 8)); });
  return { items: items.slice(0, 6), topic: topic || 'the world', stories };
}

async function research(q, { fetcher = Tl.safeFetch, pages = 2, max = 4 } = {}) {
  q = cleanQuery(q);
  const terms = keyTerms(q); if (!terms.length) return null;
  const [dd, wk] = await Promise.allSettled([ddg(q, fetcher), wikiSearch(q, fetcher)]);
  let results = (dd.status === 'fulfilled' ? dd.value : []).slice(0, 6);
  const seen = new Set(); results = results.filter(r => { const k = hostOf(r.url) + new URL(r.url).pathname; if (seen.has(k)) return false; seen.add(k); return true; });
  const cands = []; // {text, url, title}
  for (const r of results) if (r.snippet && r.snippet.length > 30) cands.push({ text: r.snippet, url: r.url, title: r.title });
  if (wk.status === 'fulfilled') for (const w of wk.value) {
    const have = new Set(tok(w.title + ' ' + w.text)); const hit = terms.filter(t => have.has(t)).length;
    if (hit / terms.length >= 0.6) sentences(w.text).forEach(s => cands.push({ text: s, url: w.url, title: w.title + ' (Wikipedia)' }));
  }
  const toRead = results.filter(r => !SKIP_PAGE.test(r.url)).slice(0, pages);
  const read = await Promise.allSettled(toRead.map(r => fetcher(r.url, { timeout: 6000, maxBytes: 600000 })));
  read.forEach((p, i) => {
    if (p.status !== 'fulfilled' || !/html|text/i.test(p.value.type || 'text/html')) return;
    const { text } = Tl.htmlToText(p.value.text);
    text.split('\n').flatMap(sentences).slice(0, 400).forEach(s => cands.push({ text: s, url: toRead[i].url, title: toRead[i].title }));
  });
  const LIVE = /\b(?:price|prices|rate|rates|cost|worth|weather|temperature|forecast|score|scores)\b/i.test(q);
  if (LIVE) for (let i = cands.length - 1; i >= 0; i--) { const c = cands[i].text; if (!/\d/.test(c) || /\?\s*$/.test(c) || /^\s*[›>»]|[›»].*[›»]/.test(c)) cands.splice(i, 1); }
  if (!cands.length) return null;
  const ranked = new BM25(cands).search(q, Math.max(12, max * 3)).filter(x => x.score > 0);
  if (!ranked.length) return null;
  const passages = [], used = new Set();
  for (const x of ranked) {
    const key = x.doc.text.slice(0, 60).toLowerCase(); if (used.has(key)) continue;
    const have = new Set(tok(x.doc.text)); if (terms.filter(t => have.has(t)).length < (terms.length >= 3 ? 2 : 1)) continue; // must really mention the topic
    used.add(key); passages.push(x.doc); if (passages.length >= max) break;
  }
  if (!passages.length) return null;
  const sources = []; for (const p of passages) if (!sources.some(s => s.url === p.url)) sources.push({ title: p.title, url: p.url });
  return { passages, sources: sources.slice(0, 3) };
}

// Real story headlines from a news page: heading and link texts that look like sentences, not menus or site taglines.
const NAV = /\b(?:log ?in|sign ?(?:in|up)|subscribe|e-?paper|newsletter|download|follow us|privacy|terms|contact us|about us|advertis|cookie|menu|home|more|view all|read more|epaper|app store|google play|rss|breaking news,|latest news,|today'?s headlines|live news|all rights)\b/i;
function storyLines(html, host) {
  const out = [], seen = new Set();
  const re = /<(h[1-4]|a)\b[^>]*>([\s\S]*?)<\/\1>/gi; let m;
  while ((m = re.exec(String(html))) && out.length < 60) {
    const t = decode(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const words = t.split(' ').length;
    if (t.length < 35 || t.length > 170 || words < 6 || NAV.test(t) || /^[A-Z\s|:-]+$/.test(t) || /\|/.test(t) || /\b(?:breaking news|latest news|latest updates|live updates|top headlines|news from india|news today)\b/i.test(t)) continue;
    const k = t.toLowerCase().slice(0, 50); if (seen.has(k)) continue; seen.add(k); out.push({ text: t, host });
  }
  return out;
}
module.exports = { article, storyLines, decode, research, headlines, newsTopic, cleanQuery, isNews, parseDdgHtml, parseDdgLite, keyTerms };
