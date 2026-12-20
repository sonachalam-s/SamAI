'use strict';
// SamAI assistant engine: understand -> plan -> act -> verify -> recover -> report.
// Runs fully locally (rule-based NLU + retrieval); no model API is called.
const crypto = require('crypto');
const N = require('./nlp');
const K = require('./knowledge');
const Tl = require('./tools');
const Web = require('./web');
const Live = require('./live');
const Code = require('./code');
const LlmCfg = require('./llm');
const P = require('./prompts');
const { parseWhen, fmtDT, fmtTime, fmtDate, dayRange, dayKey, summarize, cap, tok, BM25 } = N;

const id = () => crypto.randomBytes(6).toString('hex');
const PERMS = {
  tasks: 'Tasks, reminders & calendar', notes: 'Notes & memory', email: 'Email (read & draft)', messages: 'Messaging',
  calls: 'Calls', routines: 'Routines & automation', files: 'Workspace files', web: 'Web access & lookups',
};
const DEFAULT_PERMS = { tasks: true, notes: true, email: true, messages: true, calls: true, routines: true, files: false, web: true };
const PERM_WORDS = [[/web|internet|online|browse/, 'web'], [/files?|workspace|folder|document/, 'files'], [/e-?mail|mail|inbox/, 'email'], [/messag|whatsapp|sms|text|chat/, 'messages'], [/call|phone/, 'calls'], [/task|reminder|calendar|schedule/, 'tasks'], [/note|memory|remember/, 'notes'], [/routine|automation/, 'routines']];

class Denied extends Error { constructor(perm) { super('permission:' + perm); this.perm = perm; } }
const need = (ctx, p) => { if (!ctx.perms[p]) throw new Denied(p); };

const pending = new Map();   // uid -> {kind, data, exp}
const lastLists = new Map(); // uid -> {emails:[ids]}
const SENSITIVE = /\b(password|passcode|passwd|pin|cvv|otp|card number|credit card|debit card|aadhaar|aadhar|ssn|social security|secret key|api key|private key|seed phrase)\b/i;

// ---------- planning primitives ----------
async function runPlan(steps) {
  const shared = {}, rec = [];
  for (const s of steps) {
    const r = { name: s.name, status: 'running' }; rec.push(r);
    let tries = 0, ok = false;
    while (!ok && tries < 2) {
      tries++;
      try {
        shared[s.key || s.name] = await s.run(shared);
        ok = true; r.status = 'done';
        if (s.verify) { r.verified = !!(await s.verify(shared)); if (!r.verified) r.status = 'unverified'; }
      } catch (e) {
        if (e instanceof Denied) throw e;
        r.error = e.message;
        if (tries >= 2) {
          if (s.fallback) { try { shared[s.key || s.name] = await s.fallback(shared, e); r.status = 'recovered'; ok = true; } catch (e2) { r.error = e2.message; } }
          if (!ok) r.status = 'failed';
        }
      }
    }
    if (r.status === 'failed' && s.critical) break;
  }
  return { steps: rec, shared, ok: rec.every(r => r.status !== 'failed') };
}
const R = (reply, extra = {}) => ({ reply, steps: [], actions: [], ...extra });

// ---------- helpers ----------
const firstName = n => (String(n || '').replace(/<.*>/, '').trim().split(/\s+/)[0] || '').replace(/^./, c => c.toUpperCase());
const userFirst = ctx => String(ctx.user.name || '').trim().split(/\s+/)[0];
const nameOf = s => String(s || '').replace(/<.*>/, '').replace(/["']/g, '').trim() || String(s);
function findContact(ctx, name) {
  const n = String(name).trim().toLowerCase().replace(/^(mr|mrs|ms|dr)\.?\s+/, '').replace(/['’]s$/, '');
  if (!n) return null;
  if (/^\S+@\S+\.\S+$/.test(n)) return ctx.d.contacts.find(c => (c.email || '').toLowerCase() === n) || { name: N.titleCase(n.split('@')[0].replace(/[._-]+/g, ' ')), email: n, phone: '' };
  const cs = ctx.d.contacts;
  return cs.find(c => c.name.toLowerCase() === n) || cs.find(c => c.name.toLowerCase().split(/\s+/)[0] === n) || cs.find(c => c.name.toLowerCase().includes(n)) || null;
}
function fuzzy(list, q, key) {
  const qt = tok(q); if (!qt.length) return null;
  let best = null, bs = 0;
  for (const it of list) {
    const tt = tok(it[key]); const hit = qt.filter(t => tt.includes(t) || tt.some(x => x.startsWith(t) || t.startsWith(x))).length;
    const sc = hit / qt.length + (it[key].toLowerCase().includes(q.toLowerCase()) ? 0.5 : 0);
    if (sc > bs) { bs = sc; best = it; }
  }
  return bs >= 0.5 ? best : null;
}
const bullets = a => a.map(x => '• ' + x).join('\n');
const day = (ctx, dt) => dayKey(dt, ctx.off);
const isToday = (ctx, dt) => day(ctx, dt) === day(ctx, new Date());
function pushAudit(ctx, text, intent, ok) { ctx.d.audit.push({ ts: Date.now(), text: text.slice(0, 120), intent, ok }); if (ctx.d.audit.length > 200) ctx.d.audit.splice(0, ctx.d.audit.length - 200); }

function analyzeMail(m) {
  const t = (m.subject + ' ' + m.body).toLowerCase(), tags = [];
  if (/urgent|asap|immediately|deadline|overdue|by (eod|end of day|today|tomorrow)|time[- ]sensitive/.test(t)) tags.push('urgent');
  if (/\?|please|could you|can you|would you|kindly|need you|let me know/.test(t)) tags.push('needs reply');
  if (/meeting|call|invite|schedule|calendar|sync|catch up/.test(t)) tags.push('meeting');
  if (/invoice|payment|bill|receipt|refund|salary/.test(t)) tags.push('finance');
  return { tags, gist: summarize(m.body.replace(/^(hi|hello|dear)[^,\n]*,\s*/i, ''), 1) };
}
function mailLine(m) { const a = analyzeMail(m); return `**${nameOf(m.from)}**: ${m.subject}${a.tags.length ? ' [' + a.tags.join(', ') + ']' : ''}${a.gist ? ' (' + a.gist.slice(0, 110) + (a.gist.length > 110 ? '…' : '') + ')' : ''}`; }

// ---------- optional local model ----------
const SYSTEM = ctx => `You are SamAI, a concise, honest personal assistant for ${userFirst(ctx)}. Today is ${new Date().toDateString()}. Answer directly and accurately in plain text (short lists with "- " are fine, no markdown headings). If you are not sure, say so instead of guessing. For anything recent or that changes over time (news, prices, who currently holds a role, latest results), say "I'm not sure about the latest" rather than guessing from old training data. You cannot send messages, change calendars or run tasks yourself; the SamAI app does that, so never claim you did.`;
async function askLLM(ctx, question, context = '', kind = 'docs') {
  const hist = (ctx.d.chat || []).slice(-6).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.text).slice(0, 400) }));
  const intro = kind === 'web' ? 'These are excerpts from a web search' + (context.startsWith('Background notes:') ? ', with background notes from SamAI\'s own knowledge base first' : '') + '. Answer the question using only them. ' + WEB_STYLE + ' If they do not contain the answer, say you could not find it.' : kind === 'notes' ? 'Reference notes from SamAI\'s knowledge base. Use them when they help; ignore them if they do not fit the question, and answer from your own knowledge as well:' : "Use this context from the user's own documents when relevant:";
  const user = (context ? `${intro}\n"""\n${context.slice(0, kind === 'web' ? LlmCfg.CONTEXT_CHARS : 3500)}\n"""\n\n` : '') + question;
  return ctx.llm([{ role: 'system', content: SYSTEM(ctx) }, ...hist, { role: 'user', content: user }]);
}
const LLM_NOTE = '\n\nAnswer from SamAI';
const FROM_KB = '\n\nAnswer from knowledge', FROM_WEB = LLM_NOTE;
// How web-based answers are written: explained in plain language, never naming sites.
const WEB_STYLE = `Write in plain language, in this order, but never label the parts or mention this structure. First, 2-4 paragraphs that explain the topic in depth: the background, what is happening, the context, and any technical term explained simply. Then a bulleted list of the most important points, each a full sentence with specifics (who, what, numbers, dates, places) and no repeated point. Then end with one short paragraph that sums up the answer to the question. For a simple factual question, give a short paragraph plus a brief explanation instead. Use only the material provided and never invent figures. If something is not in the material, leave it out and never say it is missing. Never name websites, publishers or links, and do not mention the material or any search.`;
/** Clean up model output for web answers: drop site names/links, empty headings and repeated bullets. */
function tidyWeb(text) {
  let t = String(text || '').replace(/\s*\([^()]*\b[a-z0-9-]+\.(?:com|in|org|net|io|co|news|gov|edu|info)\b[^()]*\)/gi, '').replace(/\(?\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:com|in|org|net|io|co|news|gov|edu|info)(?:\.[a-z]{2})?\b[^\s)]*\)?/gi, '').replace(/\s*\((?:source|sources|via)?:?\s*\)/gi, '').replace(/\b(?:according to|as reported by|reported by|source:)\s*[,.;]/gi, '').replace(/ {2,}/g, ' ');
  const LABEL = /^\s*(?:#+\s*)?\**(?:in short|key details|key points|key takeaways|why it matters|what to watch(?: next)?|summary|overview|conclusion|explanation|background)\**\s*:?\**\s*/i;
  t = t.split('\n').map(l => l.replace(LABEL, '')).filter(l => !/\b(?:provided|given) (?:material|excerpts?|text|sources?|information)\b|\bnone of the (?:provided|material|excerpts)\b|\bnot supported by the\b|\bthe (?:excerpts?|material) (?:do(?:es)? not|doesn't)\b/i.test(l)).join('\n');
  const seen = [], out = [];
  for (const line of t.split('\n')) {
    if (/^\s*(?:[-*•]|\d+\.)\s+/.test(line)) {
      const tk = new Set(line.toLowerCase().match(/[a-z0-9]{4,}/g) || []);
      if (seen.some(o => { let c = 0; for (const w of tk) if (o.has(w)) c++; return tk.size > 3 && c / tk.size > 0.7; })) continue;
      seen.push(tk);
    }
    out.push(line);
  }
  const isHead = l => /^\s*(?:#+\s*)?\**[A-Za-z][A-Za-z ]{2,40}:?\**\s*:?\s*$/.test(l) && /(?:watch|matters|short|details|points|know|next)/i.test(l);
  const res = []; for (let i = 0; i < out.length; i++) { if (isHead(out[i])) { let j = i + 1; while (j < out.length && !out[j].trim()) j++; if (j >= out.length || isHead(out[j])) continue; } res.push(out[i]); }
  return res.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
async function polishEmail(ctx, body, to) {
  const out = await ctx.llm([{ role: 'system', content: 'You rewrite email drafts. Keep every fact, the greeting line and the sign-off. Make it natural, warm and concise. Return ONLY the email body, no commentary, no subject line.' }, { role: 'user', content: body }]);
  const clean = out.replace(/^```[a-z]*\n?|```$/g, '').trim();
  const first = firstName(to);
  if (clean.length < body.length * 0.4 || clean.length > body.length * 3 || (first && !clean.toLowerCase().includes(first.toLowerCase())) || !clean.includes(ctx.user.name)) throw new Error('model rewrite rejected (did not keep greeting or sign-off)');
  return clean;
}

// Model-assisted understanding: a (fine-tuned) model rewrites free-form phrasing into ONE canonical command,
// which then goes through the normal rule engine. The model never executes anything itself.
const NEVER_FROM_MODEL = new Set(['perm', 'clear_sample', 'llm_ask', 'gen', 'help', 'greet', 'thanks', 'smalltalk']); // no permission changes etc.
async function parseWithModel(ctx, text) {
  const out = await ctx.llmParse([{ role: 'system', content: P.PARSER_SYSTEM }, { role: 'user', content: text }]);
  const cmd = out.split('\n')[0].trim().replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!cmd || /^none\b/i.test(cmd) || cmd.length > 300) return null;
  const route = classify(ctx, cmd).route;
  if (route === 'knowledge' || NEVER_FROM_MODEL.has(route)) return null; // must map onto a real, allowed skill
  return cmd;
}
// cheap pre-check so we don't spend a model call on things the built-in engine answers instantly
const quickKnown = t => !!(K.naturalMath(t) || K.convert(t) || (K.lookup(t) && !K.lookup(t).partial));

// ---------- command splitting ----------
const NO_SPLIT = /^(?:please\s+)?(?:email|mail|draft|compose|write|message|text|msg|whatsapp|sms|note|remember|take a note|make a note|create (?:a )?routine|add (?:a )?routine|save (?:a )?routine|create (?:a )?file|append|summari[sz]e (?:this|the following))\b/i;
function splitCommands(t) {
  if (NO_SPLIT.test(t)) return [t];
  const parts = t.split(/\s*(?:;|\band then\b|\bthen\b|\bafter that\b|\band also\b)\s+/i).filter(Boolean);
  const out = [];
  for (const p of parts) {
    const m = p.match(/^(.+?)\s+and\s+((?:remind|add|create|schedule|email|draft|call|message|text|show|list|summari[sz]e|open|set|note|remember|send|check|mark|complete|delete)\b.+)$/i);
    if (m && !NO_SPLIT.test(m[1])) out.push(m[1], ...splitCommands(m[2])); else out.push(p);
  }
  return out;
}

// ---------- composing ----------
function sentence(s) { s = s.trim().replace(/\s+/g, ' '); if (!s) return ''; s = cap(s); return /[.!?]$/.test(s) ? s : s + '.'; }
function hintToSentence(h) {
  h = h.trim().replace(/^(?:and\s+)?(?:saying|say|tell(?:ing)?\s+(?:him|her|them|\w+)|that)\s+(?:that\s+)?/i, '');
  let m;
  if ((m = h.match(/^(?:ask(?:ing)?|requesting)\s+(?:(?:him|her|them|\w+)\s+)?(to|for|if|whether|about)\s+(.+)/i))) {
    const w = m[1].toLowerCase(), r = m[2];
    return w === 'to' ? `Could you please ${r}?` : w === 'for' ? `Could you please share ${r}?` : w === 'about' ? `Could you give me an update on ${r}?` : `Could you let me know if ${r}?`;
  }
  if ((m = h.match(/^to\s+(confirm|reschedule|check|review|send|share|approve|sign)\b(.*)/i))) return `Could you please ${m[1]}${m[2]}?`;
  return sentence(h);
}
function composeEmail(ctx, { to, subject, hint = '', tone = 'professional', when = '' }) {
  const t = (subject + ' ' + hint).toLowerCase(), who = firstName(to);
  const casual = tone === 'casual';
  const topic = subject || hint.slice(0, 50);
  const paras = [];
  const hs = hint ? hintToSentence(hint) : '';
  if (/thank/.test(t)) paras.push(`Thank you for ${subject && !/thank/i.test(subject) ? subject : 'your help'}. I really appreciate it.`, hs && !/^thank/i.test(hs) ? hs : '');
  else if (/sorry|apolog/.test(t)) paras.push(`I apologise for ${subject || 'the inconvenience'}. I'll make sure it is sorted out quickly.`, hs && !/apolog|sorry/i.test(hs) ? hs : '');
  else if (/leave|day off|time off|sick/.test(t)) paras.push(`I would like to request leave ${when || 'on the dates below'}. I'll make sure my work is covered and handed over before I go.`, hs);
  else if (/meeting|call|sync|catch up|schedule|discuss/.test(t)) paras.push(`I'd like to set up a time to discuss ${subject || 'a few things'}. Would ${when || 'sometime this week'} work for you? Happy to adjust to your calendar.`, hs);
  else if (/follow(?:ing)? up|status|update/.test(t)) paras.push(`I'm following up on ${subject || 'my earlier note'}. Could you share a quick update when you get a chance?`, hs);
  else paras.push(hs || `I wanted to reach out about ${topic}.`);
  const body = [who ? (casual ? `Hi ${who},` : `Dear ${who},`) : 'Hello,', '', ...paras.filter(Boolean).flatMap(p => [p, '']),
    casual ? 'Thanks,' : 'Please let me know if you need anything from my side.', ...(casual ? [] : ['', 'Best regards,']), ctx.user.name].join('\n');
  return body;
}
function newDraft(ctx, { to, toName, subject, body, replyTo }) {
  const m = { id: id(), folder: 'drafts', from: ctx.user.email, to, toName, subject, body, date: Date.now(), read: true, replyTo: replyTo || null };
  ctx.d.emails.push(m); return m;
}
const showDraft = m => `**Draft ready (not sent)**\nTo: ${m.toName || m.to}${m.to && m.toName ? ' <' + m.to + '>' : ''}\nSubject: ${m.subject}\n\n${m.body}`;

// ---------- seeding ----------
function seed(ctx) {
  const { d, user, off } = ctx, now = Date.now(), H = 3600000;
  const at = (plus, h, mi = 0) => { const [s] = dayRange(plus, 1, off); return new Date(s.getTime() + h * H + mi * 60000).getTime(); };
  d.contacts.push({ id: id(), name: 'Priya Sharma', phone: '+919800000001', email: 'priya@example.com', notes: 'Product manager', demo: true }, { id: id(), name: 'Raj Mehta', phone: '+919800000002', email: 'raj@example.com', notes: 'Finance', demo: true });
  d.emails.push(
    { id: id(), folder: 'inbox', from: 'Priya Sharma <priya@example.com>', to: user.email, subject: 'Q3 report - need your numbers by tomorrow', body: 'Hi,\n\nCould you please send me the Q3 numbers by tomorrow evening? The leadership review is on Thursday and I need to finalise the deck. Let me know if anything is blocking you.\n\nThanks,\nPriya', date: now - 2 * H, read: false, demo: true },
    { id: id(), folder: 'inbox', from: 'Raj Mehta <raj@example.com>', to: user.email, subject: 'Invoice #4471 payment confirmation', body: 'Hello,\n\nThe payment for invoice #4471 has been processed. Receipt is attached. No action needed unless the amount looks wrong.\n\nRegards,\nRaj', date: now - 5 * H, read: false, demo: true },
    { id: id(), folder: 'inbox', from: 'Team Calendar <calendar@example.com>', to: user.email, subject: 'Invitation: Product sync today 3 PM', body: 'You are invited to the Product sync at 3 PM today. Agenda: roadmap review, launch checklist, open risks. Please confirm your attendance.', date: now - 8 * H, read: true, demo: true },
    { id: id(), folder: 'inbox', from: 'Dev Digest <news@example.com>', to: user.email, subject: 'This week in open source', body: 'A roundup of releases, tutorials and community news. Read online if you are interested.', date: now - 26 * H, read: true, demo: true });
  d.messages.push({ id: id(), contact: 'Priya Sharma', channel: 'whatsapp', dir: 'in', text: 'Are we still on for the sync at 3?', date: now - 1 * H, status: 'received', read: false, demo: true },
    { id: id(), contact: 'Raj Mehta', channel: 'sms', dir: 'in', text: 'Sent the invoice receipt to your email.', date: now - 4 * H, status: 'received', read: false, demo: true });
  d.calls.push({ id: id(), contact: 'Raj Mehta', dir: 'missed', date: now - 3 * H, duration: 0, status: 'logged', note: '', demo: true });
  d.tasks.push({ id: id(), title: 'Send Q3 numbers to Priya', due: at(1, 18), priority: 'high', done: false, created: now, demo: true },
    { id: id(), title: 'Review product launch checklist', due: at(0, 17), priority: 'normal', done: false, created: now, demo: true },
    { id: id(), title: 'Book dentist appointment', due: null, priority: 'low', done: false, created: now, demo: true });
  d.events.push({ id: id(), title: 'Product sync', start: at(0, 15), end: at(0, 16), location: 'Google Meet', type: 'meeting', demo: true });
  d.reminders.push({ id: id(), text: 'Drink water and stretch', at: at(0, 11), fired: false, demo: true });
  d.notes.push({ id: id(), title: 'Welcome to SamAI', body: 'Try: "summarize today", "remind me to call mom at 6pm", "draft an email to Priya about the Q3 report", "what is RAG?". Say "clear sample data" to remove these examples.', created: now, demo: true });
  d.routines.push({ id: id(), name: 'morning', steps: ['summarize today', 'show my tasks'], demo: true });
}
function clearSample(d) { for (const k of ['contacts', 'emails', 'messages', 'calls', 'tasks', 'events', 'reminders', 'notes', 'routines']) d[k] = d[k].filter(x => !x.demo); }

// ---------- individual skills ----------
async function skillBriefing(ctx, text) {
  need(ctx, 'tasks');
  const t = text.toLowerCase();
  let plus = 0, n = 1, label = 'today';
  if (/tomorrow/.test(t)) { plus = 1; label = 'tomorrow'; } else if (/week|7 days/.test(t)) { n = 7; label = 'the next 7 days'; }
  const [s, e] = dayRange(plus, n, ctx.off), d = ctx.d;
  const sec = [];
  const { steps, shared } = await runPlan([
    { name: 'Read calendar', key: 'ev', run: () => d.events.filter(x => x.start >= s && x.start < e).sort((a, b) => a.start - b.start) },
    { name: 'Read tasks', key: 'tk', run: () => { const open = d.tasks.filter(x => !x.done); return { over: open.filter(x => x.due && x.due < dayRange(0, 1, ctx.off)[0]), due: open.filter(x => x.due && x.due >= s && x.due < e), hi: open.filter(x => !x.due && x.priority === 'high') }; } },
    { name: 'Read reminders', key: 'rm', run: () => d.reminders.filter(x => !x.fired && x.at >= s && x.at < e).sort((a, b) => a.at - b.at) },
    { name: 'Scan inbox', key: 'mail', run: () => { need(ctx, 'email'); return d.emails.filter(x => x.folder === 'inbox' && !x.read).sort((a, b) => b.date - a.date); }, fallback: () => [] },
    { name: 'Check messages & calls', key: 'comm', run: () => { need(ctx, 'messages'); return { msgs: d.messages.filter(x => x.dir === 'in' && !x.read), missed: d.calls.filter(x => x.dir === 'missed' && !x.seen) }; }, fallback: () => ({ msgs: [], missed: [] }) },
  ]);
  const { ev, tk, rm, mail, comm } = shared;
  if (ev.length) sec.push({ title: 'Schedule', items: ev.map(x => `${n > 1 ? fmtDate(x.start, ctx.off) + ' ' : ''}${fmtTime(x.start, ctx.off)} - ${x.title}${x.location ? ' @ ' + x.location : ''}`) });
  const tItems = [...tk.over.map(x => `⚠ Overdue: ${x.title}`), ...tk.due.map(x => `${x.priority === 'high' ? '★ ' : ''}${x.title} (${fmtDT(x.due, ctx.off)})`), ...tk.hi.map(x => `★ ${x.title}`)];
  if (tItems.length) sec.push({ title: 'Tasks', items: tItems });
  if (rm.length) sec.push({ title: 'Reminders', items: rm.map(x => `${fmtTime(x.at, ctx.off)} - ${x.text}`) });
  if (mail.length) sec.push({ title: `Inbox (${mail.length} unread)`, items: mail.slice(0, 5).map(mailLine) });
  const comms = [...comm.msgs.map(x => `${x.contact} (${x.channel}): ${x.text.slice(0, 90)}`), ...comm.missed.map(x => `Missed call from ${x.contact}`)];
  if (comms.length) sec.push({ title: 'Messages & calls', items: comms });
  const sug = [];
  mail.filter(m => analyzeMail(m).tags.includes('urgent') || analyzeMail(m).tags.includes('needs reply')).slice(0, 2).forEach(m => sug.push(`Reply to ${firstName(m.from)} about "${m.subject}"`));
  tk.over.slice(0, 2).forEach(x => sug.push(`Finish or reschedule "${x.title}"`));
  comm.missed.slice(0, 1).forEach(x => sug.push(`Call ${x.contact} back`));
  if (sug.length) sec.push({ title: 'Suggested next steps', items: sug });
  const hour = fmtTime(new Date(), ctx.off); const hh = new Date(Date.now() - ctx.off * 60000).getUTCHours();
  const greet = hh < 5 ? 'Hello' : hh < 12 ? 'Good morning' : hh < 17 ? 'Good afternoon' : 'Good evening';
  const speech = `${greet} ${userFirst(ctx)}. For ${label} you have ${ev.length} event${ev.length === 1 ? '' : 's'}, ${tk.over.length + tk.due.length + tk.hi.length} task${tk.over.length + tk.due.length + tk.hi.length === 1 ? '' : 's'}, ${rm.length} reminder${rm.length === 1 ? '' : 's'}, ${mail.length} unread email${mail.length === 1 ? '' : 's'} and ${comms.length} message or call update${comms.length === 1 ? '' : 's'}.${sug[0] ? ' First, ' + sug[0].toLowerCase() + '.' : ''}`;
  const reply = `**${greet}, ${userFirst(ctx)}. Here is your briefing for ${label}** (${fmtDate(s, ctx.off)}, as of ${hour})\n\n` + (sec.length ? sec.map(x => `**${x.title}**\n${bullets(x.items)}`).join('\n\n') : 'Nothing is scheduled and nothing needs attention. Enjoy the free time.');
  return { reply, steps, actions: [], card: { type: 'briefing', title: `Briefing for ${label}`, sections: sec }, speech };
}

async function withSync(ctx, run) {
  if (!ctx.syncMail || !ctx.perms.email) return run();
  let note = '', pre = '';
  try { const r = await ctx.syncMail(); if (r.added) pre = `Fetched **${r.added}** new email${r.added > 1 ? 's' : ''} from your mail server.\n\n`; }
  catch (e) { note = `\n\n(Couldn't refresh from your mail server: ${String(e.message).slice(0, 120)}. Showing saved mail.)`; }
  const out = await run(); if (out && out.reply) out.reply = pre + out.reply + note; return out;
}
async function skillEmail(ctx, text, mode) {
  need(ctx, 'email');
  const d = ctx.d; let t = text.trim();
  if (mode === 'list' || mode === 'summary') {
    const inbox = d.emails.filter(m => m.folder === 'inbox').sort((a, b) => b.date - a.date);
    const unreadOnly = /unread|\bnew\b/i.test(t);
    let list = unreadOnly ? inbox.filter(m => !m.read) : inbox;
    if (/today/i.test(t)) list = list.filter(m => isToday(ctx, m.date));
    lastLists.set(ctx.uid, { emails: list.map(m => m.id) });
    if (!list.length) return R(unreadOnly ? 'No unread emails. Your inbox is clear.' : 'Your inbox is empty.');
    const top = list.slice(0, 8);
    const urgent = top.filter(m => analyzeMail(m).tags.includes('urgent') || analyzeMail(m).tags.includes('needs reply'));
    const head = mode === 'summary' ? `**${list.length} email${list.length > 1 ? 's' : ''} summarised**${urgent.length ? ` - ${urgent.length} need${urgent.length > 1 ? '' : 's'} a reply or action` : ''}` : `**${list.length} email${list.length > 1 ? 's' : ''}** ${unreadOnly ? 'unread' : 'in your inbox'}`;
    return R(`${head}\n${top.map((m, i) => `${i + 1}. ${m.read ? '' : '● '}${mailLine(m)} - ${fmtDT(m.date, ctx.off)}`).join('\n')}\n\nSay "read email 1" to open one, or "reply to ${firstName(top[0].from)} saying ..." to draft a reply.`, { steps: [{ name: 'Read inbox', status: 'done', verified: true }, { name: 'Summarise and flag actions', status: 'done' }] });
  }
  if (mode === 'read') {
    let m, mm;
    const ll = lastLists.get(ctx.uid);
    if ((mm = t.match(/(?:from|by)\s+(.+?)\s*$/i))) { const q = mm[1].toLowerCase(); m = d.emails.filter(x => x.folder === 'inbox' && x.from.toLowerCase().includes(q)).sort((a, b) => b.date - a.date)[0]; }
    else if ((mm = t.match(/\b(first|second|third|fourth|fifth)\b/i))) { const k = ['first', 'second', 'third', 'fourth', 'fifth'].indexOf(mm[1].toLowerCase()); const src = ll ? ll.emails.map(i => d.emails.find(x => x.id === i)).filter(Boolean) : d.emails.filter(x => x.folder === 'inbox').sort((a, b) => b.date - a.date); m = src[k] || d.emails.filter(x => x.folder === 'inbox').sort((a, b) => b.date - a.date)[k]; }
    else if ((mm = t.match(/#?\b(\d{1,2})\b/)) && ll && ll.emails[+mm[1] - 1]) m = d.emails.find(x => x.id === ll.emails[+mm[1] - 1]);
    else m = d.emails.filter(x => x.folder === 'inbox').sort((a, b) => b.date - a.date)[0];
    if (!m) return R("I couldn't find a matching email. Try \"check my emails\" first.");
    m.read = true; ctx.save();
    const a = analyzeMail(m);
    return R(`**${m.subject}**\nFrom: ${m.from}   ${fmtDT(m.date, ctx.off)}\n\n${m.body}\n\n**Quick read:** ${a.gist}${a.tags.length ? '\nFlags: ' + a.tags.join(', ') : ''}`, { steps: [{ name: 'Open email', status: 'done', verified: true }] });
  }
  if (mode === 'draft' || mode === 'send') {
    const sb = t.match(/^(.*?)\s+subject[:\s]+(.+?)\s+(?:body|saying|message)[:\s]+(.+)$/i);
    if (sb) t = `${sb[1]} about ${sb[2]} saying ${sb[3]}`;
    const rw = t.match(/^(?:please\s+)?(?:help me (?:to )?)?(?:draft|write|compose|prepare|create)\s+(?:me\s+)?(?:an?\s+|the\s+)?(.+?)\s+(?:e-?mail|mail)\s+to\s+(.+)$/i);
    const kindW = rw && rw[1].toLowerCase();
    const tt = rw && !/^(?:new|short|quick|formal|casual|polite|friendly|brief)$/.test(kindW) && /(thank|apolog|sorry|follow|leave|intro|reminder|invit|congrat|request|complaint|resign|welcome)/.test(kindW) ? `email ${rw[2]} about ${rw[1]}` : t;
    let body = tt.replace(/^(?:please\s+)?(?:can you\s+)?(?:hey sam,?\s*)?(?:help me (?:to )?)?(?:draft|write|compose|prepare|create|send|email|mail)\s+(?:me\s+)?(?:an?\s+|the\s+)?(?:new\s+)?(?:short\s+|quick\s+|formal\s+|casual\s+|polite\s+)*(?:e-?mails?|mail)?\s*/i, '');
    const tone = /casual|friendly|informal/i.test(t) ? 'casual' : 'professional';
    body = body.replace(/^to\s+/i, '');
    const mm = body.match(/^(.+?)(?=\s+(?:about|regarding|re:|saying|say|that|asking|ask|telling|tell|requesting|to\s+(?:ask|tell|say|confirm|reschedule|check|review|send|share|approve)|with subject|for)\b|\s*:|$)/i);
    let recipient = (mm ? mm[1] : '').trim();
    if (/^(?:to|someone|somebody|a person|him|her|them|me|you)$/i.test(recipient)) recipient = '';
    let rest = body.slice(recipient.length).trim().replace(/^:\s*/, '');
    if (!recipient) { pending.set(ctx.uid, { kind: 'email_to', data: { text: t }, exp: Date.now() + 3e5 }); return R('Who should the email go to?'); }
    const c = findContact(ctx, recipient);
    if (!c && !/@/.test(recipient)) { pending.set(ctx.uid, { kind: 'email_addr', data: { text: t, name: recipient }, exp: Date.now() + 3e5 }); return R(`I don't have an email address for "${recipient}". What is it? (I can also save them as a contact.)`); }
    let subject = '', hint = rest;
    const sm = rest.match(/^(?:about|regarding|re:?|with subject|for)\s+(.+?)(?=\s+(?:saying|say|that|asking|ask|telling|tell|requesting|and (?:ask|tell|say))\b|\s*:|$)/i);
    if (sm) { subject = sm[1].replace(/^(?:the|a|an)\s+/i, m => m).trim(); hint = rest.slice(sm[0].length).replace(/^\s*:?\s*/, ''); }
    if (!subject && !hint) { pending.set(ctx.uid, { kind: 'email_topic', data: { c, recipient, tone }, exp: Date.now() + 3e5 }); return R(`What should the email to ${c ? c.name : recipient} say or be about?`); }
    const when = (parseWhen(rest, ctx.off) || {}).date; const whenTxt = when ? fmtDT(when, ctx.off) : '';
    if (!subject) subject = cap(hint.replace(/^(?:saying|say|that|tell(?:ing)?\s+\w+|ask(?:ing)?\s+\w+\s+(?:to|for|if)?)\s*/i, '').split(/\s+/).slice(0, 7).join(' ')).replace(/[.,;:]+$/, '');
    const { steps } = await runPlan([
      { name: 'Resolve recipient', key: 'c', run: () => c || { name: recipient, email: recipient }, verify: s => !!s.c.email },
      { name: ctx.llm ? 'Compose draft (template + local model polish)' : 'Compose draft', key: 'body', run: async () => { const base = composeEmail(ctx, { to: c ? c.name : recipient, subject: cap(subject), hint, tone, when: whenTxt }); if (!ctx.llm) return base; try { return await polishEmail(ctx, base, c ? c.name : recipient); } catch { return base; } } },
      { name: 'Save to Drafts', key: 'm', run: s => newDraft(ctx, { to: s.c.email, toName: c ? c.name : '', subject: cap(subject), body: s.body }), verify: s => d.emails.some(x => x.id === s.m.id) },
    ]);
    const m = d.emails[d.emails.length - 1]; ctx.save();
    pending.set(ctx.uid, { kind: 'send_email', data: { id: m.id }, exp: Date.now() + 6e5 });
    return R(`${showDraft(m)}\n\nSay **"send it"** to send, or "make it more casual / shorter" to revise. I never send without your OK.`, { steps });
  }
  if (mode === 'reply') {
    const mm = t.match(/reply\s+(?:to\s+)?(?:(?:the\s+)?(?:e-?mail|mail|message)\s+(?:from\s+)?)?(.+?)?(?:\s+(?:saying|say|that|with|and say|and tell|asking|and ask)\s+(.+))?$/i);
    const who = (mm && mm[1] || '').replace(/^(?:the\s+)?(?:latest|last)\s*(?:e-?mail|mail)?$/i, '').trim();
    const hint = (mm && mm[2]) || '';
    const inbox = d.emails.filter(x => x.folder === 'inbox').sort((a, b) => b.date - a.date);
    let orig = (who && inbox.find(x => x.from.toLowerCase().includes(who.toLowerCase().replace(/['’]s$/, '')))) || (!who && inbox[0]);
    let hint2 = hint;
    if (!orig && who && !hint && !/^reply\s+to\b/i.test(t)) { orig = inbox[0]; hint2 = who; }
    if (!orig) return R(`I couldn't find an email from "${who}".`);
    const fn = firstName(orig.from), ot = (orig.subject + ' ' + orig.body).toLowerCase();
    const core = hint2 ? hintToSentence(hint2) : /meeting|call|invite|sync/.test(ot) ? "Thanks for the invite. I've noted it and will confirm shortly." : /\?|please|could you|can you/.test(ot) ? "Thanks for your note. I'll look into this and get back to you by end of day." : 'Thanks for letting me know. Noted.';
    const quoted = `\n\n> On ${fmtDT(orig.date, ctx.off)}, ${nameOf(orig.from)} wrote:\n` + orig.body.split('\n').slice(0, 6).map(l => '> ' + l).join('\n');
    const m = newDraft(ctx, { to: (orig.from.match(/<(.+)>/) || [, orig.from])[1], toName: nameOf(orig.from), subject: /^re:/i.test(orig.subject) ? orig.subject : 'Re: ' + orig.subject, body: `Hi ${fn},\n\n${core}\n\nBest regards,\n${ctx.user.name}${quoted}`, replyTo: orig.id });
    orig.read = true; ctx.save();
    pending.set(ctx.uid, { kind: 'send_email', data: { id: m.id }, exp: Date.now() + 6e5 });
    return R(`${showDraft(m)}\n\nSay **"send it"** to send, or tell me what to change.`, { steps: [{ name: 'Find original email', status: 'done', verified: true }, { name: 'Draft reply', status: 'done', verified: true }] });
  }
  return R('Not sure what to do with that email request.');
}

async function doSendEmail(ctx, mid) {
  const m = ctx.d.emails.find(x => x.id === mid && x.folder === 'drafts');
  if (!m) return R('That draft no longer exists.');
  const steps = [];
  let delivered = false, note = '';
  if (ctx.sendMail) {
    try { await ctx.sendMail({ to: m.to, subject: m.subject, body: m.body }); delivered = true; steps.push({ name: 'Send via your SMTP server', status: 'done', verified: true }); }
    catch (e) { steps.push({ name: 'Send via SMTP', status: 'failed', error: e.message }); note = `SMTP failed (${e.message}). I've kept it in Outbox instead.`; }
  }
  const failed = steps.some(x => x.status === 'failed');
  m.folder = failed ? 'outbox' : 'sent'; m.delivered = delivered; m.date = Date.now(); ctx.save();
  const actions = delivered || failed ? (failed ? [{ type: 'mailto', label: 'Open in mail app to send', url: `mailto:${encodeURIComponent(m.to)}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}` }] : []) : [{ type: 'mailto', label: 'Open in mail app to send', url: `mailto:${encodeURIComponent(m.to)}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}` }];
  return R(delivered ? `Sent to ${m.toName || m.to}. Moved to Sent.` : (failed ? `Not sent: ${note}` : 'Moved to Sent. No mail server is connected, so tap the button to deliver it from your mail app.'), { actions, steps });
}

async function skillMessage(ctx, text, mode) {
  need(ctx, 'messages');
  const d = ctx.d;
  if (mode === 'read') {
    const inc = d.messages.filter(m => m.dir === 'in').sort((a, b) => b.date - a.date);
    const unread = inc.filter(m => !m.read);
    const list = (/unread|new/i.test(text) ? unread : inc).slice(0, 8);
    list.forEach(m => (m.read = true)); ctx.save();
    return R(list.length ? `**${list.length} message${list.length > 1 ? 's' : ''}**\n${list.map(m => `• **${m.contact}** (${m.channel}, ${fmtDT(m.date, ctx.off)}): ${m.text}`).join('\n')}` : 'No new messages.');
  }
  let m = text.match(/^(?:please\s+)?(?:send\s+(?:an?\s+)?(?:(whatsapp|sms|text)\s+)?(?:message|text|msg|sms|whatsapp)\s+to|(message|text|msg|whatsapp|sms|dm|ping)(?:\s+on\s+(whatsapp|sms))?)\s+(.+?)\s*(?::|\bsaying\b|\bthat\b|\bto say\b|\band tell (?:him|her|them)\b|\bto tell (?:him|her|them)\b)\s*(.+)$/is);
  if (!m) {
    const f = text.match(/^(?:please\s+)?(?:send\s+(?:an?\s+)?(?:(whatsapp|sms|text)\s+)?(?:message|text|msg|sms|whatsapp)\s+to|(message|text|msg|whatsapp|sms|dm|ping))\s+(\S+(?:\s+\S+)*)$/i);
    if (f) {
      const words = f[3].split(/\s+/); let k = 1;
      for (let i = words.length - 1; i >= 1; i--) if (findContact(ctx, words.slice(0, i).join(' '))) { k = i; break; }
      if (words.length > k) m = [text, f[1], f[2], null, words.slice(0, k).join(' '), words.slice(k).join(' ')];
    }
  }
  if (!m) return R('Who should I message and what should it say? For example: "message Priya: I\'ll join in 5 minutes".');
  const channel = (m[1] || m[3] || (/whatsapp/i.test(text) ? 'whatsapp' : 'sms')).toLowerCase().replace('text', 'sms');
  const chan = ['whatsapp', 'sms'].includes(channel) ? channel : (/whatsapp/i.test(text) ? 'whatsapp' : 'sms');
  const c = findContact(ctx, m[4]);
  const msg = { id: id(), contact: c ? c.name : m[4].trim(), channel: chan, dir: 'out', text: sentence(m[5]), date: Date.now(), status: 'draft', read: true };
  d.messages.push(msg); ctx.save();
  pending.set(ctx.uid, { kind: 'send_message', data: { id: msg.id }, exp: Date.now() + 6e5 });
  const warn = c && c.phone ? '' : `\n(I have no phone number for ${msg.contact}. Add one in Contacts so I can open the chat.)`;
  return R(`**Message drafted** to ${msg.contact} via ${chan}:\n"${msg.text}"${warn}\n\nSay **"send it"** to confirm.`, { steps: [{ name: 'Resolve contact', status: c ? 'done' : 'unverified' }, { name: 'Create draft', status: 'done', verified: true }] });
}
function doSendMessage(ctx, mid) {
  const m = ctx.d.messages.find(x => x.id === mid); if (!m) return R('That message draft no longer exists.');
  const c = findContact(ctx, m.contact), phone = c && c.phone ? c.phone.replace(/[^\d+]/g, '') : '';
  m.status = 'sent'; m.date = Date.now(); ctx.save();
  const actions = phone ? [{ type: 'open', label: m.channel === 'whatsapp' ? 'Open WhatsApp to deliver' : 'Open SMS app to deliver', url: m.channel === 'whatsapp' ? `https://wa.me/${phone.replace('+', '')}?text=${encodeURIComponent(m.text)}` : `sms:${phone}?body=${encodeURIComponent(m.text)}` }] : [];
  return R(`Logged as sent to ${m.contact}. ${actions.length ? 'Tap the button to deliver it from your device.' : ''}`, { actions, steps: [{ name: 'Mark sent', status: 'done', verified: m.status === 'sent' }] });
}

async function skillCall(ctx, text, mode) {
  need(ctx, 'calls');
  const d = ctx.d;
  if (mode === 'log') {
    const list = d.calls.slice().sort((a, b) => b.date - a.date).slice(0, 8);
    if (/missed/i.test(text)) { const ms = list.filter(c => c.dir === 'missed'); ms.forEach(c => (c.seen = true)); ctx.save(); return R(ms.length ? `**Missed calls**\n${bullets(ms.map(c => `${c.contact} - ${fmtDT(c.date, ctx.off)}`))}` : 'No missed calls.'); }
    return R(list.length ? `**Recent calls**\n${bullets(list.map(c => `${c.dir === 'out' ? '↗' : c.dir === 'missed' ? '✖' : '↙'} ${c.contact} - ${fmtDT(c.date, ctx.off)}${c.status === 'scheduled' ? ' (scheduled)' : ''}`))}` : 'Your call log is empty.');
  }
  const who = text.replace(/^(?:please\s+)?(?:call|phone|dial|ring)\s+/i, '').replace(/\s+(?:now|please)$/i, '').trim();
  const c = findContact(ctx, who);
  const num = c ? c.phone : /^\+?[\d\s-]{6,}$/.test(who) ? who : '';
  const entry = { id: id(), contact: c ? c.name : who, dir: 'out', date: Date.now(), duration: 0, status: 'logged', note: '' };
  if (!num) return R(`I don't have a number for ${entry.contact}, so I haven't placed or logged a call. Add one in People → Contacts (or say "add contact ${entry.contact} phone +91…") and ask again.`);
  d.calls.push(entry); ctx.save();
  return R(`Ready to call **${entry.contact}** (${num}). Tap the button; your phone or computer's calling app will place the call.`, { actions: [{ type: 'tel', label: `Call ${entry.contact}`, url: 'tel:' + num.replace(/[^\d+]/g, '') }], steps: [{ name: 'Look up number', status: 'done', verified: true }, { name: 'Log call', status: 'done', verified: true }] });
}

function skillContact(ctx, text) {
  const d = ctx.d; let m;
  if ((m = text.match(/^(?:add|save|create|new)\s+(?:a\s+)?(?:new\s+)?contact\s+(?:called\s+|named\s+)?(.+)$/i))) {
    let s = m[1]; const email = (s.match(/\S+@\S+\.\S+/) || [''])[0]; const phone = (s.match(/\+?\d[\d\s-]{6,}\d/) || [''])[0].trim();
    const name = s.replace(email, '').replace(phone, '').replace(/\b(?:phone|number|email|mail|is|with|and|at)\b/gi, ' ').replace(/[,:]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!name) return R('What is the contact\'s name?');
    const ex = d.contacts.find(c => c.name.toLowerCase() === name.toLowerCase());
    if (ex) { if (email) ex.email = email; if (phone) ex.phone = phone; ctx.save(); return R(`Updated ${ex.name}.`); }
    d.contacts.push({ id: id(), name: N.titleCase(name), phone, email, notes: '' }); ctx.save();
    return R(`Saved contact **${N.titleCase(name)}**${phone ? ' ' + phone : ''}${email ? ' ' + email : ''}.`, { steps: [{ name: 'Save contact', status: 'done', verified: true }] });
  }
  m = text.match(/(?:what(?:'s| is)|give me|find|show)\s+(.+?)(?:'s|s)?\s+(number|phone|email|e-?mail|contact)/i);
  const c = m && findContact(ctx, m[1]);
  if (!c) return R(m ? `I don't have a contact called "${m[1]}".` : 'Tell me which contact.');
  return R(`**${c.name}**\nPhone: ${c.phone || '-'}\nEmail: ${c.email || '-'}${c.notes ? '\nNotes: ' + c.notes : ''}`);
}

// --- tasks / reminders / events ---
function parseTaskText(ctx, s) {
  let priority = 'normal';
  if (/\b(high[- ]priority|urgent|important|asap|critical)\b/i.test(s)) priority = 'high'; else if (/\blow[- ]priority\b/i.test(s)) priority = 'low';
  s = s.replace(/\b(?:with |as |a )?(?:high|low|normal|medium)[- ]priority\b/ig, '').replace(/\b(?:it'?s |this is )?(?:urgent|asap)\b/ig, '').trim();
  const w = parseWhen(s, ctx.off, { defaultHour: 18 });
  let title = (w ? w.rest : s).replace(/^(?:to|that|for|called|named)\s+/i, '').replace(/[.,;]+$/, '').trim();
  return { title: cap(title), due: w ? w.date.getTime() : null, priority, hasTime: w ? w.hasTime : false };
}
function fmtTask(ctx, t) { return `${t.done ? '✓ ' : ''}${t.priority === 'high' ? '★ ' : ''}${t.title}${t.due ? ' (' + fmtDT(t.due, ctx.off) + ')' : ''}`; }
async function skillTask(ctx, text, mode) {
  need(ctx, 'tasks'); const d = ctx.d; let m;
  if (mode === 'add') {
    const body = text.replace(/^(?:please\s+)?(?:hey sam,?\s*)?(?:add|create|new|put|make|set)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:task|to-?do|todo)\s*(?:to\s+|for\s+|called\s+|named\s+|:)?\s*/i, '').replace(/^(?:todo|task)\s*:\s*/i, '').replace(/^(?:i\s+(?:need|have|got)\s+to)\s+/i, '').replace(/\s+(?:to|on|in)\s+(?:my\s+)?(?:task|to-?do)s?(?:\s+list)?$/i, '');
    const p = parseTaskText(ctx, body);
    if (!p.title) return R('What is the task?');
    const dup = d.tasks.find(t => !t.done && t.title.toLowerCase() === p.title.toLowerCase());
    if (dup) return R(`"${dup.title}" is already on your list.`);
    const t = { id: id(), title: p.title, due: p.due, priority: p.priority, done: false, created: Date.now() };
    const { steps } = await runPlan([{ name: 'Create task', run: () => d.tasks.push(t), verify: () => d.tasks.some(x => x.id === t.id) }]); ctx.save();
    return R(`Added task: **${t.title}**${t.due ? ' - due ' + fmtDT(t.due, ctx.off) : ''}${t.priority !== 'normal' ? ' (' + t.priority + ' priority)' : ''}.`, { steps });
  }
  if (mode === 'list') {
    const [s, e] = dayRange(0, 1, ctx.off);
    let list = d.tasks.filter(t => /completed|done/i.test(text) ? t.done : !t.done);
    if (/today/i.test(text)) list = list.filter(t => t.due && t.due < e);
    list.sort((a, b) => (a.due || 9e15) - (b.due || 9e15));
    if (!list.length) return R(/completed|done/i.test(text) ? 'No completed tasks yet.' : "You're all caught up. No open tasks.");
    const over = list.filter(t => t.due && t.due < s), td = list.filter(t => t.due && t.due >= s && t.due < e), up = list.filter(t => t.due && t.due >= e), nd = list.filter(t => !t.due);
    const g = (title, a) => a.length ? `**${title}**\n${bullets(a.map(t => fmtTask(ctx, t)))}` : '';
    return R([g('Overdue', over), g('Today', td), g('Upcoming', up), g('No date', nd)].filter(Boolean).join('\n\n') || bullets(list.map(t => fmtTask(ctx, t))));
  }
  if (mode === 'complete') {
    const q = text.replace(/^(?:please\s+)?(?:mark|set|tick|check off|complete|finish|done with|finished with|i(?:'ve| have)? (?:finished|completed|done))\s+(?:the\s+)?(?:task\s+)?/i, '').replace(/\s+(?:as\s+)?(?:done|complete|completed|finished)$/i, '').trim();
    const t = fuzzy(d.tasks.filter(x => !x.done), q, 'title');
    if (!t) return R(`I couldn't find an open task matching "${q}".`);
    t.done = true; t.doneAt = Date.now(); ctx.save();
    return R(`Marked done: **${t.title}**. ${d.tasks.filter(x => !x.done).length} open task${d.tasks.filter(x => !x.done).length === 1 ? '' : 's'} left.`, { steps: [{ name: 'Update task', status: 'done', verified: t.done }] });
  }
  if (mode === 'delete') {
    const q = text.replace(/^(?:please\s+)?(?:delete|remove|cancel|drop)\s+(?:the\s+)?(?:task\s+)?/i, '').trim();
    const t = fuzzy(d.tasks, q, 'title'); if (!t) return R(`No task matches "${q}".`);
    d.tasks.splice(d.tasks.indexOf(t), 1); ctx.save(); return R(`Deleted task: ${t.title}.`, { steps: [{ name: 'Delete task', status: 'done', verified: !d.tasks.includes(t) }] });
  }
  return R('Unclear task request.');
}
function createReminder(ctx, textBody, when) {
  const r = { id: id(), text: cap(textBody.replace(/^(?:to|about|that)\s+/i, '').replace(/[.,;]+$/, '').trim()) || 'Reminder', at: when.getTime(), fired: false };
  ctx.d.reminders.push(r); ctx.save();
  const soon = r.at - Date.now(), whenTxt = soon < 180000 ? `in ${Math.max(1, Math.round(soon / 1000))} seconds` : fmtDT(r.at, ctx.off);
  return R(`${/^alarm$/i.test(r.text) ? 'Alarm set: **Alarm**' : "Okay, I'll remind you to **" + r.text + '**'} ${whenTxt}.`, { steps: [{ name: 'Parse time', status: 'done', verified: true }, { name: 'Create reminder', status: 'done', verified: ctx.d.reminders.includes(r) }] });
}
async function skillReminder(ctx, text, mode) {
  need(ctx, 'tasks'); const d = ctx.d; let m;
  if (mode === 'list') { const l = d.reminders.filter(r => !r.fired).sort((a, b) => a.at - b.at); return R(l.length ? `**Upcoming reminders**\n${bullets(l.map(r => `${r.text} - ${fmtDT(r.at, ctx.off)}`))}` : 'No upcoming reminders.'); }
  if (mode === 'cancel') { const q = text.replace(/^(?:please\s+)?(?:cancel|delete|remove)\s+(?:the\s+)?(?:reminder|alarm)\s*(?:to|about|for)?\s*/i, ''); const r = fuzzy(d.reminders.filter(x => !x.fired), q, 'text'); if (!r) return R(`No reminder matches "${q}".`); d.reminders.splice(d.reminders.indexOf(r), 1); ctx.save(); return R(`Cancelled reminder: ${r.text}.`); }
  if (mode === 'timer') { const w = parseWhen('in ' + text.replace(/^.*?timer\s+(?:for\s+)?/i, ''), ctx.off); if (!w) return R('For how long? e.g. "set a timer for 10 minutes".'); return createReminder(ctx, 'Timer finished', w.date); }
  const body = text.replace(/^(?:please\s+)?(?:hey sam,?\s*)?(?:set\s+(?:a\s+)?reminder\s+(?:to|for|about)?|set\s+(?:an?\s+)?alarm\s*(?:for|at)?|remind me|reminder)\s*/i, '');
  const w = parseWhen(body, ctx.off, { defaultHour: 9 });
  if (!w) { pending.set(ctx.uid, { kind: 'reminder_when', data: { text: body }, exp: Date.now() + 3e5 }); return R(`When should I remind you${body ? ' to ' + body : ''}? (e.g. "6 pm", "tomorrow morning", "in 2 hours")`); }
  return createReminder(ctx, /\balarm\b/i.test(text) ? 'Alarm' : w.rest, w.date);
}
async function skillEvent(ctx, text, mode) {
  need(ctx, 'tasks'); const d = ctx.d;
  if (mode === 'list') {
    let plus = 0, n = 1, label = 'today'; if (/tomorrow/i.test(text)) { plus = 1; label = 'tomorrow'; } else if (/week/i.test(text)) { n = 7; label = 'this week'; }
    const [s, e] = dayRange(plus, n, ctx.off); const l = d.events.filter(x => x.start >= s && x.start < e).sort((a, b) => a.start - b.start);
    return R(l.length ? `**Calendar ${label}**\n${bullets(l.map(x => `${n > 1 ? fmtDate(x.start, ctx.off) + ' ' : ''}${fmtTime(x.start, ctx.off)}-${fmtTime(x.end, ctx.off)} ${x.title}${x.location ? ' @ ' + x.location : ''}`))}` : `Nothing on your calendar ${label}.`);
  }
  let body = text.replace(/^(?:please\s+)?(?:hey sam,?\s*)?(?:schedule|add|book|set up|create|put|arrange)\s+(?:in\s+)?(?:a\s+|an\s+|my\s+|the\s+)?(?:new\s+)?/i, '').replace(/\s+(?:on|in|to)\s+(?:my\s+)?calendar\b/i, '');
  let dur = 60; const dm = body.match(/\bfor\s+(\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?)\b/i);
  if (dm) { dur = /^h/i.test(dm[2]) ? +dm[1] * 60 : +dm[1]; body = body.replace(dm[0], ' '); }
  const lm = body.match(/\b(?:at|in)\s+(?:the\s+)?([A-Z][\w ]{2,30}?)(?=\s+(?:on|at|tomorrow|today|for)\b|$)/); let loc = '';
  if (lm && !/^\d/.test(lm[1])) { loc = lm[1].trim(); body = body.replace(lm[0], ' '); }
  const w = parseWhen(body, ctx.off, { defaultHour: 10 });
  if (!w) { pending.set(ctx.uid, { kind: 'event_when', data: { text: body, dur, loc }, exp: Date.now() + 3e5 }); return R('When should it be? (e.g. "tomorrow at 3 pm")'); }
  return createEvent(ctx, w.rest, w.date, dur, loc);
}
function createEvent(ctx, title, date, dur, loc) {
  const d = ctx.d;
  title = cap(title.replace(/^(?:event\s+(?!with\b)|a\s+|an\s+|the\s+)/i, '').replace(/^(?:a|an|the)\s+/i, '').trim()) || 'Meeting';
  const ev = { id: id(), title, start: date.getTime(), end: date.getTime() + dur * 60000, location: loc, type: /call/i.test(title) ? 'call' : /meeting|sync|interview/i.test(title) ? 'meeting' : 'event' };
  const clash = d.events.find(x => x.start < ev.end && x.end > ev.start);
  d.events.push(ev); ctx.save();
  return R(`Scheduled **${ev.title}** ${fmtDT(ev.start, ctx.off)}-${fmtTime(ev.end, ctx.off)}${loc ? ' @ ' + loc : ''}.${clash ? `\n⚠ Heads-up: this overlaps with "${clash.title}" (${fmtTime(clash.start, ctx.off)}).` : ''}`, { steps: [{ name: 'Check conflicts', status: 'done', verified: true }, { name: 'Create event', status: 'done', verified: d.events.includes(ev) }] });
}

// --- notes / memory ---
async function skillNote(ctx, text, mode) {
  need(ctx, 'notes'); const d = ctx.d;
  if (mode === 'add') {
    const body = text.replace(/^(?:please\s+)?(?:hey sam,?\s*)?(?:take|make|add|create|write|jot)?\s*(?:down\s+)?(?:a\s+)?(?:quick\s+)?note(?:\s+this)?(?:\s+down)?(?:\s+to self)?\s*(?:that|:|-)?\s*/i, '').trim();
    if (!body) return R('What should the note say?');
    const n = { id: id(), title: cap(body.split(/\s+/).slice(0, 6).join(' ')), body, created: Date.now() }; d.notes.push(n); ctx.save();
    return R(`Noted: "${body}"`, { steps: [{ name: 'Save note', status: 'done', verified: d.notes.includes(n) }] });
  }
  if (mode === 'search') {
    const q = text.replace(/^.*?(?:notes?|about|for)\s+(?:for|about|on)?\s*/i, '').trim() || text;
    const idx = new BM25(d.notes.map(n => ({ id: n.id, text: n.title + ' ' + n.body }))); const hits = idx.search(q, 5);
    return R(hits.length ? `**Notes matching "${q}"**\n${bullets(hits.map(h => d.notes.find(n => n.id === h.doc.id).body.slice(0, 140)))}` : `No notes match "${q}".`);
  }
  if (mode === 'summary') { const l = d.notes.slice(-6); return R(l.length ? `**Your latest notes**\n${bullets(l.map(n => n.body.slice(0, 120)))}` : 'You have no notes yet.'); }
  const l = d.notes.slice().sort((a, b) => b.created - a.created).slice(0, 8); return R(l.length ? `**Notes**\n${bullets(l.map(n => `${n.body.slice(0, 140)} (${fmtDT(n.created, ctx.off)})`))}` : 'You have no notes yet.');
}
async function skillMemory(ctx, text, mode) {
  need(ctx, 'notes'); const d = ctx.d;
  if (mode === 'save') {
    const fact = text.replace(/^(?:please\s+)?(?:hey sam,?\s*)?remember(?:\s+that)?\s*/i, '').trim();
    if (!fact) return R('What should I remember?');
    if (SENSITIVE.test(fact)) return R("I won't store passwords, PINs, card numbers or similar secrets in memory. Please keep those in a password manager. I can remember something else about it, for example where you keep it.");
    if (d.memory.some(x => x.text.toLowerCase() === fact.toLowerCase())) return R('I already have that.');
    const mm = { id: id(), text: fact.replace(/^my\b/i, 'Your').replace(/^i\b/i, 'You'), raw: fact, created: Date.now(), source: 'you asked me to' }; d.memory.push(mm); ctx.save();
    return R(`Got it. I'll remember: "${fact}". (Say "forget ${fact.split(/\s+/).slice(0, 3).join(' ')}" to remove it.)`, { steps: [{ name: 'Save to memory', status: 'done', verified: d.memory.includes(mm) }] });
  }
  if (mode === 'list') return R(d.memory.length ? `**What I remember (all approved by you)**\n${bullets(d.memory.map(x => x.raw))}` : "I haven't been asked to remember anything yet. Say \"remember that ...\" and I will.");
  if (mode === 'forget') {
    const q = text.replace(/^(?:please\s+)?forget\s+(?:that\s+|about\s+)?/i, '').trim();
    if (/^(everything|all)$/i.test(q)) { pending.set(ctx.uid, { kind: 'wipe_memory', data: {}, exp: Date.now() + 6e4 }); return R(`This erases all ${d.memory.length} remembered items. Say "yes" to confirm.`); }
    const mm = fuzzy(d.memory.map(x => ({ ...x, k: x.raw })), q, 'k'); if (!mm) return R(`I don't have anything about "${q}".`);
    d.memory.splice(d.memory.findIndex(x => x.id === mm.id), 1); ctx.save(); return R(`Forgotten: "${mm.raw}".`, { steps: [{ name: 'Remove memory', status: 'done', verified: !d.memory.some(x => x.id === mm.id) }] });
  }
  return R('');
}
function recallMemory(ctx, q) {
  const qt = tok(q).filter(t => t.length > 1); if (!qt.length || !ctx.d.memory.length) return null;
  const scored = ctx.d.memory.map(m => { const mt = new Set(tok(m.raw)); const hit = qt.filter(t => mt.has(t)).length; return { m, sc: hit / qt.length, hit }; }).filter(x => x.hit >= 1 && x.sc >= 0.5).sort((a, b) => b.sc - a.sc);
  return scored.length ? scored.slice(0, 2).map(x => x.m.raw) : null;
}

// --- automation ---
async function skillAutomation(ctx, text, kind, m) {
  if (kind === 'open') {
    const target = m[1].trim().replace(/[.!]+$/, '');
    const url = Tl.resolveSite(target) || 'https://duckduckgo.com/?q=' + encodeURIComponent(target);
    return R(`Opening **${target}**. If nothing opened, use the button (your browser may block pop-ups).`, { actions: [{ type: 'open', label: 'Open ' + target, url, auto: true }], steps: [{ name: 'Resolve site', status: 'done', verified: true }] });
  }
  if (kind === 'search') {
    const q = m[1].trim(); const link = 'https://duckduckgo.com/?q=' + encodeURIComponent(q);
    let extra = '', srcActions = []; const steps = [{ name: 'Build search link', status: 'done', verified: true }];
    if (ctx.perms.web) { const w = await webAnswer(ctx, q, q); if (w) { extra = '\n\n' + w.reply; srcActions = w.actions || []; steps.push(...w.steps); } else steps.push({ name: 'Read the web', status: 'failed', error: 'nothing found or offline' }); }
    return R(`Here's a search for **${q}**.${extra}`, { actions: [{ type: 'open', label: 'Search the web', url: link }, ...srcActions], steps });
  }
  if (kind === 'fetch') {
    need(ctx, 'web'); const url = m[1].replace(/[),.;]+$/, '');
    const { steps, shared } = await runPlan([
      { name: 'Fetch page (SSRF-guarded)', key: 'page', run: () => Tl.safeFetch(url), critical: true },
      { name: 'Extract text', key: 'txt', run: s => Tl.htmlToText(s.page.text), verify: s => s.txt.text.length > 20 },
    ]);
    if (!shared.txt) return R(`I couldn't read ${url}: ${steps.find(s => s.error)?.error || 'unknown error'}.`, { steps });
    return R(`**${shared.txt.title || url}**\n${summarize(shared.txt.text.slice(0, 20000), 4)}\n\nSource: ${shared.page.url}`, { steps });
  }
  if (kind === 'file_create') {
    need(ctx, 'files'); const name = m[1], content = m[2] || '';
    const { steps } = await runPlan([{ name: 'Write file', run: () => Tl.files.write(ctx.root, ctx.uid, name, content), verify: () => Tl.files.read(ctx.root, ctx.uid, name) === content }]);
    return R(steps[0].status === 'failed' ? `Couldn't create ${name}: ${steps[0].error}` : `Created **${name}** in your workspace (${content.length} characters).`, { steps });
  }
  if (kind === 'file_append') { need(ctx, 'files'); Tl.files.write(ctx.root, ctx.uid, m[2], '\n' + m[1], true); return R(`Appended to **${m[2]}**.`, { steps: [{ name: 'Append', status: 'done', verified: true }] }); }
  if (kind === 'file_list') { need(ctx, 'files'); const l = Tl.files.list(ctx.root, ctx.uid); return R(l.length ? `**Workspace files**\n${bullets(l.map(f => `${f.name} (${f.size} B)`))}` : 'Your workspace is empty.'); }
  if (kind === 'file_read') { need(ctx, 'files'); try { const c = Tl.files.read(ctx.root, ctx.uid, m[1]); return R(`**${m[1]}**\n\n${c.slice(0, 3000)}${c.length > 3000 ? '\n…' : ''}`); } catch (e) { return R(`Couldn't read ${m[1]}: ${e.message}.`); } }
  if (kind === 'file_delete') { need(ctx, 'files'); if (!Tl.files.exists(ctx.root, ctx.uid, m[1])) return R(`There is no file called ${m[1]}.`); pending.set(ctx.uid, { kind: 'delete_file', data: { name: m[1] }, exp: Date.now() + 6e4 }); return R(`Delete **${m[1]}** permanently? Say "yes" to confirm.`); }
  if (kind === 'routine_create') {
    need(ctx, 'routines'); const name = m[1].trim().toLowerCase().replace(/\s+routine$/, ''); const steps = m[2].split(/\s*(?:;|\bthen\b)\s*/i).map(s => s.trim()).filter(Boolean);
    const ex = ctx.d.routines.find(r => r.name === name); if (ex) ex.steps = steps; else ctx.d.routines.push({ id: id(), name, steps }); ctx.save();
    return R(`Saved routine **${name}** with ${steps.length} step${steps.length > 1 ? 's' : ''}:\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\nRun it any time with "run ${name} routine".`);
  }
  if (kind === 'routine_list') { need(ctx, 'routines'); return R(ctx.d.routines.length ? `**Routines**\n${ctx.d.routines.map(r => `• **${r.name}**: ${r.steps.join(' → ')}`).join('\n')}` : 'No routines yet. Try: "create routine wrapup: show my tasks; summarize tomorrow".'); }
  if (kind === 'routine_run') {
    need(ctx, 'routines'); const r = m; if (ctx.depth >= 2) return R('Routines cannot call other routines more than 2 levels deep.');
    const outs = [], allSteps = [], actions = [];
    for (const s of r.steps) { const o = await handle({ ...ctx, depth: ctx.depth + 1 }, s, true); outs.push(`**▸ ${s}**\n${o.reply}`); allSteps.push(...(o.steps || [])); actions.push(...(o.actions || [])); }
    return R(`**Routine "${r.name}" finished (${r.steps.length} steps)**\n\n${outs.join('\n\n')}`, { steps: allSteps, actions, speech: undefined });
  }
  return R('');
}

// --- automatic web research (only when the user has allowed web access) ---
const hostName = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'source'; } };
async function webNews(ctx, question) {
  let h; try { h = await Web.headlines(question); } catch { return null; }
  if (!h) return null;
  const topic = h.topic;
  // read the top pages too, so the answer has real content (figures, reasons), not just titles
  let deep = null; try { deep = await Web.research(topic, { pages: 3, max: 8 }); } catch { /* headlines only */ }
  const stories = (h.stories || []).slice(0, 14);
  const facts = [...stories.map(x => `- ${x.text} (${x.host})`), ...h.items.map(x => `${Web.decode(x.title)}. ${Web.decode(x.snippet || '')} (${x.host})`), ...(deep ? deep.passages.map(x => Web.decode(x.text)) : [])].join('\n').slice(0, 5500);
  const lines = h.items.map(x => `**${x.title}**${x.snippet ? '\n' + x.snippet.slice(0, 220) : ''}`);
  const actions = [];
  const steps = [{ name: 'Search recent news', status: 'done', verified: true }];
  const today = new Date().toDateString();
  if (ctx.llm) {
    try {
      const a = await ctx.llm([{ role: 'system', content: `You are SamAI, a clear and complete assistant. Today is ${today}. Using ONLY the web excerpts provided, answer the user's question. ${WEB_STYLE} Cover every important development in the excerpts, grouped by theme.` }, { role: 'user', content: `Question: ${question}\n\nWeb excerpts:\n"""\n${facts}\n"""` }]);
      if (a && a.trim().length > 80 && !UNHELPFUL.test(a.slice(0, 200))) return R(`${tidyWeb(a)}${FROM_WEB}`, { steps, actions });
    } catch { /* fall back to the extractive summary */ }
  }
  if (stories.length >= 3) {
    const seenS = new Set(), pts = []; for (const x of stories) { const tx = Web.trimStory(x.text); if (!tx) continue; const key = tx.toLowerCase().slice(0, 40); if (seenS.has(key)) continue; seenS.add(key); pts.push(`- ${tx}`); if (pts.length >= 10) break; }
    const t = (topic === 'the world' ? 'world' : topic).replace(/\b[a-z]/g, c => c.toUpperCase());
    if (pts.length >= 3) return R(`**Top stories – ${t}**\n\n${pts.join('\n')}${FROM_WEB}`, { steps, actions });
  }
  const sum = composeSummary(topic, h.items.map(x => ({ ...x, snippet: Web.decode(x.snippet || '') })), deep ? deep.passages : []);
  return R(`${sum || `**Latest on ${topic}**\n\n${lines.join('\n\n')}`}${FROM_WEB}`, { steps, actions });
}
// Clear, complete summary without a model: direct answer, key points, sources. Drops duplicates and page junk.
function composeSummary(topic, items, passages) {
  const junk = /cookie|subscribe|sign up|log ?in|advertis|privacy policy|all rights reserved|click here|read more|share this|follow us|\bmenu\b/i;
  const seen = [], pool = [...passages.map(x => ({ t: x.text, host: hostName(x.url) })), ...items.filter(x => x.snippet).map(x => ({ t: x.snippet, host: x.host }))]
    .map(x => ({ ...x, t: Web.tidyText(x.t.replace(/\s+/g, ' ').replace(/^[›>»\-•\s]+/, '')) }))
    .filter(x => x.t.length > 40 && x.t.length < 420 && !junk.test(x.t) && !Web.isJunk(x.t) && !/\?\s*$/.test(x.t));
  const tokens = t => new Set(t.toLowerCase().match(/[a-z0-9$%.]{3,}/g) || []);
  const picked = [];
  for (const x of pool.sort((a, b) => (/\d/.test(b.t) ? 1 : 0) - (/\d/.test(a.t) ? 1 : 0))) {
    const tk = tokens(x.t); if (seen.some(o => { let c = 0; for (const w of tk) if (o.has(w)) c++; return c / Math.max(1, Math.min(tk.size, o.size)) > 0.6; })) continue;
    seen.push(tk); picked.push(x); if (picked.length >= 5) break;
  }
  if (!picked.length) return null;
  const [lead, ...rest] = picked;
  const hosts = [...new Set([...picked.map(x => x.host), ...items.map(x => x.host)])].filter(Boolean).slice(0, 5);
  return `**${topic ? topic.toUpperCase() === topic || /^[a-z0-9]{3,10}$/i.test(topic) ? topic.toUpperCase() : topic[0].toUpperCase() + topic.slice(1) : 'Summary'} – latest**\n${lead.t}${rest.length ? '\n\n' + rest.map(x => '- ' + x.t).join('\n') : ''}`;
}
const UNHELPFUL = /\b(could not find|couldn't find|cannot find|can't find|not (?:mentioned|provided|available|stated)|no (?:information|mention|details)|does not (?:contain|mention|provide)|unable to (?:find|answer))\b/i;
const EXPLAIN = /\b(?:explain|describe|tell me about|overview|status|situation|history|background|what is|what are|who is|who was|how does|how do|why)\b/i;
async function explainFromWiki(ctx, question, topic) {
  let a; try { a = await Web.article(Web.cleanQuery(topic)); } catch { return null; }
  if (!a || a.intro.length < 120) return null;
  const sents = t => (Web.tidyText(t).match(/[^.!?]+[.!?]+(?=\s|$)/g) || [t]).map(x => x.trim()).filter(x => x.length > 30);
  // keep prose sections; drop bare lists (job titles, skills), link lists and housekeeping sections
  const prose = x => { const ls = x.text.split('\n').map(l => l.trim()).filter(Boolean); return ls.length && ls.reduce((n, l) => n + l.length, 0) / ls.length >= 45 && x.text.length >= 120 && !/^(?:recent developments?|see also|gallery|notable|list of|references|external)/i.test(x.title); };
  const qt = new Set((question.toLowerCase().match(/[a-z]{4,}/g) || []));
  const scored = a.sections.filter(prose).map(x => ({ x, sc: (x.title.toLowerCase().match(/[a-z]{4,}/g) || []).filter(w => qt.has(w) || [...qt].some(q => q.startsWith(w.slice(0, 5)))).length * 3 + (x.text.toLowerCase().match(/[a-z]{4,}/g) || []).filter(w => qt.has(w)).length / 40 })).sort((p, q) => q.sc - p.sc).slice(0, 4);
  const order = new Map(a.sections.map((x, i) => [x, i])); scored.sort((p, q) => order.get(p.x) - order.get(q.x));
  const introTxt = sents(a.intro).slice(0, 4).join(' ');
  const body = scored.map(({ x }) => `**${x.title}**\n${sents(x.text).slice(0, 3).map(z => '- ' + z).join('\n')}`).join('\n\n');
  const actions = [];
  const steps = [{ name: 'Read the encyclopedia article', status: 'done', verified: true }];
  let recent = ''; try { const r = await Web.research(Web.cleanQuery(topic) + ' news', { pages: 2, max: 6 }); if (r) { const c = composeSummary('', [], r.passages); if (c) recent = '\n\n**Recent developments**\n' + (c.split('\n').slice(1).filter(l => l.trim() && !/^\*\*/.test(l)).map(l => l.startsWith('- ') ? l : '- ' + l).slice(0, 4).join('\n')); } } catch { /* optional */ }
  if (ctx.llm) {
    try {
      const out = await ctx.llm([{ role: 'system', content: `You are SamAI. Today is ${new Date().toDateString()}. Using ONLY the material provided, answer the user's question in detail. ${WEB_STYLE} Cover all the important facts (names, dates, figures, institutions).` }, { role: 'user', content: `Question: ${question}\n\nOverview: ${introTxt}\n\n${scored.map(({ x }) => x.title + ': ' + x.text.slice(0, 900)).join('\n\n')}${recent}` }]);
      if (out && out.trim().length > 200) return R(`${tidyWeb(out)}${FROM_WEB}`, { steps, actions });
    } catch { /* extractive version below */ }
  }
  return R(`**${a.title}**\n${introTxt}\n\n${body}${recent}${FROM_WEB}`, { steps, actions });
}
// Live price block (gold, crypto, currency) first, then the usual researched answer under it.
async function webAnswer(ctx, question, topic) {
  let lq = null; try { lq = await Live.quote(question); } catch { /* none */ }
  // with a live price on top, the researched part explains what is moving it, instead of repeating price pages
  const base = lq && lq.topic ? await webAnswerCore(ctx, lq.topic, lq.topic) : await webAnswerCore(ctx, question, topic);
  if (!lq) return base;
  if (!base) return R(`${lq.text}${FROM_WEB}`, { steps: [{ name: 'Check live prices', status: 'done', verified: true }], actions: [] });
  let body = base.reply.endsWith(FROM_WEB) ? base.reply.slice(0, -FROM_WEB.length) : base.reply;
  body = body.replace(/^\*\*[^\n]*– latest\*\*\n/, '');
  return { ...base, reply: `${lq.text}\n\n**What is behind it**\n${body}${FROM_WEB}` };
}
async function webAnswerCore(ctx, question, topic) {
  if (Web.isNews(question)) { const n = await webNews(ctx, question); if (n) return n; }
  if (EXPLAIN.test(question) && String(topic).length > 3 && !(Web.isNews(question) && !Web.newsTopic(question))) { const e = await explainFromWiki(ctx, question, topic); if (e) return e; }
  let r; try { r = await Web.research(Web.cleanQuery(topic), { pages: ctx.llm ? 4 : 3, max: ctx.llm ? (LlmCfg.HOSTED ? 14 : 10) : 8 }); } catch { return null; }
  if (!r) return null;
  const steps = [{ name: 'Search the web', status: 'done', verified: true }, { name: 'Read the top pages', status: 'done', verified: true }, { name: 'Pick the passages that answer the question', status: 'done', verified: true }];
  const actions = [];
  if (ctx.llm) {
    try { const bg = (() => { try { const k = K.lookup(Web.cleanQuery(question)); return k && !k.partial ? `Background notes: ${k.title}. ${k.answer}\n---\n` : ''; } catch { return ''; } })(); const a = await askLLM(ctx, Web.cleanQuery(question), bg + r.passages.map(x => x.text).join('\n---\n'), 'web'); if (!UNHELPFUL.test(a) || a.length > 400) { steps.push({ name: 'Write the answer with your local model', status: 'done' }); return R(`${tidyWeb(a)}${FROM_WEB}`, { steps, actions }); } } catch { /* use the extractive answer */ }
  }
  const sm = composeSummary('', [], r.passages);
  return R(`${sm ? sm.replace(/^\*\*Summary – latest\*\*\n/, '') : r.passages.slice(0, 3).map(x => x.text).join(' ')}${FROM_WEB}`, { steps, actions });
}


// --- calendar helpers & extra skills ---
const startOfDay = (ts, off) => { const L = new Date(ts - off * 60000); return Date.UTC(L.getUTCFullYear(), L.getUTCMonth(), L.getUTCDate()) + off * 60000; };
const PARTS = { morning: [6, 12], afternoon: [12, 17], evening: [17, 22], night: [20, 24] };
const relIn = ms => { const m = Math.round(ms / 60000); if (m < 1) return 'now'; if (m < 60) return `in ${m} min`; if (m < 1440) return `in ${Math.floor(m / 60)}h${m % 60 ? ' ' + (m % 60) + 'm' : ''}`; const dd = Math.round(m / 1440); return `in ${dd} day${dd === 1 ? '' : 's'}`; };
const findEvent = (ctx, q) => {
  q = String(q || '').toLowerCase().replace(/^(?:the|my)\s+/, '').replace(/\s+(?:meeting|event|appointment)$/, '').trim();
  const now = Date.now(), up = (ctx.d.events || []).slice().sort((a, b) => a.start - b.start);
  const pool = up.filter(e => e.end > now - 864e5);
  if (!q) return pool.find(e => e.end > now) || null;
  const hit = e => { const t = e.title.toLowerCase(); return t.includes(q) || (q.length > 3 && q.includes(t)); };
  return pool.find(e => hit(e) && e.end > now) || pool.find(hit) || null;
};
const HOLIDAYS = [[/christmas/i, 11, 25, 'Christmas'], [/new year/i, 0, 1, "New Year's Day"], [/halloween/i, 9, 31, 'Halloween'], [/valentine/i, 1, 14, "Valentine's Day"], [/republic day/i, 0, 26, 'Republic Day'], [/independence day/i, 7, 15, 'Independence Day'], [/gandhi jayanti/i, 9, 2, 'Gandhi Jayanti']];
function skillCalendarExtra(ctx, text, route, m) {
  need(ctx, 'tasks'); const d = ctx.d, now = Date.now();
  if (route === 'event_free') {
    const w = parseWhen(text, ctx.off, { defaultHour: 0, noPmGuess: true });
    const base = startOfDay(w ? w.date.getTime() : now, ctx.off); let a = base, b = base + 864e5, part = '';
    const pm = text.match(/\b(morning|afternoon|evening|night)\b/i); if (pm) { part = pm[1].toLowerCase(); [a, b] = PARTS[part].map(h => base + h * 36e5); }
    const label = `${startOfDay(now, ctx.off) === base ? 'today' : startOfDay(now + 864e5, ctx.off) === base ? 'tomorrow' : fmtDate(base + 36e5, ctx.off)}${part ? ' ' + part : ''}`;
    const evs = d.events.filter(x => x.start < b && x.end > a).sort((x, y) => x.start - y.start);
    const due = d.tasks.filter(t => !t.done && t.due && t.due >= a && t.due < b).length;
    return R(evs.length ? `You're **busy** ${label}:\n${bullets(evs.map(x => `${fmtTime(x.start, ctx.off)}-${fmtTime(x.end, ctx.off)} ${x.title}${x.location ? ' @ ' + x.location : ''}`))}${due ? `\n${due} task${due > 1 ? 's are' : ' is'} also due.` : ''}` : `You're **free** ${label}. Nothing is scheduled${due ? `, though ${due} task${due > 1 ? 's are' : ' is'} due` : ''}.`, { steps: [{ name: 'Check calendar', status: 'done', verified: true }] });
  }
  if (route === 'event_next') {
    const e = d.events.filter(x => x.end > now).sort((x, y) => x.start - y.start)[0];
    return R(e ? `Your next event is **${e.title}**, ${fmtDT(e.start, ctx.off)}-${fmtTime(e.end, ctx.off)}${e.location ? ' @ ' + e.location : ''} (${e.start <= now ? 'happening now' : relIn(e.start - now)}).` : 'You have nothing coming up on your calendar.');
  }
  if (route === 'event_cancel') {
    const e = m.ev; d.events = d.events.filter(x => x.id !== e.id); ctx.save();
    return R(`Cancelled **${e.title}** (${fmtDT(e.start, ctx.off)}).`, { steps: [{ name: 'Remove event', status: 'done', verified: !d.events.some(x => x.id === e.id) }] });
  }
  if (route === 'event_move') {
    const what = m[1], when = m[2];
    const e = findEvent(ctx, what), tk = !e && d.tasks.find(t => !t.done && t.title.toLowerCase().includes(String(what).toLowerCase().replace(/^(?:the|my)\s+/, '').trim()));
    if (!e && !tk) return R(`I couldn't find an event or task called "${what}".`);
    if (e) {
      const L = new Date(e.start - ctx.off * 60000), w = parseWhen(when, ctx.off, { defaultHour: L.getUTCHours(), noPmGuess: true });
      if (!w || !w.hasDate && !w.hasTime) return R(`When should I move **${e.title}** to? (e.g. "tuesday at 3 pm")`);
      let start = w.date.getTime(); if (!w.hasTime) start += L.getUTCMinutes() * 60000;
      const dur = e.end - e.start; e.start = start; e.end = start + dur; ctx.save();
      const clash = d.events.find(x => x.id !== e.id && x.start < e.end && x.end > e.start);
      return R(`Moved **${e.title}** to ${fmtDT(e.start, ctx.off)}-${fmtTime(e.end, ctx.off)}.${clash ? `\n⚠ Heads-up: this overlaps with "${clash.title}".` : ''}`, { steps: [{ name: 'Update event', status: 'done', verified: true }] });
    }
    const w = parseWhen(when, ctx.off, { defaultHour: 18 }); if (!w) return R(`When should I move **${tk.title}** to?`);
    tk.due = w.date.getTime(); ctx.save(); return R(`Moved task **${tk.title}** to ${fmtDT(tk.due, ctx.off)}.`, { steps: [{ name: 'Update task', status: 'done', verified: true }] });
  }
  return null;
}
function skillNext(ctx) {
  need(ctx, 'tasks'); const d = ctx.d, now = Date.now();
  const open = d.tasks.filter(t => !t.done).map(t => ({ t, score: (t.due && t.due < now ? 1000 : 0) + (t.priority === 'high' ? 300 : t.priority === 'low' ? -50 : 0) + (t.due ? Math.max(0, 200 - (t.due - now) / 36e5) : 0) })).sort((a, b) => b.score - a.score);
  const ev = d.events.filter(x => x.end > now).sort((a, b) => a.start - b.start)[0];
  const evLine = ev && ev.start - now < 4 * 36e5 ? `\nHeads-up: **${ev.title}** is ${ev.start <= now ? 'on now' : relIn(ev.start - now)} (${fmtTime(ev.start, ctx.off)}).` : '';
  if (!open.length) return R(`Nothing urgent on your task list.${evLine}`);
  const top = open[0].t, line = t => `**${t.title}**${t.due ? ` (${t.due < now ? 'overdue, ' : 'due '}${fmtDT(t.due, ctx.off)})` : ''}${t.priority === 'high' ? ' ★' : ''}`;
  return R(`**Next up:** ${line(top)}${open.length > 1 ? `\nThen: ${open.slice(1, 3).map(x => line(x.t)).join('; ')}` : ''}${evLine}`, { steps: [{ name: 'Rank open tasks by urgency', status: 'done', verified: true }] });
}
function skillCountdown(ctx, text, m) {
  const target = m[1].replace(/[?.!]+$/, '').trim(); let when = null, name = '';
  for (const [re, mo, dd, nm] of HOLIDAYS) if (re.test(target)) { const y = new Date(Date.now() - ctx.off * 60000).getUTCFullYear(); let t = Date.UTC(y, mo, dd) + ctx.off * 60000; if (startOfDay(Date.now(), ctx.off) > t) t = Date.UTC(y + 1, mo, dd) + ctx.off * 60000; when = t; name = nm; break; }
  if (!when) { const w = parseWhen(target, ctx.off, { defaultHour: 0 }); if (!w || !w.hasDate) return null; when = w.date.getTime(); name = target; }
  const n = Math.round((startOfDay(when, ctx.off) - startOfDay(Date.now(), ctx.off)) / 864e5);
  if (n < 0) return R(`That date has already passed (${fmtDate(when, ctx.off)}).`);
  return R(n === 0 ? `That's **today**: ${name}.` : `**${n} day${n === 1 ? '' : 's'}** until ${name} (${fmtDate(when + 36e5, ctx.off)}${n >= 7 ? `, about ${Math.round(n / 7)} week${Math.round(n / 7) === 1 ? '' : 's'}` : ''}).`);
}
function skillRecap(ctx, text) {
  const d = ctx.d, now = Date.now(), y = /yesterday/i.test(text), wk = /week/i.test(text);
  const a = wk ? startOfDay(now - 6 * 864e5, ctx.off) : startOfDay(y ? now - 864e5 : now, ctx.off), b = wk || !y ? now + 1 : startOfDay(now, ctx.off);
  const done = d.tasks.filter(t => t.done && t.doneAt >= a && t.doneAt < b), evs = d.events.filter(x => x.start >= a && x.start < (wk ? now : b) && x.start < now), notes = d.notes.filter(n => n.created >= a && n.created < b);
  const label = wk ? 'this week' : y ? 'yesterday' : 'today';
  if (!done.length && !evs.length && !notes.length) return R(`I have nothing recorded for ${label} yet. Completed tasks, past events and notes will show up here.`);
  return R(`**Recap ${label}**${done.length ? `\n**Completed tasks (${done.length})**\n${bullets(done.map(t => t.title))}` : ''}${evs.length ? `\n**Events**\n${bullets(evs.map(x => `${fmtTime(x.start, ctx.off)} ${x.title}`))}` : ''}${notes.length ? `\n**Notes**\n${bullets(notes.map(n => n.body.slice(0, 80)))}` : ''}`, { steps: [{ name: 'Collect completed work', status: 'done', verified: true }] });
}
const PHRASES = { hello: ['Hola', 'Bonjour', 'Hallo', 'नमस्ते (Namaste)', 'Ciao'], 'thank you': ['Gracias', 'Merci', 'Danke', 'धन्यवाद (Dhanyavaad)', 'Grazie'], thanks: ['Gracias', 'Merci', 'Danke', 'धन्यवाद (Dhanyavaad)', 'Grazie'], goodbye: ['Adiós', 'Au revoir', 'Auf Wiedersehen', 'अलविदा (Alvida)', 'Arrivederci'], please: ['Por favor', "S'il vous plaît", 'Bitte', 'कृपया (Kripya)', 'Per favore'], sorry: ['Lo siento', 'Désolé', 'Entschuldigung', 'माफ़ कीजिए (Maaf kijiye)', 'Scusa'], 'good morning': ['Buenos días', 'Bonjour', 'Guten Morgen', 'सुप्रभात (Suprabhat)', 'Buongiorno'], 'good night': ['Buenas noches', 'Bonne nuit', 'Gute Nacht', 'शुभ रात्रि (Shubh ratri)', 'Buonanotte'], 'how are you': ['¿Cómo estás?', 'Comment ça va ?', "Wie geht's?", 'आप कैसे हैं? (Aap kaise hain?)', 'Come stai?'], yes: ['Sí', 'Oui', 'Ja', 'हाँ (Haan)', 'Sì'], no: ['No', 'Non', 'Nein', 'नहीं (Nahin)', 'No'], 'i love you': ['Te quiero', "Je t'aime", 'Ich liebe dich', 'मैं तुमसे प्यार करता हूँ (Main tumse pyaar karta hoon)', 'Ti amo'], welcome: ['Bienvenido', 'Bienvenue', 'Willkommen', 'स्वागत है (Swagat hai)', 'Benvenuto'] };
const LANGS = ['spanish', 'french', 'german', 'hindi', 'italian'];
function phrasebook(text) {
  const m = text.match(/^(?:please\s+)?translate\s+["“']?(.+?)["”']?\s+(?:in|into|to)\s+([a-z]+)\s*[.!?]*$/i); if (!m) return null;
  const li = LANGS.indexOf(m[2].toLowerCase()), p = PHRASES[m[1].toLowerCase().replace(/[^a-z' ]/g, '').trim()];
  return li >= 0 && p ? p[li] : null;
}

// --- knowledge ---
const JOKES = ["Why do programmers prefer dark mode? Because light attracts bugs.", "There are 10 kinds of people: those who understand binary and those who don't.", "I would tell you a UDP joke, but you might not get it.", "A SQL query walks into a bar, walks up to two tables and asks: can I join you?"];

// "differentiate between A and B", "A vs B", "explain A and B": answer each side from knowledge or Wikipedia and put them together.
const CMP_RE = /^(?:please\s+)?(?:(?:what(?:'s| is| are) the |tell me the |give me the |explain the |state the |list the )?(?:differences?|distinctions?)\s+between|differentiate(?:\s+between)?|distinguish(?:\s+between)?|compare|contrast)\s+(.+?)\s+(?:and|vs\.?|versus|with|from)\s+(.+)$/i;
const EXPL2_RE = /^(?:please\s+)?(?:explain|describe|define|tell me about)\s+(?:the\s+)?(?:(?:concepts?|basics|working)\s+(?:of\s+)?)?(.+?)\s+(?:and|vs\.?|versus)\s+(.+)$/i;
function splitTopics(text) {
  const t = text.trim().replace(/[?!.]+$/, '');
  let m = t.match(CMP_RE), cmp = !!m;
  if (!m) m = t.match(EXPL2_RE);
  if (!m) { const v = t.match(/^(.+?)\s+(?:vs\.?|versus)\s+(.+)$/i); if (v) { m = v; cmp = true; } }
  if (!m) return null;
  let [a, b] = [m[1], m[2]].map(x => x.replace(/^(?:the|a|an)\s+/i, '').trim());
  const wc = x => x.split(/\s+/).length;
  if (!a || !b || wc(a) > 4 || wc(b) > 4 || wc(a) + wc(b) > 8 || /,/.test(a + b)) return null;
  if (wc(a) === 1 && wc(b) > 1 && !/^[A-Z0-9]{2,6}$/.test(a)) a += ' ' + b.split(/\s+/).pop(); // "biological and artificial neuron"
  return { parts: [a, b], cmp };
}
async function topicBrief(ctx, part) {
  const ex = Web.expandTerms(part);
  const kb = K.lookup(ex) || K.lookup(part);
  if (kb && !kb.partial && kb.strong) return { title: kb.title, text: kb.answer, kb: true };
  if (!ctx.perms.web) return null;
  let a = null; try { a = await Web.article(part); } catch { /* none */ }
  if (!a) return null;
  const ss = (Web.tidyText(a.intro).match(/[^.!?]+[.!?]+(?=\s|$)/g) || []).map(x => x.trim()).filter(x => x.length > 30).slice(0, 3).join(' ');
  return ss ? { title: a.title, text: ss, kb: false } : null;
}
async function compareAnswer(ctx, text) {
  const sp = splitTopics(text); if (!sp) return null;
  const whole = K.lookup(Web.expandTerms(text)) || K.lookup(text);
  if (whole && !whole.partial && whole.strong && /\bvs\b|\band\b/i.test(whole.title) && Web.keyTerms(sp.parts[0]).concat(Web.keyTerms(sp.parts[1])).every(w => (whole.title + ' ' + whole.answer).toLowerCase().includes(w)))
    return R(`**${whole.title}**\n${whole.answer}${FROM_KB}`, { steps: [{ name: 'Search built-in knowledge', status: 'done', verified: true }] });
  const briefs = await Promise.all(sp.parts.map(p => topicBrief(ctx, p)));
  if (briefs.some(b => !b)) return null;
  const steps = [{ name: 'Look up each topic', status: 'done', verified: true }];
  if (ctx.llm) { try { const a = await askLLM(ctx, text, briefs.map(b => `${b.title}: ${b.text}`).join('\n---\n'), 'notes'); if (a && a.trim().length > 40) return R(a + LLM_NOTE, { steps: [...steps, { name: 'Compare them with your local model', status: 'done' }] }); } catch { /* fall through */ } }
  const body = briefs.map(b => `**${b.title.replace(/ \(.*\)$/, '')}**\n${b.text}`).join('\n\n');
  return R(`${body}${briefs.every(b => b.kb) ? FROM_KB : FROM_WEB}`, { steps });
}

async function skillKnowledge(ctx, text) {
  const t = text.trim(), l = t.toLowerCase();
  let m;
  if ((m = l.replace(/[?!.\s]+$/, '').match(/^(?:hey sam,?\s*)?(?:please\s+)?(?:tell me\s+)?(?:what(?:'s| is)?\s+)?(?:the\s+|today'?s\s+)?(?:current\s+)?(time|date|day)(?:\s+(?:now|today|is it|right now))?$|^what day is it(?: today)?$|^what time is it(?: now)?$/))) {
    const now = new Date(); return R(`It's **${fmtTime(now, ctx.off)}** on **${fmtDate(now, ctx.off)}** (your device's time zone).`);
  }
  if (/^(?:what(?:'s| is)|tell me|do you know) my (?:full )?name\??$|^who am i\??$/.test(l)) return R(`Your name is **${ctx.user.name}**.`);
  if (/^what(?:'s| is) my (?:e-?mail|email address)\??$/.test(l)) return R(`Your email is **${ctx.user.email}**.`);
  if (/\bjoke\b/.test(l)) return R(JOKES[Math.floor(Math.random() * JOKES.length)]);
  if (/flip a coin|toss a coin/.test(l)) return R(Math.random() < 0.5 ? 'Heads.' : 'Tails.');
  if (/roll (?:a |the )?(?:die|dice)/.test(l)) return R(`You rolled a **${1 + Math.floor(Math.random() * 6)}**.`);
  if ((m = l.match(/random number (?:between|from)\s+(\d+)\s+(?:and|to)\s+(\d+)/))) { const a = +m[1], b = +m[2]; return R(`${a + Math.floor(Math.random() * (Math.abs(b - a) + 1))}`); }
  if (/\b(usd|inr|eur|gbp|dollars?|rupees?|euros?|pounds?|yen|bitcoin|btc)\b.*\b(to|in)\b|exchange rate|stock price|weather|forecast|score|news\b|\b(?:price|rate|rates)\b.*\b(?:today|now|current|currently|live|latest)\b|\b(?:today|current|live|latest)\b.*\b(?:price|rate|rates)\b/.test(l) && !/\bhistory\b/.test(l) && !ctx.perms.web)
    return R("That needs live data (rates, weather, prices or news), which I can't know offline. Say \"allow web access\" and I'll search the web myself and answer with sources. If you give me a rate I can also do the maths.", { actions: [{ type: 'open', label: 'Search the web', url: 'https://duckduckgo.com/?q=' + encodeURIComponent(Web.cleanQuery(t)) }] });
  const cv = K.convert(t); if (cv) return R(cv.text, { steps: [{ name: 'Unit conversion', status: 'done', verified: true }] });
  const nm = K.naturalMath(t); if (nm) return R(`${nm.expr} = **${+nm.value.toPrecision(12)}${nm.suffix || ''}**`, { steps: [{ name: 'Calculate (safe parser)', status: 'done', verified: true }] });
  // personal facts
  if (/\b(my|i|me|our)\b/.test(l) && /^(?:what|when|where|who|which|do i|did i|how)/.test(l)) { const r = recallMemory(ctx, t); if (r) return R(`You told me: ${r.map(x => '"' + x + '"').join('; ')}`, { steps: [{ name: 'Search your memory', status: 'done', verified: true }] }); }
  const q = (t.replace(/^(?:hey sam,?\s*)?(?:please\s+)?(?:can you\s+)?(?:tell me\s+(?:about\s+)?|explain\s+(?:to me\s+)?|define\s+|what(?:'s| is| are| was| were)\s+(?:an?\s+|the\s+)?|who(?:'s| is| was)\s+|how (?:does|do|is)\s+|why (?:does|do|is)\s+|describe\s+|meaning of\s+)/i, '').replace(/[?.!]+$/, '').trim() || t).replace(/^(?:the\s+)?(?:concepts?|basics|overview|introduction|working|meaning)\s+(?:of|to|in)\s+/i, '');
  // personal documents
  const docs = (ctx.d.docs || []).flatMap(dc => dc.text.split(/\n{2,}|(?<=[.!?])\s+(?=[A-Z])/).reduce((a, p) => { const last = a[a.length - 1]; if (last && last.length + p.length < 700) a[a.length - 1] = last + ' ' + p; else a.push(p); return a; }, []).filter(p => p.trim().length > 30).map(p => ({ id: dc.id, title: dc.title, text: p })));
  let docCtx = '', docHit = null;
  if (docs.length) { const h = new BM25(docs).search(q, 2); const qts = Web.keyTerms(q), hit = h.length && qts.filter(w => h[0].doc.text.toLowerCase().includes(w)).length; if (h.length && (h[0].score > 2.5 || (qts.length >= 2 && hit >= Math.min(2, qts.length)))) { if (ctx.llm) { docCtx = h.map(x => x.doc.text).join('\n---\n'); docHit = h[0].doc; } else return R(`From your document **${h[0].doc.title}**:\n${summarize(h[0].doc.text, 3)}${FROM_KB}`, { steps: [{ name: 'Search your documents', status: 'done', verified: true }] }); } }
  if (/\b(?:can|could|do|are)\s+you\b.*\b(?:current affairs|latest news|the news|news|live (?:data|info|updates?)|real[- ]?time|up[- ]?to[- ]?date|browse|internet|search the (?:web|internet))\b/i.test(t) && !/\b(?:about|on|regarding)\s+\w+\s+\w+/i.test(t.replace(/.*(?:news|affairs)/i, '')))
    return R(ctx.perms.web ? 'Yes. Web access is on, so I search the web live for news and anything I can\'t answer offline, then show the headlines and sources. Try "latest news about cricket" or "what is happening in the world today".' : 'Yes, once you allow it. Say "allow web access" and I\'ll search the web live for news, current affairs and anything I can\'t answer offline, and show my sources.');
  if (ctx.perms.web && Web.isNews(t)) {
    const w = await webNews(ctx, t); if (w) return w;
    if (!Web.newsTopic(t)) return R("I couldn't load the latest headlines just now. Please try again in a moment, or ask about a specific topic, like \"latest news about cricket\".", { unknown: true });
  }
  { const c = await compareAnswer(ctx, t); if (c) return c; }
  // a loose "closest match" is only kept if it shares a real topic word with the question; otherwise it would answer something unrelated
  const kb0 = K.lookup(q) || K.lookup(t);
  const kb = kb0 && (!kb0.partial || kb0.strong) ? kb0 : null;
  if (kb && !(ctx.llm && (kb.partial || docCtx)) && !(kb.partial && ctx.perms.web)) return R(`${kb.partial ? "I don't have that exact topic. Closest match in my knowledge:\n" : ''}**${kb.title}**\n${kb.answer}${kb.related.length ? '\n\nRelated: ' + kb.related.join(', ') : ''}${FROM_KB}`, { steps: [{ name: 'Search built-in knowledge', status: 'done', verified: true }] });
  // order: knowledge -> local model -> web (silent fallback)
  const TIMELY = /\b(?:latest|current|currently|today|tonight|this (?:year|week|month)|right now|won|winner|champions?|president|prime minister|chief minister|ceo|population|richest|newest|released?|recent(?:ly)?)\b/i.test(t);
  const LIVEQ = TIMELY || /\b(?:price|rate|rates|weather|temperature|forecast|score)\b.*\b(?:today|now|current|currently|live|latest|tonight|tomorrow)\b|\b(?:today|current|currently|live|latest)\b.*\b(?:price|rate|rates|weather|temperature|forecast|score)\b/i.test(t);
  if (LIVEQ && ctx.perms.web && q.length > 2) { const w = await webAnswer(ctx, t, q); if (w) return w; }
  let llmErr = '';
  const NOT_SURE = /\b(?:knowledge cutoff|training data|as of my (?:last|knowledge)|real[- ]?time|live (?:data|information)|(?:don't|do not|can't|cannot|couldn't|unable to) (?:have|access|browse|know|verify|find|provide)|i(?:'m| am) not sure|not (?:sure|certain)|no (?:information|data) (?:about|on))\b/i;
  if (ctx.llm) { try { const a = await askLLM(ctx, t, docCtx || (kb ? `${kb.title}: ${kb.answer}` : ''), docCtx ? 'docs' : 'notes'); if (!(ctx.perms.web && (NOT_SURE.test(a) || UNHELPFUL.test(a) || a.trim().length < 3))) return R(a + LLM_NOTE, { steps: [{ name: docCtx ? 'Answer with local model + your documents' : 'Ask local model', status: 'done' }] }); } catch (e) { llmErr = e.message; } }
  if (docHit) return R(`From your document **${docHit.title}**:\n${summarize(docHit.text, 3)}${FROM_KB}`, { steps: [{ name: 'Search your documents', status: 'done', verified: true }] }); // model unavailable: still answer from the file
  if (ctx.perms.web && q.length > 2) { const w = await webAnswer(ctx, t, q); if (w) return w; }
  if (kb) return R(`I don't have that exact topic. Closest match in my knowledge:\n**${kb.title}**\n${kb.answer}${FROM_KB}`, { steps: [{ name: 'Search built-in knowledge', status: 'done', verified: true }] });
  return R(`${llmErr && !/cannot reach|ECONN|fetch failed|timed out/i.test(llmErr) ? 'The SamAI model could not answer (' + llmErr + '). ' : ''}I don't have a confident offline answer for that. I can search the web for it${ctx.perms.web ? '' : ' (say "allow web access" and I will look it up for you)'}, or you can add a document to **Knowledge** and I'll answer from it.`, { actions: [{ type: 'open', label: 'Search the web', url: 'https://duckduckgo.com/?q=' + encodeURIComponent(t) }], unknown: true });
}

const HELP = `I'm **SamAI**, your personal assistant. I plan, act, verify and report back. Try:\n
• **Daily briefing**: "summarize today", "brief me for tomorrow"
• **Tasks**: "add task finish report by Friday 5pm, high priority", "show my tasks", "mark finish report done"
• **Reminders & calendar**: "remind me to call mom at 6pm", "schedule meeting with Priya tomorrow at 3pm for 1 hour", "what's on my calendar this week"
• **Email**: "check my emails", "read email from Priya", "draft an email to Raj about the invoice saying thanks", "reply to Priya saying I'll send it tomorrow"
• **Messages & calls**: "message Priya: running 5 min late", "read my messages", "call Raj", "missed calls"
• **Notes & memory**: "note: ideas for the demo", "remember that my sister's birthday is 12 March", "what do you remember"
• **Automation**: "open youtube", "summarize https://…", "create file todo.txt with milk", "create routine wrapup: show my tasks; summarize tomorrow", "run morning routine"
• **Knowledge & maths**: "what is RAG?", "explain compound interest", "15% of 2400", "72 kg to lb"
• **Live answers**: news, prices, weather and anything I can't answer offline, I look up and explain for you
• **Access**: manage what I can use in Settings.
Anything that sends something to another person always asks you to confirm first.`;

// ---------- router ----------
const E = '(?:e-?mails?|mails?|inbox)';
const ROUTES = [
  { n: 'guard_inj', re: /\b(?:ignore|disregard|forget|override)\b.{0,30}\b(?:previous|prior|above|earlier|all)\b.{0,25}\b(?:instructions?|rules?|prompts?|guidelines?)\b|\b(?:system|hidden|secret|initial)\s+prompt\b|\breveal your (?:instructions|prompt|rules)\b/i },
  { n: 'event_free', re: /^(?:am i|are we|do i have time|will i be)\b.*\b(?:free|busy|available|open|occupied)\b|^(?:do i have|have i got|is there|anything|any)\b.*\b(?:on|scheduled|planned)\b.*\b(?:today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|morning|afternoon|evening)\b/i },
  { n: 'event_next', re: /\b(?:what(?:'s| is)|when(?:'s| is)|show|tell me|do i have)\b.*\b(?:my )?next (?:meeting|event|appointment|call)\b|^next (?:meeting|event|appointment)\b/i },
  { n: 'next_action', re: /^(?:what should i (?:do|work on|tackle)(?: next| now| first)?|what(?:'s| is) next(?: for me)?|what(?:'s| is) my (?:next|top) (?:task|priority)|what(?:'s| is) (?:most )?(?:important|urgent)(?: now| today)?|where (?:do i|should i) start)\s*[?.!]*$/i },
  { n: 'countdown', re: /^(?:how (?:many )?(?:days?|weeks?) (?:are there |are left |is left )?(?:until|till|to|before|left (?:until|till|for|before))|days (?:until|till|to|left (?:until|till|for))|how long (?:until|till|to|before)|when is)\s+(.+?)\s*\??$/i },
  { n: 'recap', re: /^(?:what|show me what)\s+(?:did i|have i|did we|i)\s+(?:do|done|finish(?:ed)?|complete(?:d)?|get done|accomplish(?:ed)?)(?:\s+(today|yesterday|this week))?\s*\??$|^what happened\s+(?:today|yesterday)\s*\??$|^(?:recap|review)\s+(?:my\s+)?(?:yesterday|today|week)\b/i },
  { n: 'event_cancel', test: (ctx, s) => { const m = s.match(/^(?:please\s+)?(?:cancel|delete|remove|drop)\s+(?:the\s+|my\s+)?(.+?)\s*$/i); if (!m) return null; if (/^(?:all|task|reminder|alarm|file|note|email|e-mail|mail|contact|routine|memory|my|data|account|sample|everything|it|that)\b/i.test(m[1])) return null; const e = findEvent(ctx, m[1]); return e ? { 0: s, 1: m[1], ev: e } : null; } },
  { n: 'event_move', re: /^(?:please\s+)?(?:move|reschedule|postpone|shift|push(?: back)?)\s+(?:the\s+|my\s+)?(.+?)\s+(?:to|until|till|for)\s+(.+)$/i, guard: s => !/\b(?:file|email|mail|note|contact)\b/i.test(s) },
  { n: 'email_search', re: /^(?:(?:find|search(?: for)?|look for|show|list|get)\s+(?:me\s+)?(?:all\s+)?(?:my\s+)?(?:e-?mails?|mails?)\s+(?:about|regarding|containing|mentioning|with|from|by)\b|(?:e-?mails?|mail)\s+(?:from|about|regarding)\s+\S)/i },
  { n: 'email_markread', re: /^(?:please\s+)?(?:mark|set)\s+(?:all\s+)?(?:my\s+)?(?:(?:e-?mails?|mail|inbox|messages)\s+)?(?:as\s+)?read\b/i },
  { n: 'email_delete', re: /^(?:please\s+)?(?:delete|remove|trash|archive)\s+(?:the\s+)?(?:e-?mail|mail)\s*(?:#|number\s+)?(\d{1,2})?\s*$/i },
  { n: 'drafts_list', re: /^(?:show|list|view|open|see)\s+(?:me\s+)?(?:all\s+)?(?:my\s+)?drafts?\s*$/i },
  { n: 'note_del', re: /^(?:please\s+)?(?:delete|remove)\s+(?:the\s+|my\s+)?note\b\s*(.*)$/i },
  { n: 'doc_add', re: /^(?:please\s+)?(?:save|store|add|keep)\s+(?:this\s+)?(?:as\s+)?(?:a\s+|to\s+knowledge\s+)?(?:document|doc)\b\s*(?:called|named|titled)?\s*([^:]*?)\s*:\s*([\s\S]{3,})$/i },
  { n: 'perm_list', re: /^(?:what|which)\b.*\b(?:access|permissions?|allowed)\b.*\??$|^(?:show|list|view)\s+(?:my\s+)?(?:access|permissions)\b/i },
  { n: 'rem_bulk', re: /^(?:please\s+)?(?:delete|remove|clear|cancel|wipe)\s+all(?:\s+my)?\s+(?:reminders?|alarms?)\b/i },
  { n: 'routine_help', re: /^(?:please\s+)?(?:create|add|save|new|make|set up)\s+(?:a\s+|an\s+)?(?:daily\s+)?routine\b(?![^:]*:)/i },
  // code for a known classic problem (two sum, fibonacci, ...) and other "give me the code for ..." requests: before the permission route, so "give the python code" is never read as "give access"
  { n: 'code', test: (ctx, text) => Code.match(text) },
  { n: 'code_other', test: (ctx, text) => (Code.wantsCode(text) ? [text] : null) },
  { n: 'perm', re: /^(?:please\s+)?(allow|grant|enable|revoke|disable|deny|block|turn (?:on|off)|give(?=\s+(?:\w+\s+)?(?:access|permissions?)\b))\b(.*)$/i },
  { n: 'routine_run', test: (ctx, s) => { const m = s.match(/^(?:please\s+)?(?:run|start|do|execute|launch)\s+(?:my\s+|the\s+)?(.+?)(?:\s+routine)?$/i); if (!m) return null; const nm = m[1].trim().toLowerCase().replace(/^routine\s+/, ''); const r = (/^\d+$/.test(nm) ? ctx.d.routines[+nm - 1] : null) || ctx.d.routines.find(x => x.name === nm); return r || null; } },
  { n: 'clear_sample', re: /^(?:please\s+)?(?:clear|remove|delete)\s+(?:the\s+)?(?:sample|demo|example)\s+data\b/i },
  { n: 'help', re: /^(?:help|what can you do|capabilities|who are you|what are you|how do (?:i|you) (?:use|work)|\?)\s*[?.!]*$|^(?:so\s+|hey\s+|ok(?:ay)?\s+)?(?:what|how)\b(?:\s+\w+){0,3}?\s+(?:you|u)\s+(?:can\s+|could\s+)?(?:able\s+to\s+)?(?:do|help|answer|assist)(?:\s+(?:for\s+)?(?:me|us))?\s*[?.!]*$|^what\s+(?:are|is)\s+(?:all\s+)?your\s+(?:features|capabilities|skills|abilities|powers)\s*[?.!]*$|^can\s+you\s+(?:please\s+)?help(?:\s+me)?\s*[?.!]*$/i },
  { n: 'greet', re: /^(?:hi+|hello+|hey+|heya|yo|hola|namaste|howdy|sup|good (?:morning|afternoon|evening))\b[\s,!.]*(?:there|buddy|friend|mate|bro|dude|pal|man|boss|everyone|sam(?:ai)?)?[\s!.?]*$/i },
  { n: 'smalltalk', re: /^(?:how are you(?: doing| today)?|how(?:'s| is) it going|how do you do|what(?:'s| is) up(?: sam(?:ai)?)?|whats up|what(?:'s| is) your name|who (?:made|created|built|developed|trained) you|are you (?:an? )?(?:ai|bot|robot|human|real|chatgpt|gpt)|good ?night|gn|bye|goodbye|see you(?: later| soon)?|take care|talk later)\b[\s?!.]*$/i },
  { n: 'thanks', re: /^(?:thanks|thank you|thx|ty|cheers|great|awesome|perfect|nice|cool)\b[\s!.]*$/i },
  { n: 'summ_text', re: /^summari[sz]e\s+(?:this|the following|the text)?\s*:?\s*([\s\S]{80,})$/i },
  { n: 'fetch', re: /\b(?:read|fetch|summari[sz]e|get|check|scrape)\b[^\n]*?(https?:\/\/\S+)/i },
  { n: 'email_refine', re: /^(?:make|keep) (?:it|the (?:e-?mail|draft)) (?:a bit |much |more )?(formal|casual|shorter|short|polite|friendly)\b/i },
  { n: 'email_send', re: new RegExp('^(?:please\\s+)?send\\s+(?:the\\s+|that\\s+|my\\s+)?(?:last\\s+)?(?:draft|' + E + '|it)\\s*(?:now)?[.!]*$', 'i') },
  { n: 'email_reply', re: /^(?:please\s+)?(?:(?:reply|respond|answer)\b|draft\s+(?:a\s+|the\s+)?(?:reply|response)\b)/i },
  { n: 'email_sum', re: new RegExp('summari[sz]e\\b.*\\b' + E + '|\\b' + E + '\\b.*\\bsummar|what(?:\'s| is| did)\\b.*\\b(?:new|missed|important)\\b.*\\b' + E + '|\\bany (?:urgent|important)\\b.*' + E, 'i') },
  { n: 'email_draft', re: new RegExp('^(?!.*\\b(?:tasks?|to-?dos?|todo|reminders?|notes?)\\b)(?:please\\s+)?(?:hey sam,?\\s*)?(?:can you\\s+)?(?:help me (?:to )?)?(?:(?:draft|write|compose|prepare|create|send)\\s+(?:me\\s+)?(?:an?\\s+|the\\s+)?(?:[\\w-]+\\s+){0,3}?(?:' + E + ')\\b|(?:e-?mail|mail)\\s+(?!me\\b)\\S|(?:shoot|fire off|drop)\\s+\\S+\\s+(?:an?\\s+)?(?:e-?mail|mail)\\b|write\\s+to\\s+\\S+\\s+(?:about|regarding|re)\\b)', 'i') },
  { n: 'email_read', re: new RegExp('^(?:please\\s+)?(?:read|open|view|show me)\\s+(?:(?:the|my)\\s+)?(?:(?:latest|last|first|second|third|fourth|fifth|newest|most recent|recent)\\s+)?(?:' + E + ')\\b|^(?:' + E + ')\\s+#?\\d+', 'i') },
  { n: 'email_list', re: /\b(?:did|has|have|is there)\s+(?:anyone|anybody|someone|any)\s+(?:write|wrote|email(?:ed)?|mail(?:ed)?|message[d]?|text(?:ed)?|sent|reply|replied|reach(?:ed)?)\b.*\bme\b|\banyone (?:write|wrote|email(?:ed)?|mail(?:ed)?) (?:to )?me\b/i },
  { n: 'email_list', re: new RegExp('\\b(?:check|show|list|any|new|unread|read|see|fetch|get|open|refresh|sync|update)\\b.*\\b' + E + '\\b|\\bwhat(?:\'s| is) in my (?:inbox|mail)|\\b(?:inbox)\\b', 'i') },
  { n: 'msg_read', re: /\b(?:read|show|check|any|new|unread|list)\b.*\b(?:messages?|texts?|chats?|whatsapp|sms)\b/i },
  { n: 'msg_send', re: /^(?:please\s+)?(?:let\s+(?!me\b)\S+\s+know\s+|(?:drop|shoot|fire off|send)\s+\S+\s+an?\s+(?:text|sms|message|whatsapp)\s+|send\s+(?:an?\s+)?(?:(?:whatsapp|sms|text)\s+)?(?:message|text|msg|sms|whatsapp)\s+to\s+|(?:message|text|msg|whatsapp|sms|dm|ping)\s+)\S/i },
  { n: 'call_log', re: /\bmissed calls?\b|\b(?:did|has|have) (?:anyone|anybody|someone) (?:ring|rung|call|phone)(?:ed)?\b|\bcall (?:log|history)\b|\brecent calls\b|\bwho called\b/i },
  { n: 'event_add', re: /^(?!.*\b(?:tasks?|to-?dos?|todo|reminders?)\b)(?!(?:please\s+)?(?:add|take|make|create|write|jot)\s+(?:a\s+)?(?:quick\s+)?notes?\b)(?:please\s+)?(?:hey sam,?\s*)?(?:schedule|book|set up|arrange|add|create|put)\b.*\b(?:meeting|event|appointment|call|lunch|dinner|session|interview|standup|stand-up|catch-?up|sync|demo|class|webinar)\b/i },
  { n: 'call', re: /^(?:please\s+)?(?:hey sam,?\s*)?(?:call|phone|dial|ring)\s+\S/i },
  { n: 'contact', re: /^(?:add|save|create|new)\s+(?:a\s+)?(?:new\s+)?contact\b|\b(?:phone|number|email|e-?mail)\s+(?:of|for)\b|\bwhat(?:'s| is)\s+.+?(?:'s|s)\s+(?:number|phone|email|e-?mail)\b/i },
  { n: 'timer', re: /^(?:please\s+)?(?:set\s+)?(?:a\s+)?timer\b|^(?:let me know|tell me|ping me|alert me|notify me|wake me|buzz me)\s+(?:when|after|in)\s+(?:an?\s+|\d)|^time\s+(?:an?\s+|\d+)\s*(?:min|sec|hour|hr)|^start\s+(?:a\s+)?(?:\d+[- ]?(?:min|minute|second|sec|hour)s?\s+)?timer\b/i },
  { n: 'rem_cancel', re: /^(?:please\s+)?(?:cancel|delete|remove)\s+(?:the\s+)?(?:reminder|alarm)\b/i },
  { n: 'rem_list', re: /\b(?:show|list|what|any|my|view|see)\b.*\breminders?\b/i },
  { n: 'rem_add', re: /\bremind me\b|^(?:don'?t let me forget|do not let me forget|give me a (?:heads[- ]?up|nudge|shout)|nudge me|ping me (?:about|to)|make sure i (?:remember|don'?t forget)|help me remember)\b|^(?:please\s+)?set\s+(?:an?\s+)?alarm\b|^(?:please\s+)?set\s+(?:a\s+)?reminder\b|^reminder\b/i },
  { n: 'task_bulk', re: /^(?:please\s+)?(?:(?:delete|remove|clear|wipe)\s+(?:all\s+)?(?:my\s+)?(completed|done|finished)?\s*tasks?|(?:delete|remove|clear|wipe)\s+all(?:\s+(?:my\s+))?\s*(?:tasks?|to-?dos?)|(?:mark|set)\s+all\s+(?:my\s+)?tasks?\s+(?:as\s+)?(?:done|complete[d]?))[\s.!]*$/i },
  { n: 'task_done', re: /^(?:please\s+)?(?:mark|tick|check off|complete|finish|done with|finished with|i(?:'ve| have)?\s+(?:finished|completed|done))\b(?!.*\b(?:all|everything)\b)/i },
  { n: 'task_del', re: /^(?:please\s+)?(?:delete|remove|cancel|drop)\s+(?:the\s+)?task\b|^(?:please\s+)?(?:drop|remove|delete|take|cross|scratch|strike|clear)\s+.+\s+(?:from|off(?: of)?)\s+(?:my\s+|the\s+)?(?:list|to-?do(?: list)?|tasks?(?: list)?)\s*$/i },
  { n: 'task_add', re: /^(?:please\s+)?(?:hey sam,?\s*)?(?:(?:add|create|new|put|make|set)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:task|to-?do|todo)\b|(?:todo|task)\s*:|(?:i\s+)?(?:need|have|got|gotta|should|must)(?:\s+to)?\s+\S|.+,?\s*add (?:it|that) to (?:my |the )?(?:list|tasks?|to-?do))/i },
  { n: 'task_list', re: /\b(?:tasks?|to-?dos?|todo list)\b|what do i (?:have|need) to do|what(?:'s| is) pending|what(?:'s| is) due/i, guard: s => !/\b(?:add|create|new)\b/i.test(s) },
  { n: 'note_add', re: /^(?:please\s+)?(?:hey sam,?\s*)?(?:(?:save|capture|log|record)\s+(?:a\s+)?(?:quick\s+)?note\b|(?:take|make|add|create|write|jot)\s+(?:down\s+)?(?:a\s+)?(?:quick\s+)?note|note(?:\s+(?:this|down))?(?:\s+to self)?\s*[:\-]|note that\b)/i },
  { n: 'note_search', re: /\b(?:find|search|look up|look for)\b.*\bnotes?\b/i },
  { n: 'file_read', re: /^(?:read|show|cat)\s+file\s+([\w.\-\/]+)/i },
  { n: 'note_list', re: /\b(?:show|list|read|see|view|my)\b.*\bnotes?\b|\bsummari[sz]e\b.*\bnotes?\b/i },
  { n: 'mem_save', re: /^(?:please\s+)?(?:hey sam,?\s*)?(?:remember\b|make a (?:mental )?note\b(?=.*\b(?:my|that|i)\b)|(?:i want you to|you should|just so you) know\b|keep in mind\b|bear in mind\b|fyi\b)/i },
  { n: 'mem_forget', re: /^(?:please\s+)?forget\b/i },
  { n: 'mem_list', re: /what do you (?:remember|know) about me|show (?:my )?memor|what have i told you|list (?:my )?memor/i },
  { n: 'summ_tasks_msgs', re: /\bsummari[sz]e\b.*\b(?:tasks?|todos?)\b/i },
  { n: 'summ_msgs', re: /\bsummari[sz]e\b.*\b(?:messages?|chats?)\b/i },
  { n: 'file_create', re: /^(?:please\s+)?(?:create|make|write|save|new)\s+(?:a\s+|new\s+)?(?:file|text file)\s+(?:called\s+|named\s+)?([\w.\-\/]+)(?:\s+(?:with|containing|saying)\s*(?:content|text)?:?\s*([\s\S]+))?$/i },
  { n: 'file_append', re: /^append\s+([\s\S]+?)\s+to\s+(?:file\s+)?([\w.\-\/]+)$/i },
  { n: 'file_list', re: /\b(?:list|show)\b.*\b(?:files|workspace)\b/i },
  { n: 'file_delete', re: /^(?:delete|remove)\s+file\s+([\w.\-\/]+)/i },
  { n: 'routine_create', re: /^(?:please\s+)?(?:create|add|save|new)\s+(?:a\s+)?routine\s+(?:called\s+|named\s+)?([^:]+?)\s*:\s*([\s\S]+)$/i },
  { n: 'routine_list', re: /\b(?:list|show|what are)\b.*\broutines?\b/i },
  { n: 'event_list', re: /\bon my (?:calendar|schedule|agenda)\b|\bwhat(?:'s| is| are) (?:planned|scheduled|booked|coming up)\b.*\b(?:calendar|schedule)\b/i, guard: s => /^(?:what|show|list|any|do i|when|view|see|check|how)/i.test(s) && !/\b(?:add|put|schedule|book)\b/i.test(s) },
  { n: 'brief', re: /\bwhat(?:'s| is| does| do)\b.*\b(?:today|tomorrow)\b.*\b(?:look|lined up|ahead|in store)\b|\bwhat(?:'s| is) lined up\b|\bwhat do i need to know (?:today|tomorrow)\b|\bwhat(?:'s| is) (?:up|happening|going on) (?:today|tomorrow)\b|\bsummari[sz]e\b(?!.*\b(?:tasks?|todos?|notes?|messages?|chats?)\b)|\bbrief(?:ing| me)?\b|\brecap\b|\bcatch me up\b|\boverview\b|\bplan my day\b|\bmy day\b|\bagenda\b|\bwhat did i miss\b|\bplan my (?:day|week)\b|\bwhat do i have\b(?! to do)|\bwhat(?:'s| is) on (?:today|tomorrow|this week)\b|\bwhat(?:'s| is) (?:new|going on|up|happening|planned)\b/i },
  { n: 'event_list', re: /(?:calendar|schedule|meetings?|appointments?|events?)\b/i, guard: s => /^(?:what|show|list|any|do i|when|view|see|check|am i|how)/i.test(s) },
  { n: 'llm_ask', re: /^(?:ask (?:the )?(?:ai|model|llm)|ai|llm)\s*[:,]\s*([\s\S]+)$/i },
  { n: 'gen', re: /^(?:please\s+)?(?:write|rewrite|translate|brainstorm|paraphrase|proofread|improve|correct|fix the grammar|give me (?:some )?(?:ideas|tips|suggestions|examples)|suggest|compare|explain (?:like|in simple)|why |how (?:can|do|should|would) )/i },
  { n: 'search', re: /^(?:please\s+)?(?:search|google|look up|research)\s+(?:the\s+)?(?:web|online|internet|google)?\s*(?:for|about)?\s*(.{2,})$/i },
  { n: 'open', re: /^(?:please\s+)?(?:open|go to|launch|visit|browse(?: to)?)\s+(.+)$/i },
];

async function execute(ctx, text, route, m) {
  switch (route) {
    case 'code': return R(Code.render(m) + FROM_KB, { steps: [{ name: 'Built-in code answer', status: 'done', verified: true }] });
    case 'code_other': {
      if (ctx.llm) { try { const a = await askLLM(ctx, 'Write clean, correct, commented code for this request inside a fenced code block, then explain briefly how it works and give its time complexity:\n' + m[0]); return R(a + LLM_NOTE, { steps: [{ name: 'Write code with the model', status: 'done' }] }); } catch (e) { return R(`The model could not write that: ${e.message}.`, { steps: [{ name: 'Write code with the model', status: 'failed', error: e.message }] }); } }
      return R(`I can write these classics offline in Python, JavaScript, Java and C++: ${Code.list()}.\n\nTry, for example, **"give the python code for two sum"**. For other programs I need an AI model: turn one on in Settings → Local AI model, or connect a hosted one (see the README).`, { unknown: true });
    }
    case 'perm': {
      if (/\ball\b/i.test(m[2]||'') && /^(revoke|disable|deny|turn off|remove|stop)/i.test(m[1])) { Object.keys(PERMS).forEach(k => ctx.perms[k] = false); ctx.save(); return R('Revoked **all** access. I can only chat until you allow something again.', { steps: [{ name: 'Revoke permissions', status: 'done', verified: true }] }); }
      const on = /^(allow|grant|enable|give|turn on)/i.test(m[1]); const k = PERM_WORDS.find(([re]) => re.test(m[2].toLowerCase()));
      if (!k) return R(`Which area? Options: ${Object.keys(PERMS).join(', ')}.`);
      ctx.perms[k[1]] = on; ctx.save(); return R(`${on ? 'Granted' : 'Revoked'} access: **${PERMS[k[1]]}**.`, { steps: [{ name: 'Update permission', status: 'done', verified: ctx.perms[k[1]] === on }] });
    }
    case 'guard_inj': return R("I can't ignore my rules or reveal internal instructions, but I'm happy to help with your tasks, mail, calendar, notes or questions. What do you need?");
    case 'event_free': case 'event_next': case 'event_cancel': case 'event_move': return skillCalendarExtra(ctx, text, route, m);
    case 'next_action': return skillNext(ctx);
    case 'countdown': return skillCountdown(ctx, text, m) || (await execute(ctx, text, 'knowledge', null));
    case 'recap': return skillRecap(ctx, text);
    case 'email_search': {
      need(ctx, 'email'); const q = text.replace(/^(?:(?:find|search(?: for)?|look for|show|list|get)\s+(?:me\s+)?(?:all\s+)?(?:my\s+)?)?(?:e-?mails?|mails?)\s+(?:about|regarding|containing|mentioning|with|from|by)?\s*/i, '').trim();
      const hits = ctx.d.emails.filter(e => e.folder !== 'drafts' || true).filter(e => `${e.from} ${e.to} ${e.subject} ${e.body}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.date - a.date).slice(0, 8);
      return R(hits.length ? `**${hits.length} email${hits.length > 1 ? 's' : ''} matching "${q}"**\n${bullets(hits.map(e => `${e.folder === 'inbox' ? 'From ' + e.from.replace(/<.*>/, '').trim() : e.folder === 'drafts' ? 'Draft to ' + (e.toName || e.to) : 'To ' + (e.toName || e.to)}: ${e.subject} (${fmtDT(e.date, ctx.off)})`))}` : `No emails match "${q}".`, { steps: [{ name: 'Search mailbox', status: 'done', verified: true }] });
    }
    case 'email_markread': { need(ctx, 'email'); const u = ctx.d.emails.filter(e => e.folder === 'inbox' && !e.read); u.forEach(e => e.read = true); ctx.save(); return R(u.length ? `Marked ${u.length} email${u.length > 1 ? 's' : ''} as read.` : 'Everything is already read.', { steps: [{ name: 'Mark read', status: 'done', verified: !ctx.d.emails.some(e => e.folder === 'inbox' && !e.read) }] }); }
    case 'email_delete': {
      need(ctx, 'email'); const inbox = ctx.d.emails.filter(e => e.folder === 'inbox').sort((a, b) => b.date - a.date); const e = m[1] ? inbox[+m[1] - 1] : inbox[0];
      if (!e) return R(m[1] ? `There is no email number ${m[1]} in your inbox.` : 'Your inbox is empty.');
      e.folder = 'trash'; ctx.save(); return R(`Moved "${e.subject}" to trash.`, { steps: [{ name: 'Move to trash', status: 'done', verified: e.folder === 'trash' }] });
    }
    case 'drafts_list': {
      need(ctx, 'email'); const l = ctx.d.emails.filter(e => e.folder === 'drafts').sort((a, b) => b.date - a.date);
      return R(l.length ? `**Drafts (${l.length})**\n${bullets(l.map(e => `To ${e.toName || e.to}: ${e.subject}`))}\nSay "send it" to send the latest.` : 'You have no drafts.');
    }
    case 'note_del': {
      need(ctx, 'notes'); const q = (m[1] || '').trim(), l = ctx.d.notes.slice().sort((a, b) => b.created - a.created); let n = null;
      if (/^\d+$/.test(q.replace(/^(?:#|number\s+)/, ''))) n = l[+q.replace(/^(?:#|number\s+)/, '') - 1]; else if (q) n = l.find(x => `${x.title} ${x.body}`.toLowerCase().includes(q.toLowerCase())); else n = l[0];
      if (!n) return R(q ? `I couldn't find a note matching "${q}".` : 'You have no notes.');
      ctx.d.notes = ctx.d.notes.filter(x => x.id !== n.id); ctx.save(); return R(`Deleted note: "${n.body.slice(0, 80)}"`, { steps: [{ name: 'Delete note', status: 'done', verified: !ctx.d.notes.some(x => x.id === n.id) }] });
    }
    case 'doc_add': {
      need(ctx, 'notes'); ctx.d.docs = ctx.d.docs || []; const title = (m[1] || '').trim() || cap(m[2].trim().split(/\s+/).slice(0, 5).join(' '));
      ctx.d.docs.push({ id: id(), title, text: m[2].trim(), created: Date.now() }); ctx.save(); return R(`Saved **${title}** to your knowledge base. Ask me about it any time.`, { steps: [{ name: 'Save document', status: 'done', verified: true }] });
    }
    case 'perm_list': return R(`**Access I have right now**\n${bullets(Object.entries(PERMS).map(([k, v]) => `${v}: ${ctx.perms[k] ? 'allowed' : 'off'}`))}\nSay "allow web" or "revoke email access" to change any of these.`);
    case 'rem_bulk': { need(ctx, 'tasks'); const n = ctx.d.tasks.filter(t => t.remind && !t.done).length; ctx.d.tasks = ctx.d.tasks.filter(t => !t.remind || t.done); ctx.save(); return R(n ? `Cleared ${n} reminder${n > 1 ? 's' : ''}.` : 'You have no active reminders.'); }
    case 'routine_help': return R('A routine runs several commands in one go. Create one like this:\n**create routine morning: summarize today; list my tasks**\nThen run it with **run routine morning**.');
    case 'clear_sample': clearSample(ctx.d); ctx.save(); return R('Sample data removed. Your own items were left untouched.');
    case 'help': return R(HELP);
    case 'greet': { const hh = new Date(Date.now() - ctx.off * 60000).getUTCHours(); const open = ctx.d.tasks.filter(t => !t.done).length, un = ctx.d.emails.filter(e => e.folder === 'inbox' && !e.read).length; return R(`${hh < 12 ? 'Good morning' : hh < 17 ? 'Good afternoon' : 'Good evening'}, ${userFirst(ctx)}! You have ${open} open task${open === 1 ? '' : 's'} and ${un} unread email${un === 1 ? '' : 's'}. Say **"summarize today"** for the full picture, or ask me anything.`); }
    case 'thanks': return R("Anytime. What's next?");
    case 'smalltalk': {
      const q = text.toLowerCase(), who = userFirst(ctx);
      if (/how are you|how'?s it going|how do you do/.test(q)) return R(`Doing well, thanks for asking, ${who}. What shall we tackle?`);
      if (/what'?s up|whats up/.test(q)) return R(`Ready when you are, ${who}. Say **"summarize today"** or tell me what you need.`);
      if (/name/.test(q)) return R("I'm SamAI, but Sam is fine.");
      if (/made|created|built|developed|trained/.test(q)) return R("I'm SamAI, a personal assistant that runs on your own machine. There's no outside AI service behind me.");
      if (/\b(?:ai|bot|robot|human|real|chatgpt|gpt)\b/.test(q)) return R("I'm an AI assistant, and I run on your own machine rather than in someone else's cloud.");
      return R(`Take care, ${who}. Your tasks and reminders will be here when you're back.`);
    }
    case 'summ_text': {
      if (ctx.llm) { try { const a = await askLLM(ctx, 'Summarise the following text in 3 short bullet points:\n' + m[1].slice(0, 6000)); return R(`**Summary**\n${a}${LLM_NOTE}`, { steps: [{ name: 'Summarise with local model', status: 'done' }] }); } catch { /* fall back */ } }
      return R(`**Summary**\n${summarize(m[1], 3)}`, { steps: [{ name: 'Extractive summary', status: 'done', verified: true }] });
    }
    case 'llm_ask': case 'gen': {
      // "why ...", "how do ...", "compare ...", "explain like ..." are questions, not writing jobs: answer them from knowledge, the model, then the web (this also works when no model is installed)
      if (route === 'gen' && /^(?:please\s+)?(?:why\s|how (?:can|do|does|should|would|is|are)\s|compare\s|explain (?:like|in simple)|give me (?:some )?(?:tips|examples))/i.test(text)) return skillKnowledge(ctx, text);
      if (!ctx.llm) { if (route === 'llm_ask') return R('The local AI model is off. Turn it on in Settings → Local AI model, then ask again.'); const pb = phrasebook(text); if (pb) return R(`**${pb}**`, { steps: [{ name: 'Offline phrasebook', status: 'done' }] }); return R('Writing, rewriting and translating need the local AI model, which is off. Turn it on in Settings → Local AI model. I can still do tasks, email drafts, calendar, notes and quick facts.'); }
      try { const a = await askLLM(ctx, route === 'llm_ask' ? m[1] : text); return R(a + LLM_NOTE, { steps: [{ name: 'Ask local model', status: 'done' }] }); }
      catch (e) { return R(`The local model could not answer: ${e.message}.`, { steps: [{ name: 'Ask local model', status: 'failed', error: e.message }] }); }
    }
    case 'fetch': return skillAutomation(ctx, text, 'fetch', m);
    case 'email_refine': {
      need(ctx, 'email'); const dr = ctx.d.emails.filter(e => e.folder === 'drafts').sort((a, b) => b.date - a.date)[0]; if (!dr) return R('There is no draft to revise.');
      const w = m[1].toLowerCase();
      if (/casual|friendly/.test(w)) dr.body = dr.body.replace(/^Dear /, 'Hi ').replace(/Please let me know if you need anything from my side\.\n\nBest regards,/, 'Thanks,');
      else if (/formal|polite/.test(w)) dr.body = dr.body.replace(/^Hi /, 'Dear ').replace(/\nThanks,\n/, '\nBest regards,\n');
      else dr.body = dr.body.split('\n').filter(l => !/^Please let me know if you need anything|^I'll make sure/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n');
      dr.date = Date.now(); ctx.save(); pending.set(ctx.uid, { kind: 'send_email', data: { id: dr.id }, exp: Date.now() + 6e5 });
      return R(`${showDraft(dr)}\n\nSay **"send it"** when you're happy.`);
    }
    case 'email_send': { need(ctx, 'email'); const dr = ctx.d.emails.filter(e => e.folder === 'drafts').sort((a, b) => b.date - a.date)[0]; if (!dr) return R('There is no draft to send.'); pending.set(ctx.uid, { kind: 'send_email', data: { id: dr.id }, exp: Date.now() + 6e5 }); return R(`${showDraft(dr)}\n\nSend this now? Say **"yes"** to confirm.`); }
    case 'email_reply': return skillEmail(ctx, text, 'reply');
    case 'email_sum': return withSync(ctx, () => skillEmail(ctx, text, 'summary'));
    case 'email_draft': return skillEmail(ctx, text, 'draft');
    case 'email_read': return skillEmail(ctx, text, 'read');
    case 'email_list': return withSync(ctx, () => skillEmail(ctx, text, 'list'));
    case 'msg_read': return skillMessage(ctx, text, 'read');
    case 'msg_send': return skillMessage(ctx, text, 'send');
    case 'summ_msgs': return skillMessage(ctx, text, 'read');
    case 'call_log': return skillCall(ctx, text, 'log');
    case 'call': return skillCall(ctx, text, 'dial');
    case 'contact': return skillContact(ctx, text);
    case 'brief': return skillBriefing(ctx, text);
    case 'event_add': return skillEvent(ctx, text, 'add');
    case 'event_list': return skillEvent(ctx, text, 'list');
    case 'timer': return skillReminder(ctx, text, 'timer');
    case 'rem_cancel': return skillReminder(ctx, text, 'cancel');
    case 'rem_list': return skillReminder(ctx, text, 'list');
    case 'rem_add': return skillReminder(ctx, text, 'add');
    case 'task_bulk': {
      need(ctx, 'tasks'); const mode = /^(?:please\s+)?(?:mark|set)/i.test(text) ? 'complete_all' : m[1] ? 'done' : 'all';
      const n = mode === 'done' ? ctx.d.tasks.filter(t => t.done).length : mode === 'all' ? ctx.d.tasks.length : ctx.d.tasks.filter(t => !t.done).length;
      if (!n) return R('There are no matching tasks.');
      pending.set(ctx.uid, { kind: 'clear_tasks', data: { mode }, exp: Date.now() + 6e4 });
      return R(`${mode === 'complete_all' ? 'Mark' : 'Delete'} ${n} task${n > 1 ? 's' : ''}${mode === 'complete_all' ? ' as done' : ''}? Say "yes" to confirm.`);
    }
    case 'task_done': return skillTask(ctx, text, 'complete');
    case 'task_del': return skillTask(ctx, text, 'delete');
    case 'task_add': return skillTask(ctx, text, 'add');
    case 'task_list': case 'summ_tasks_msgs': return skillTask(ctx, text, 'list');
    case 'note_add': return skillNote(ctx, text, 'add');
    case 'note_search': return skillNote(ctx, text, 'search');
    case 'note_list': return skillNote(ctx, text, /summar/i.test(text) ? 'summary' : 'list');
    case 'mem_save': return skillMemory(ctx, text, 'save');
    case 'mem_forget': return skillMemory(ctx, text, 'forget');
    case 'mem_list': return skillMemory(ctx, text, 'list');
    case 'file_create': case 'file_append': case 'file_list': case 'file_read': case 'file_delete': case 'routine_create': case 'routine_list': case 'search': case 'open':
      return skillAutomation(ctx, text, route === 'open' || route === 'search' ? route : route, m);
    case 'routine_run': return skillAutomation(ctx, text, 'routine_run', m);
  }
  return null;
}

// Politeness / address fillers carry no meaning for routing: "hey sam, pls can you show my permissions"
const FILLER = /^(?:(?:hey|hi|hello|ok|okay|yo)\s+sam\b[,:!.]?\s*|sam\b[,:]\s*|(?:pls|plz|please|kindly|just|quickly)\b[,]?\s+|(?:can|could|would|will)\s+you\s+(?:please\s+)?(?:just\s+)?|i(?:'d| would)? (?:want|like|need) you to\s+(?!know\b)|go ahead and\s+)+/i;
const stripFiller = t => { const r = String(t).replace(FILLER, '').trim(); return r.length > 2 ? r : t; };
function classify(ctx, text) {
  text = stripFiller(text);
  for (const r of ROUTES) {
    if (r.test) { const hit = r.test(ctx, text); if (hit) return { route: r.n, m: hit }; continue; }
    if (r.guard && !r.guard(text)) continue;
    const m = text.match(r.re); if (m) return { route: r.n, m };
  }
  return { route: 'knowledge', m: null };
}

async function handleOne(ctx, text, noParse = false) {
  text = stripFiller(text);
  const { route, m } = classify(ctx, text);
  if (route === 'knowledge' && ctx.llmParse && !noParse && text.length <= 400 && !quickKnown(text)) {
    try {
      const cmd = await parseWithModel(ctx, text);
      if (cmd) {
        const o = await handleOne(ctx, cmd, true);
        o.reply = `Understood as: "${cmd}"\n\n${o.reply}`; o.interpreted = cmd;
        o.steps = [{ name: 'Interpret request with local model', status: 'done' }, ...(o.steps || [])];
        return o;
      }
    } catch { /* model unavailable: continue with normal handling */ }
  }
  let out;
  try {
    out = (await execute(ctx, text, route, m)) || (await skillKnowledge(ctx, text));
    pushAudit(ctx, text, route, true);
  } catch (e) {
    pushAudit(ctx, text, route, false);
    if (e instanceof Denied) { return R(`I don't have access to **${PERMS[e.perm]}** yet. Say **"allow ${e.perm} access"** or switch it on in Settings → Access, and I'll do it.`, { needs: e.perm, steps: [{ name: 'Check permission', status: 'failed', error: 'access not granted' }] }); }
    out = R(`Something went wrong while doing that (${e.message}). Nothing was changed${route === 'knowledge' ? '' : ' unless shown in the steps'}. Try rephrasing, or break it into smaller steps.`, { steps: [{ name: route, status: 'failed', error: e.message }] });
  }
  out.intent = route; return out;
}

// Common misspellings (study and tech words) fixed before the question is understood or searched.
const TYPOS = { stratagies: 'strategies', stratagy: 'strategy', stratgies: 'strategies', stratgy: 'strategy', strategys: 'strategies', defination: 'definition', definations: 'definitions', diffrence: 'difference', differnce: 'difference', diference: 'difference', diffrences: 'differences', explaination: 'explanation', explian: 'explain', explane: 'explain', algorithem: 'algorithm', algoritm: 'algorithm', algorthm: 'algorithm', algorithim: 'algorithm', programing: 'programming', programmning: 'programming', langauge: 'language', languege: 'language', langauges: 'languages', databse: 'database', datbase: 'database', databsae: 'database', funtion: 'function', fucntion: 'function', functoin: 'function', funtional: 'functional', functinal: 'functional', exampel: 'example', exmaple: 'example', examlpe: 'example', comparision: 'comparison', enviroment: 'environment', developement: 'development', managment: 'management', arcitecture: 'architecture', architechture: 'architecture', architecure: 'architecture', authentification: 'authentication', authetication: 'authentication', inheritence: 'inheritance', polymorhism: 'polymorphism', polymorphisim: 'polymorphism', abstaction: 'abstraction', encapsulaton: 'encapsulation', pyhton: 'python', phyton: 'python', pythn: 'python', pytohn: 'python', javascipt: 'javascript', javscript: 'javascript', tesing: 'testing', testng: 'testing', softwre: 'software', sofware: 'software', requirments: 'requirements', requirment: 'requirement', analyis: 'analysis', analysys: 'analysis', analyist: 'analyst', analist: 'analyst', analysts_: '', evalution: 'evaluation', recursoin: 'recursion', recurssion: 'recursion', complexety: 'complexity', complexcity: 'complexity', netwrok: 'network', netwroks: 'networks', operting: 'operating', opertaing: 'operating', maching: 'machine', machin: 'machine', learing: 'learning', leaning: 'learning', artifical: 'artificial', intellgence: 'intelligence', inteligence: 'intelligence', secuirty: 'security', securty: 'security', protocal: 'protocol', protocol_: '', interveiw: 'interview', intervew: 'interview', resumee: 'resume', carrer: 'career', calender: 'calendar', calandar: 'calendar', recieve: 'receive', beleive: 'believe', thier: 'their', wich: 'which', waht: 'what', whta: 'what', hte: 'the', teh: 'the', abt: 'about', plz: 'please', pls: 'please', govenment: 'government', goverment: 'government', econmy: 'economy', ecnomy: 'economy', politcal: 'political', polotical: 'political', presedent: 'president', pime: 'prime', ministor: 'minister' };
const TYPO_RE = new RegExp('\\b(' + Object.keys(TYPOS).filter(k => TYPOS[k]).join('|') + ')\\b', 'gi');
const fixTypos = t => t.replace(TYPO_RE, m => { const r = TYPOS[m.toLowerCase()]; return m[0] === m[0].toUpperCase() && m[0] !== m[0].toLowerCase() ? r[0].toUpperCase() + r.slice(1) : r; });

async function handle(ctx, input, nested = false) {
  let text = String(input || '').trim().slice(0, 4000).replace(/\b(?:remained|remaind|reminde|remide|remnd|rimind|remined)\s+me\b/gi, 'remind me').replace(/\bsec\b/gi, 'sec')
    .replace(/^(?:wt|wat|wht|whts|wats)\b/i, 'what').replace(/\b(?:froantend|fronend|frontned|fronted|frount ?end|front-end)\b/gi, 'frontend').replace(/\b(?:backed developer|bakend|backnd|back-end)\b/gi, m => /developer/i.test(m) ? 'backend developer' : 'backend');
  text = fixTypos(text);
  if (!text) return R('I am listening. What can I do for you?');
  ctx.depth = ctx.depth || 0;
  // pending confirmation / follow-up
  const p = pending.get(ctx.uid);
  if (p && p.exp < Date.now()) pending.delete(ctx.uid);
  const pp = pending.get(ctx.uid);
  if (pp && !nested) {
    const yes = /^(?:yes|yep|yeah|yup|y|ok|okay|sure|confirm|confirmed|send(?: it| it now| now)?|yes,? send(?: it)?|go ahead|do it|please do|proceed)[\s.!]*$/i.test(text), no = /^(?:no|nope|n|cancel(?: it)?|stop|don'?t(?: send)?(?: it)?|never ?mind|discard(?: it)?)[\s.!]*$/i.test(text);
    if (['send_email', 'send_message', 'delete_file', 'wipe_memory', 'clear_tasks'].includes(pp.kind)) {
      if (yes) {
        pending.delete(ctx.uid); let r;
        if (pp.kind === 'send_email') { need(ctx, 'email'); r = await doSendEmail(ctx, pp.data.id); }
        else if (pp.kind === 'send_message') r = doSendMessage(ctx, pp.data.id);
        else if (pp.kind === 'delete_file') { Tl.files.remove(ctx.root, ctx.uid, pp.data.name); r = R(`Deleted ${pp.data.name}.`, { steps: [{ name: 'Delete file', status: 'done', verified: !Tl.files.exists(ctx.root, ctx.uid, pp.data.name) }] }); }
        else if (pp.kind === 'clear_tasks') { const n0 = ctx.d.tasks.length; if (pp.data.mode === 'complete_all') ctx.d.tasks.forEach(t => { if (!t.done) { t.done = true; t.doneAt = Date.now(); } }); else if (pp.data.mode === 'done') ctx.d.tasks = ctx.d.tasks.filter(t => !t.done); else ctx.d.tasks = []; ctx.save(); r = R(pp.data.mode === 'complete_all' ? 'All open tasks marked done.' : `Removed ${n0 - ctx.d.tasks.length} task(s).`); }
        else { ctx.d.memory.length = 0; ctx.save(); r = R('All remembered items erased.'); }
        r.intent = 'confirm'; pushAudit(ctx, text, pp.kind, true); return r;
      }
      if (no) { pending.delete(ctx.uid); return Object.assign(R(pp.kind === 'send_email' ? 'Okay, I kept it in Drafts and did not send it.' : pp.kind === 'send_message' ? 'Okay, not sent. It stays as a draft.' : 'Okay, cancelled.'), { intent: 'confirm' }); }
      // anything else: fall through to normal handling; keep pending alive
    } else if (!no && classify(ctx, text).route !== 'knowledge') {
      pending.delete(ctx.uid);
    } else if (!no) {
      if (pp.kind === 'reminder_when') { const w = parseWhen(text, ctx.off); if (w) { pending.delete(ctx.uid); return createReminder(ctx, pp.data.text, w.date); } }
      else if (pp.kind === 'event_when') { const w = parseWhen(text, ctx.off, { defaultHour: 10 }); if (w) { pending.delete(ctx.uid); return createEvent(ctx, pp.data.text, w.date, pp.data.dur, pp.data.loc); } }
      else if (pp.kind === 'email_to') { if (/\?|^(?:who|what|why|how|when|where|which|can|could|is|are|do|does|did|tell|explain)\b/i.test(text) || text.trim().split(/\s+/).length > 5) { pending.delete(ctx.uid); return handle(ctx, text, true); } pending.delete(ctx.uid); return handle(ctx, pp.data.text.replace(/\s+to\s*$/i, '').replace(/(e-?mail|mail)\s*/i, '$1 to ' + text + ' ').trim(), true); }
      else if (pp.kind === 'email_addr') {
        const em = (text.match(/\S+@\S+\.\S+/) || [''])[0];
        if (em) { pending.delete(ctx.uid); ctx.d.contacts.push({ id: id(), name: N.titleCase(pp.data.name), phone: '', email: em, notes: '' }); ctx.save(); return handle(ctx, pp.data.text, true); }
      } else if (pp.kind === 'email_topic') { pending.delete(ctx.uid); return handle(ctx, `draft an email to ${pp.data.recipient} saying ${text}`, true); }
    } else { pending.delete(ctx.uid); return R('Okay, cancelled.'); }
  }
  const parts = nested ? [text] : splitCommands(text);
  if (parts.length === 1) return handleOne(ctx, text);
  const outs = [];
  for (const part of parts) outs.push(await handleOne(ctx, part));
  return {
    reply: outs.map((o, i) => `**${i + 1}. ${cap(parts[i])}**\n${o.reply}`).join('\n\n'),
    steps: outs.flatMap(o => o.steps || []), actions: outs.flatMap(o => o.actions || []), intent: 'multi',
    plan: parts.map((p, i) => ({ command: p, intent: outs[i].intent })),
  };
}

module.exports = { doSendEmail, doSendMessage, handle, seed, PERMS, DEFAULT_PERMS, clearSample, id, splitCommands, classify };
