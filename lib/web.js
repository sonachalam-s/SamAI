'use strict';
// Automatic web research without any API key: search results from DuckDuckGo's public HTML page,
// the top pages read through the SSRF-guarded fetcher, Wikipedia as a backup, then the passages that
// best match the question are picked. Everything goes through safeFetch (public addresses only).
const Tl = require('./tools');
const { BM25, tok } = require('./nlp');

const decode = s => String(s).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&middot;/g, '·').replace(/&rsquo;|&lsquo;/g, "'").replace(/&ldquo;|&rdquo;/g, '"').replace(/&ndash;|&mdash;/g, '-').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, ' ');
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


// Many search pages refuse anything that calls itself a bot (and block cloud-server addresses more often), so the search requests look like a normal browser.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
/** Bing wraps result links as bing.com/ck/a?...&u=a1<base64 of the real address>. */
function bingUrl(h) {
  h = decode(h); const m = h.match(/[?&]u=a1([A-Za-z0-9_-]+)/);
  if (m) { try { return Buffer.from(m[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch { return ''; } }
  return h;
}
/** Parse a Bing result page (li.b_algo blocks). */
function parseBing(html) {
  const out = []; const re = /<li\b[^>]*class="[^"]*\bb_algo\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi; let m;
  while ((m = re.exec(String(html)))) {
    const a = m[1].match(/<h2\b[^>]*>\s*<a\b([^>]*)>([\s\S]*?)<\/a>/i); if (!a) continue;
    const url = bingUrl(attr(a[1], 'href')); if (!/^https?:\/\//.test(url) || /^https?:\/\/(?:www\.)?bing\.com\//.test(url)) continue;
    const sn = m[1].match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    out.push({ url, title: strip(a[2]), snippet: sn ? tidyText(strip(sn[1])) : '' });
  }
  return out;
}
const tag = (x, n) => { const m = x.match(new RegExp('<' + n + '\\b[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</' + n + '>', 'i')); return m ? m[1].trim() : ''; };
/** Parse an RSS news feed (Google News or Bing News): headline, short text, outlet. */
function parseRss(xml) {
  const out = []; const re = /<item\b[^>]*>([\s\S]*?)<\/item>/gi; let m;
  while ((m = re.exec(String(xml)))) {
    const b = m[1]; let title = strip(tag(b, 'title')); if (!title) continue;
    let link = decode(tag(b, 'link')); const real = link.match(/[?&]url=([^&]+)/); if (real) { try { link = decodeURIComponent(real[1]); } catch { /* keep */ } }
    const source = strip(tag(b, 'source') || tag(b, 'News:Source'));
    if (source) title = title.replace(new RegExp('\\s+[-–|]\\s+' + source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'i'), '');
    else title = title.replace(/\s+-\s+[^-]{2,40}$/, '');
    let snippet = strip(decode(tag(b, 'description'))); if (source) snippet = snippet.split(source).join('').replace(/\s+[-–|]\s*$/, '').replace(/\s{2,}/g, ' ').trim(); if (snippet.toLowerCase().startsWith(title.toLowerCase().slice(0, 30)) || snippet.length < 30) snippet = '';
    out.push({ title, snippet: snippet.slice(0, 300), url: link, host: source || hostOf(link), feed: true, date: tag(b, 'pubDate') });
  }
  return out;
}
const region = () => { const r = (process.env.NEWS_REGION || 'IN').toUpperCase().slice(0, 2); return { gl: r, hl: 'en-' + r, ceid: r + ':en' }; };
async function bingSearch(q, fetcher) { const r = await fetcher('https://www.bing.com/search?setlang=en-US&q=' + encodeURIComponent(q), { timeout: 7000, maxBytes: 600000, ua: UA }); return parseBing(r.text); }
async function googleNews(q, fetcher) {
  const g = region(), tail = `hl=${g.hl}&gl=${g.gl}&ceid=${encodeURIComponent(g.ceid)}`;
  const r = await fetcher(q ? `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:7d')}&${tail}` : `https://news.google.com/rss?${tail}`, { timeout: 7000, maxBytes: 600000, ua: UA, accept: 'application/rss+xml,text/xml,*/*' });
  return parseRss(r.text);
}
async function bingNews(q, fetcher) { const r = await fetcher('https://www.bing.com/news/search?format=rss&q=' + encodeURIComponent(q || 'top stories'), { timeout: 7000, maxBytes: 600000, ua: UA, accept: 'application/rss+xml,text/xml,*/*' }); return parseRss(r.text); }

// ---- optional search services with an API key (reliable from cloud servers; set one in the environment) ----
const keyed = () => (process.env.SERPER_API_KEY ? 'serper' : process.env.TAVILY_API_KEY ? 'tavily' : process.env.BRAVE_API_KEY ? 'brave' : '');
async function apiJson(url, init) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error('search service HTTP ' + r.status);
  return r.json();
}
/** apiSearch(q, {news}) -> [{url,title,snippet,host?,feed?}] from Serper, Tavily or Brave, whichever has a key. */
async function apiSearch(q, { news = false } = {}) {
  const which = keyed(); if (!which) return [];
  const g = region(), clean = x => ({ url: x.url, title: strip(x.title || ''), snippet: strip(x.snippet || ''), ...(news ? { feed: true, host: x.host || hostOf(x.url) } : {}) });
  let rows = [];
  if (which === 'serper') {
    const base = process.env.SERPER_URL || 'https://google.serper.dev';
    const j = await apiJson(base + (news ? '/news' : '/search'), { method: 'POST', headers: { 'X-API-KEY': process.env.SERPER_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ q: q || 'top news', gl: g.gl.toLowerCase(), hl: 'en', num: 10, ...(news ? { tbs: 'qdr:w' } : {}) }) });
    rows = (news ? j.news : j.organic || []).map(x => ({ url: x.link, title: x.title, snippet: x.snippet, host: x.source }));
  } else if (which === 'tavily') {
    const base = process.env.TAVILY_URL || 'https://api.tavily.com';
    const j = await apiJson(base + '/search', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.TAVILY_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ query: q || 'top news today', max_results: 10, topic: news ? 'news' : 'general', ...(news ? { days: 3 } : {}) }) });
    rows = (j.results || []).map(x => ({ url: x.url, title: x.title, snippet: x.content }));
  } else {
    const base = process.env.BRAVE_URL || 'https://api.search.brave.com';
    const j = await apiJson(`${base}/res/v1/${news ? 'news' : 'web'}/search?count=10&country=${g.gl.toLowerCase()}&q=${encodeURIComponent(q || 'top news')}`, { headers: { 'X-Subscription-Token': process.env.BRAVE_API_KEY, accept: 'application/json' } });
    rows = (news ? j.results : (j.web && j.web.results)) || []; rows = rows.map(x => ({ url: x.url, title: x.title, snippet: x.description, host: x.meta_url && x.meta_url.hostname }));
  }
  return rows.filter(x => /^https?:\/\//.test(x.url || '') && x.title).map(clean);
}

/** Fresh headlines from the news feeds (both asked at once, duplicates dropped). */
async function newsFeeds(q, fetcher) {
  const [g, b, a] = await Promise.all([googleNews(q, fetcher).catch(() => []), bingNews(q, fetcher).catch(() => []), apiSearch(q, { news: true }).catch(() => [])]);
  const seen = new Set(), out = [];
  for (let i = 0; i < Math.max(g.length, b.length, a.length); i++) for (const x of [a[i], g[i], b[i]]) { if (!x) continue; const k = x.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40); if (seen.has(k)) continue; seen.add(k); out.push(x); }
  return out;
}



// ---- cleaning text taken from pages and search results ----
/** Remove citation marks ("[ 5 ] : 41–43"), "3 days ago ·" / date prefixes, and stray spaces before punctuation. */
function tidyText(t) {
  return decode(String(t || ''))
    .replace(/\[\s*(?:\d+|[a-z]|citation needed|note \d+|clarification needed)\s*\](?:\s*:\s*\d+(?:\s*[–-]\s*\d+)?)?/gi, '')
    .replace(/^\s*(?:\d+\s+(?:minutes?|hours?|days?|weeks?|months?)\s+ago|yesterday|today)\s*[·\-–—:|]\s*/i, '')
    .replace(/^\s*(?:[A-Z][a-z]{2,8}\.?\s+\d{1,2},\s+\d{4}|\d{1,2}\s+[A-Z][a-z]{2,8}\.?\s+\d{4})\s*[·\-–—:|]\s*/, '')
    .replace(/\s+([,.;:!?%)])/g, '$1').replace(/([($£€₹])\s+/g, '$1').replace(/\s{2,}/g, ' ').trim();
}
const JUNK_UI = /\b(?:click|tap here|view (?:the|our|more)|see (?:more|all)|this page|our (?:site|website|app)|on this (?:page|site)|calculator|track the|sign ?up|log ?in|subscribe|newsletter|cookies?|privacy|terms of (?:use|service)|all rights reserved|add to cart|buy now|newsroom|world's (?:largest|leading|number one)|reports on the forces|market updates|published (?:throughout|daily)|visit (?:our|us)|trusted (?:source|name)|leading (?:provider|source) of|our (?:experts|analysts|editors)|free shipping|shop now|download (?:the|our)|follow us|read more|learn more|advertisement|sponsored)\b/i;
/** True for sentences that are page furniture, ads, breadcrumbs, cut off by the search page, or start in the middle of a sentence. */
function isJunk(t) {
  t = String(t || '').trim();
  return t.length < 40 || JUNK_UI.test(t) || !/[.!?]["”’)]?$/.test(t) || !/^[A-Z0-9"“'‘(₹$£€]/.test(t) || /\s[|›»]\s/.test(t) || (t.match(/·/g) || []).length > 1;
}
/** One news item as one or two complete sentences (never cut in the middle). Returns '' when nothing clean can be kept. */
function trimStory(t, max = 230) {
  t = tidyText(t); if (!t) return '';
  if (/(?:…|\.\.\.)\s*$/.test(t)) { t = t.replace(/(?:…|\.\.\.)\s*$/, ''); const k = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '), t.lastIndexOf('? ')); if (k < 20) return ''; t = t.slice(0, k + 1); }
  if (!/[.!?"”’)]$/.test(t)) { const k = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '), t.lastIndexOf('? ')); if (k >= 20) t = t.slice(0, k + 1); }
  if (t.length <= max) return t;
  const ss = t.split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/); let out = '';
  for (const x of ss) { if ((out + ' ' + x).trim().length > max) break; out = (out + ' ' + x).trim(); }
  return out.length >= 25 ? out : '';
}

// Short forms students and developers use; searching for the spelled-out name finds the right article instead of a lookalike (DBMS -> dBm).
const ML_CTX = '(?:neural|deep learning|machine learning|network|networks|image|layers?|rnn|lstm|gru|ann|cnn|vs|versus|between|difference|differentiate|compare)';
const ACRONYMS = [[/\bANN\b/g, 'artificial neural network'], [/\bann\b(?=.*\b(?:neural|deep|rnn|lstm|gru|cnn|layers?|backpropagation)\b)/gi, 'artificial neural network'], [new RegExp('\\bcnn\\b(?=.*\\b' + ML_CTX + '\\b)|(?<=\\b' + ML_CTX + '\\b.*)\\bcnn\\b', 'gi'), 'convolutional neural network'], [/\brnn\b/gi, 'recurrent neural network'], [/\blstm\b/gi, 'long short-term memory'], [/\bgru\b/gi, 'gated recurrent unit'], [/\bgans?\b(?=.*\b(?:neural|network|generative|deep|image)\b)|\bgans?\b\s*$/gi, 'generative adversarial network'], [/\bsvm\b/gi, 'support vector machine'], [/\bknn\b/gi, 'k-nearest neighbors algorithm'], [/\bpca\b/gi, 'principal component analysis'], [/\bdl\b(?=\s+(?:vs|and|concepts?|in)|\s*$)/gi, 'deep learning'], [/\bsql\b(?=\s+(?:vs|and)|\s*$)/gi, 'SQL'],[/\bdbms\b/gi, 'database management system'], [/\b(?:oops?|opps|oop)\b(?=\s+(?:concepts?|in|with|using|principles?|programming)|\s*$)/gi, 'object-oriented programming'], [/\brdbms\b/gi, 'relational database management system'], [/\bdsa\b/gi, 'data structures and algorithms'], [/\bcn\b(?=\s+(?:concepts?|notes|in|basics))/gi, 'computer networks'], [/\bos\b(?=\s+(?:concepts?|scheduling|basics|in|kernel|deadlock))/gi, 'operating system'], [/\bml\b/gi, 'machine learning'], [/\bnlp\b/gi, 'natural language processing'], [/\bllms?\b/gi, 'large language model'], [/\biot\b/gi, 'internet of things'], [/\bapis?\b/gi, 'application programming interface'], [/\bide\b/gi, 'integrated development environment'], [/\bui\/ux\b/gi, 'user interface and user experience design'], [/\bcrud\b/gi, 'create read update delete operations'], [/\borm\b/gi, 'object-relational mapping'], [/\bci\/cd\b/gi, 'continuous integration and continuous delivery'], [/\bjvm\b/gi, 'Java virtual machine'], [/\bdns\b/gi, 'Domain Name System'], [/\bcdn\b/gi, 'content delivery network'], [/\bgdp\b/gi, 'gross domestic product'], [/\bupi\b/gi, 'Unified Payments Interface'], [/\bsdlc\b/gi, 'software development life cycle'], [/\bagile\b(?=\s*$)/gi, 'agile software development']];
const expandTerms = q => ACRONYMS.reduce((t, [re, to]) => t.replace(re, to), String(q || ''));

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
    try { const r = await fetcher(base + encodeURIComponent(q) + extra, { timeout: 7000, maxBytes: 500000, ua: UA }); const res = parse(r.text); if (res.length) return res; } catch { /* try next */ }
  }
  return [];
}
/** Web results from whichever search page answers: Bing and DuckDuckGo are asked at the same time, Bing's list is used first. */
async function webSearch(q, fetcher, recent) {
  const jobs = [apiSearch(q).catch(() => []), bingSearch(q, fetcher).catch(() => []), ddg(q, fetcher, recent).catch(() => [])];
  for (const j of jobs) { const r = await j; if (r && r.length) return r; }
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
  q = expandTerms(cleanQuery(q));
  const j = async u => JSON.parse((await fetcher(u, { accept: 'application/json', timeout: 7000, maxBytes: 900000 })).text);
  const hits = ((await j('https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=3&format=json&srsearch=' + encodeURIComponent(q))).query || {}).search || [];
  if (!hits.length) return null;
  // only accept an article that really is about the question: most of its words must appear in the title or search snippet
  const terms = keyTerms(q), stem = t => t.replace(/(?:ing|ers?|ed|es|s)$/, '');
  const fit = h => { const hay = (h.title + ' ' + strip(h.snippet || '')).toLowerCase().replace(/[^a-z0-9]+/g, ''); return terms.length ? terms.filter(t => hay.includes(t) || (stem(t).length >= 4 && hay.includes(stem(t)))).length / terms.length : 0; };
  const best = hits.map(h => ({ h, f: fit(h) })).sort((a, b) => b.f - a.f)[0];
  if (!best || best.f < 0.5) return null;
  best.title = best.h.title;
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


// ---- reading a web page: keep the article, drop the furniture ----
const BOILER = /(?:cookie|consent|gdpr|banner|breadcrumb|sidebar|side-bar|share|social|subscribe|newsletter|promo|related|recommend|advert|\bads?\b|sponsor|comment|popup|modal|signup|sign-up|login|paywall|footer|toolbar|trending|most-read|also-read|read-more)/i;
function metaContent(html, key) {
  const a = html.match(new RegExp('<meta\\b[^>]*(?:property|name)=["\']' + key + '["\'][^>]*content=["\']([^"\']*)["\']', 'i')) || html.match(new RegExp('<meta\\b[^>]*content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + key + '["\']', 'i'));
  return a ? decode(a[1]).replace(/\s+/g, ' ').trim() : '';
}
/** readPage(html) -> { title, description, date, paragraphs[] }  (article paragraphs only, in reading order) */
function readPage(html) {
  html = String(html || '');
  const title = metaContent(html, 'og:title') || strip((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const description = metaContent(html, 'og:description') || metaContent(html, 'description');
  let date = metaContent(html, 'article:published_time') || metaContent(html, 'og:updated_time') || '';
  const paras = [];
  // structured article text (JSON-LD) is the cleanest source when a site provides it
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk); if (typeof o.articleBody === 'string' && o.articleBody.length > 200) paras.push(...o.articleBody.split(/\n+/).map(x => x.trim()).filter(x => x.length >= 40)); if (!date && typeof o.datePublished === 'string') date = o.datePublished; Object.values(o).forEach(walk); };
      walk(JSON.parse(m[1]));
    } catch { /* ignore bad JSON-LD */ }
  }
  if (paras.length < 3) {
    let body = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|nav|footer|header|aside|form|iframe|button|select|template|figure|figcaption)\b[\s\S]*?<\/\1>/gi, ' ');
    for (let i = 0; i < 3; i++) body = body.replace(/<(div|section|ul|ol|p|span|aside)\b[^>]*\b(?:class|id)=["'][^"']*["'][^>]*>[\s\S]*?<\/\1>/gi, m => { const open = m.slice(0, m.indexOf('>')); return BOILER.test(open) && m.length < 6000 ? ' ' : m; });
    const pick = (re) => { let best = ''; for (const m of body.matchAll(re)) if (m[1].length > best.length) best = m[1]; return best; };
    const main = pick(/<article\b[^>]*>([\s\S]*?)<\/article>/gi) || pick(/<main\b[^>]*>([\s\S]*?)<\/main>/gi) || pick(/<[a-z]+\b[^>]*role=["']main["'][^>]*>([\s\S]*?)<\/[a-z]+>/gi) || body;
    for (const m of main.matchAll(/<(p|li|h2|h3|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
      const t = strip(m[2]); if (t.length < 40) continue;
      if (/^(?:copyright|©|all rights reserved|follow us|sign up|subscribe|read more|advertisement|share this|click here|this site uses cookies|we use cookies)/i.test(t)) continue;
      if ((t.match(/\|/g) || []).length > 2) continue; // menus joined by pipes
      paras.push(t);
    }
    if (paras.length < 2) { const txt = Tl.htmlToText(body).text.split('\n').map(x => x.trim()).filter(x => x.length >= 60); paras.length = 0; paras.push(...txt); }
  }
  const seen = new Set(), out = []; for (const raw of paras) { const x = tidyText(raw); if (x.length < 40) continue; const k = x.toLowerCase().slice(0, 60); if (seen.has(k)) continue; seen.add(k); out.push(x); }
  return { title, description: tidyText(description), date: date.slice(0, 10), paragraphs: out.slice(0, 120) };
}
/** Two-sentence passages keep a fact together with its reason or figure. */
function windows(paragraphs) {
  const out = [];
  for (const p of paragraphs) {
    const ss = sentences(p);
    for (let i = 0; i < ss.length; i += 2) { const w = ss[i] + (ss[i + 1] && ss[i].length + ss[i + 1].length < 460 ? ' ' + ss[i + 1] : ''); out.push(w); }
  }
  return out;
}

/**
 * research(question, { fetcher }) -> { passages: [{text, url, title}], sources: [{title,url}] } or null
 * `question` should already be the cleaned topic ("prime minister of india"). fetcher defaults to the guarded fetch.
 */
/** "the latest news about crypto and geopolitics" -> "crypto and geopolitics"; "today's news around the world" -> "world". */
function newsTopic(q) {
  const t = cleanQuery(q).toLowerCase().replace(/['’]s\b/g, '').replace(/[?!.,]/g, ' ').replace(/\b(?:the|a|an|latest|newest|recent|breaking|current|todays?|today's|now|news|headlines?|details?|updates?|info|information|about|regarding|concerning|on|around|of|for|me|top|major|tell|show|give|fetch|get|please|can|you|movements?|moves?|moving|happening|going|trend|trends|status|what|whats|is|are|in|to|any|with|new|present|ongoing|live|real-time|going on)\b/g, ' ').replace(/\s+/g, ' ').trim();
  return t.replace(/\bxauusdt\b/g, 'xauusd').replace(/\bxagusdt\b/g, 'xagusd');
}
/** Headlines mode for news questions: the search results themselves (title + snippet + source) are the answer. */
async function headlines(q, { fetcher = Tl.safeFetch } = {}) {
  const topic = newsTopic(q), parts = topic ? topic.split(/\s+(?:and|&|plus)\s+/).filter(Boolean).slice(0, 3) : [];
  const topics = parts.length ? parts : [''];
  const lists = await Promise.all(topics.map(async t => {
    let res = await newsFeeds(t, fetcher);
    if (res.length < 3) { let more = []; try { more = await webSearch((t || 'world') + ' news today', fetcher, true); } catch { /* none */ } res = res.concat(more); }
    return res;
  }));
  const seen = new Set(), items = [], per = Math.max(2, Math.ceil(6 / topics.length));
  for (let k = 0; k < per && items.length < 8; k++) for (const l of lists) { const r = l[k]; if (!r) continue; const key = r.feed ? r.title.toLowerCase().slice(0, 40) : hostOf(r.url) + new URL(r.url).pathname; if (seen.has(key)) continue; seen.add(key); items.push({ title: r.title, snippet: r.snippet, url: r.url, host: r.host || hostOf(r.url), feed: !!r.feed }); }
  if (!items.length) return null;
  const pages = items.filter(x => !x.feed && !SKIP_PAGE.test(x.url)).slice(0, 4);
  const got = await Promise.allSettled(pages.map(x => fetcher(x.url, { timeout: 6000, maxBytes: 700000, ua: UA })));
  const stories = items.filter(x => x.feed).map(x => ({ text: x.title + (x.snippet ? '. ' + x.snippet.replace(/\s+/g, ' ').slice(0, 160) : ''), host: x.host }));
  got.forEach((g, i) => { if (g.status === 'fulfilled' && /html|text/i.test(g.value.type || 'text/html')) stories.push(...storyLines(g.value.text, pages[i].host).slice(0, 8)); });
  return { items: items.slice(0, 8), topic: topic || 'the world', stories };
}

async function research(q, { fetcher = Tl.safeFetch, pages = 2, max = 4 } = {}) {
  q = cleanQuery(q);
  const allTerms = keyTerms(q); if (!allTerms.length) return null;
  // time words ("today", "latest") say when, not what: pages rarely repeat them, so they do not count when judging relevance
  const TIMEW = new Set('today now current currently latest recent recently tonight yesterday tomorrow week month year new live'.split(' '));
  const terms = allTerms.filter(t => !TIMEW.has(t)).length ? allTerms.filter(t => !TIMEW.has(t)) : allTerms;
  const [dd, wk] = await Promise.allSettled([webSearch(expandTerms(q), fetcher), wikiSearch(expandTerms(q), fetcher)]);
  let results = (dd.status === 'fulfilled' ? dd.value : []).slice(0, 6);
  const seen = new Set(); results = results.filter(r => { const k = hostOf(r.url) + new URL(r.url).pathname; if (seen.has(k)) return false; seen.add(k); return true; });
  const cands = []; // {text, url, title}
  for (const r of results) if (r.snippet && r.snippet.length > 30) cands.push({ text: r.snippet, url: r.url, title: r.title });
  if (wk.status === 'fulfilled') for (const w of wk.value) {
    const have = new Set(tok(w.title + ' ' + w.text)); const hit = terms.filter(t => have.has(t)).length;
    if (hit / terms.length >= 0.6) sentences(w.text).forEach(s => cands.push({ text: s, url: w.url, title: w.title + ' (Wikipedia)' }));
  }
  const toRead = results.filter(r => !SKIP_PAGE.test(r.url)).slice(0, pages);
  const read = await Promise.allSettled(toRead.map(r => fetcher(r.url, { timeout: 6000, maxBytes: 600000, ua: UA })));
  // Pages that build their content with JavaScript have no text for us. Opt-in (WEB_READER=jina): ask a reader service for the text of such pages.
  if (/^jina$/i.test(process.env.WEB_READER || '')) await Promise.all(read.map(async (p, i) => {
    const thin = p.status !== 'fulfilled' || !/html|text/i.test(p.value.type || 'text/html') || readPage(p.value.text).paragraphs.length < 3;
    if (!thin) return;
    try { const x = await fetcher((process.env.WEB_READER_URL || 'https://r.jina.ai/') + toRead[i].url, { timeout: 8000, maxBytes: 400000, ua: UA }); read[i] = { status: 'fulfilled', value: { type: 'text/html', text: '<article>' + String(x.text).split(/\n{2,}/).map(t => '<p>' + t.replace(/[<>]/g, ' ').replace(/^[#>*\-\s]+/, '') + '</p>').join('') + '</article>' } }; } catch { /* keep what we have */ }
  }));
  read.forEach((p, i) => {
    if (p.status !== 'fulfilled' || !/html|text/i.test(p.value.type || 'text/html')) return;
    const pg = readPage(p.value.text), title = pg.title || toRead[i].title;
    if (pg.description && pg.description.length > 60) cands.push({ text: pg.description, url: toRead[i].url, title });
    windows(pg.paragraphs).slice(0, 300).forEach(w => cands.push({ text: w, url: toRead[i].url, title, date: pg.date }));
  });
  for (let i = cands.length - 1; i >= 0; i--) { cands[i].text = tidyText(cands[i].text); if (isJunk(cands[i].text)) cands.splice(i, 1); }
  const LIVE = /\b(?:price|prices|rate|rates|cost|worth|weather|temperature|forecast|score|scores)\b/i.test(q);
  if (LIVE) for (let i = cands.length - 1; i >= 0; i--) { const c = cands[i].text; if (!/\d/.test(c) || /\?\s*$/.test(c) || /^\s*[›>»]|[›»].*[›»]/.test(c)) cands.splice(i, 1); }
  if (!cands.length) return null;
  const ranked = new BM25(cands).search(q, Math.max(12, max * 3)).filter(x => x.score > 0);
  if (!ranked.length) return null;
  const passages = [], used = new Set();
  for (const x of ranked) {
    const key = x.doc.text.slice(0, 60).toLowerCase(); if (used.has(key)) continue;
    const have = new Set(tok(x.doc.text)); if (terms.filter(t => have.has(t)).length < (terms.length >= 3 ? 2 : 1)) continue; // must really mention the topic
    const per = passages.filter(y => y.url === x.doc.url).length; if (per >= Math.max(3, Math.ceil(max / 2))) continue; // spread passages across pages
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
module.exports = { tidyText, isJunk, trimStory, expandTerms, apiSearch, keyed, readPage, windows, parseBing, parseRss, webSearch, newsFeeds, bingSearch, googleNews, bingNews, UA, article, storyLines, decode, research, headlines, newsTopic, cleanQuery, isNews, parseDdgHtml, parseDdgLite, keyTerms };
