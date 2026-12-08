'use strict';
// Date/time parsing, formatting and text helpers. No dependencies.

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, sixty: 60 };
const pad = n => String(n).padStart(2, '0');

// "off" is the browser's getTimezoneOffset() (minutes, UTC minus local).
const shifted = (d, off) => new Date(d.getTime() - off * 60000);
const mk = (y, mo, d, h, mi, off) => new Date(Date.UTC(y, mo, d, h, mi) + off * 60000);

function parseWhen(text, off = 0, o = {}) {
  const now = new Date();
  const L = shifted(now, off);
  let y = L.getUTCFullYear(), mo = L.getUTCMonth(), d = L.getUTCDate();
  let h = null, mi = 0, hasDate = false, hasTime = false, explicitWeekday = false, ampm = false;
  const pmHint = /\b(tonight|evening|afternoon)\b|\b(?:at|by)\s+night\b/i.test(text);
  let s = ' ' + text + ' ';
  const eat = re => { const m = re.exec(s); if (m) s = s.replace(m[0], ' '); return m; };
  let m;

  // relative seconds: in 10 seconds / after 30 sec / 10seconds
  if ((m = eat(/\b(?:in|after)?\s*(\d+(?:\.\d+)?)\s*(?:seconds?|secs?)\b/i))) return { date: new Date(now.getTime() + parseFloat(m[1]) * 1000), hasDate: true, hasTime: true, rest: clean(s) };
  // relative: in 20 minutes / in 2 hours / in 3 days
  if ((m = eat(/\b(?:in|after)\s+(\d+(?:\.\d+)?|an?|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|sixty|half an?)\s*(minutes?|mins?|hours?|hrs?|days?|weeks?)\b/i))) {
    const k = m[1].toLowerCase();
    const n = /^\d/.test(k) ? parseFloat(k) : k.startsWith('half') ? 0.5 : NUMW[k];
    const u = m[2].toLowerCase();
    if (/^(min|hour|hr)/.test(u)) {
      const ms = /^min/.test(u) ? 60000 : 3600000;
      return { date: new Date(now.getTime() + n * ms), hasDate: true, hasTime: true, rest: clean(s) };
    }
    d += Math.round(n * (u.startsWith('week') ? 7 : 1)); hasDate = true;
  }

  if (!hasDate) {
    if ((m = eat(/\b(\d{4})-(\d{2})-(\d{2})\b/))) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; hasDate = true; }
    else if ((m = eat(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/))) {
      d = +m[1]; mo = +m[2] - 1; if (m[3]) y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; hasDate = true;
      if (!m[3] && mk(y, mo, d, 23, 59, off) < now) y++;
    } else if ((m = eat(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MONTH_RE + '\\b(?:\\s*,?\\s*(\\d{4}))?', 'i')))) {
      d = +m[1]; mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()); hasDate = true;
      if (m[3]) y = +m[3]; else if (mk(y, mo, d, 23, 59, off) < now) y++;
    } else if ((m = eat(new RegExp('\\b' + MONTH_RE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s*,?\\s*(\\d{4}))?', 'i')))) {
      mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()); d = +m[2]; hasDate = true;
      if (m[3]) y = +m[3]; else if (mk(y, mo, d, 23, 59, off) < now) y++;
    } else if ((m = eat(/\bday after tomorrow\b/i))) { d += 2; hasDate = true; }
    else if ((m = eat(/\btomorrow\b/i))) { d += 1; hasDate = true; }
    else if ((m = eat(/\b(today|tonight)\b/i))) { hasDate = true; if (/tonight/i.test(m[0])) { h = 20; hasTime = true; } }
    else if ((m = eat(/\bnext week\b/i))) { d += 7; hasDate = true; }
    else if ((m = eat(/\bnext month\b/i))) { mo += 1; hasDate = true; }
    else if ((m = eat(/\b(?:(next|this|coming|on)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i))) {
      const wd = DAYS.indexOf(m[2].toLowerCase());
      let delta = (wd - L.getUTCDay() + 7) % 7;
      if (delta === 0 && !/this/i.test(m[1] || '')) delta = 7;
      d += delta; hasDate = true; explicitWeekday = true;
    }
  }

  // time of day
  if ((m = eat(/(?:\b(?:at|by|around)\s+|@\s*|\b)(\d{1,2}):(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/i))) {
    h = +m[1]; mi = +m[2]; hasTime = true;
    if (m[3]) { h = to24(h, m[3]); ampm = true; }
  } else if ((m = eat(/(?:\b(?:at|by|around)\s+|@\s*|\b)(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.)/i))) {
    h = to24(+m[1], m[2]); hasTime = true; ampm = true;
  } else if ((m = eat(/\b(?:at|by|around)\s+(\d{1,2})\b(?!\s*(?:%|st|nd|rd|th|\/))/i))) {
    h = +m[1]; hasTime = true;
    if ((h >= 1 && h <= 6) || (pmHint && h >= 1 && h < 12)) h += 12; // "at 5" -> 5 pm, "tonight at 8" -> 8 pm
  } else if ((m = eat(/\b(noon|midday)\b/i))) { h = 12; hasTime = true; }
  else if ((m = eat(/\bmidnight\b/i))) { h = 0; hasTime = true; }
  else if ((m = eat(/\b(?:this\s+|in the\s+)?(morning|afternoon|evening|night)\b/i))) {
    h = { morning: 9, afternoon: 15, evening: 18, night: 21 }[m[1].toLowerCase()]; hasTime = true;
  }
  if (h !== null && (h > 23 || mi > 59)) return null;

  if (!hasDate && !hasTime) return null;
  let date;
  if (!hasDate) {
    date = mk(y, mo, d, h, mi, off);
    if (date <= now) {
      const pm = mk(y, mo, d, h + 12 < 24 ? h + 12 : h, mi, off);
      date = h < 12 && pm > now && !ampm && !o.noPmGuess ? pm : mk(y, mo, d + 1, h, mi, off);
    }
  } else {
    date = mk(y, mo, d, h === null ? (o.defaultHour ?? 9) : h, mi, off);
    if (date <= now && h !== null && h >= 1 && h < 12 && !ampm && !o.noPmGuess && L.getUTCDate() === d && L.getUTCMonth() === mo) { const pm = new Date(date.getTime() + 12 * 3600000); if (pm > now) date = pm; } // "today at 8" said after 8 am
  }
  return { date, hasDate, hasTime, explicitWeekday, rest: clean(s) };
}
function to24(h, ap) { const pm = /p/i.test(ap); if (h === 12) return pm ? 12 : 0; return pm ? h + 12 : h; }
function clean(s) {
  return s.replace(/\s+/g, ' ').trim().replace(/^(?:on|at|by|for|in|to|this)\s+/i, '').replace(/\s+(?:on|at|by|for|in|to|this|next)$/i, '').trim();
}

function fmtTime(date, off = 0) {
  const L = shifted(new Date(date), off); let h = L.getUTCHours(); const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12; return `${h}:${pad(L.getUTCMinutes())} ${ap}`;
}
function fmtDate(date, off = 0) {
  const L = shifted(new Date(date), off);
  return `${DAYS[L.getUTCDay()].slice(0, 3).replace(/^./, c => c.toUpperCase())} ${L.getUTCDate()} ${MONTHS[L.getUTCMonth()].replace(/^./, c => c.toUpperCase())}`;
}
function dayKey(date, off = 0) { const L = shifted(new Date(date), off); return `${L.getUTCFullYear()}-${pad(L.getUTCMonth() + 1)}-${pad(L.getUTCDate())}`; }
function fmtDT(date, off = 0) {
  if (!date) return '';
  const now = new Date(), k = dayKey(date, off);
  const rel = k === dayKey(now, off) ? 'today' : k === dayKey(new Date(now.getTime() + 864e5), off) ? 'tomorrow' : fmtDate(date, off);
  return `${rel} ${fmtTime(date, off)}`;
}
// [start, end) of the local day that is `plus` days from today, spanning n days.
function dayRange(plus, n, off = 0) {
  const L = shifted(new Date(), off);
  const start = mk(L.getUTCFullYear(), L.getUTCMonth(), L.getUTCDate() + plus, 0, 0, off);
  return [start, new Date(start.getTime() + n * 864e5)];
}

const STOP = new Set('a an the and or but if then of to in on at for with by from is are was were be been am do does did have has had i me my we our you your it its this that these those as about into over can could would should will shall may might what which who whom how when where why not no yes so than too very just also please tell give show'.split(' '));
function tok(text, keepStop = false) {
  return String(text).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
    .filter(w => w && (keepStop || !STOP.has(w))).map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

class BM25 {
  constructor(docs) { // docs: [{id, text, ...}]
    this.docs = docs; this.tf = docs.map(d => { const m = new Map(); tok(d.text).forEach(t => m.set(t, (m.get(t) || 0) + 1)); return m; });
    this.len = this.tf.map(m => [...m.values()].reduce((a, b) => a + b, 0));
    this.avg = this.len.reduce((a, b) => a + b, 0) / (docs.length || 1) || 1;
    this.df = new Map(); this.tf.forEach(m => m.forEach((_, t) => this.df.set(t, (this.df.get(t) || 0) + 1)));
  }
  search(q, k = 3) {
    const qt = [...new Set(tok(q))], N = this.docs.length, out = [];
    this.docs.forEach((d, i) => {
      let s = 0;
      for (const t of qt) {
        const f = this.tf[i].get(t); if (!f) continue;
        const idf = Math.log(1 + (N - (this.df.get(t) || 0) + 0.5) / ((this.df.get(t) || 0) + 0.5));
        s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * this.len[i] / this.avg));
      }
      if (s > 0) out.push({ doc: d, score: s });
    });
    return out.sort((a, b) => b.score - a.score).slice(0, k);
  }
}

// Extractive summary: picks the highest scoring sentences, keeps original order.
function summarize(text, n = 3) {
  const sents = String(text).replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
  if (sents.length <= n) return sents.map(s => s.trim()).join(' ');
  const freq = new Map(); tok(text).forEach(t => freq.set(t, (freq.get(t) || 0) + 1));
  const scored = sents.map((s, i) => {
    const t = tok(s); if (t.length < 4) return { i, s, sc: 0 };
    return { i, s: s.trim(), sc: t.reduce((a, w) => a + freq.get(w), 0) / Math.sqrt(t.length) + (i === 0 ? 1.5 : 0) };
  });
  return scored.sort((a, b) => b.sc - a.sc).slice(0, n).sort((a, b) => a.i - b.i).map(x => x.s).join(' ');
}

const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const titleCase = s => String(s).replace(/\b\w/g, c => c.toUpperCase());
module.exports = { parseWhen, fmtTime, fmtDate, fmtDT, dayKey, dayRange, tok, BM25, summarize, cap, titleCase, pad, DAYS };
