'use strict';
// Engine tests: run with `node test/engine.test.js`
const assert = require('assert');
const os = require('os'), path = require('path'), fs = require('fs');
const agent = require('../lib/agent');
const { parseWhen } = require('../lib/nlp');
const K = require('../lib/knowledge');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'samai-'));
const d = { tasks: [], reminders: [], events: [], notes: [], memory: [], emails: [], messages: [], calls: [], contacts: [], routines: [], docs: [], chat: [], audit: [] };
const sent = [];
const ctx = { uid: 'u1', user: { name: 'baLu', email: 'balu@example.com' }, d, off: -330, perms: { ...agent.DEFAULT_PERMS, web: false }, root, save() {}, depth: 0, sendMail: async m => sent.push(m) };
agent.seed(ctx);

let pass = 0, fail = 0;
async function t(name, input, check) {
  try { const r = await agent.handle(ctx, input); check(r); pass++; console.log('  ok  ', name); }
  catch (e) { fail++; console.log('  FAIL', name, '\n       input:', input, '\n       ', e.message); }
}
const has = (r, re) => assert.match(r.reply, re, 'reply was: ' + r.reply.slice(0, 300));

(async () => {
  // date parsing
  const w = parseWhen('call mom tomorrow at 6pm', -330); assert.ok(w && w.hasTime && w.rest === 'call mom'); pass++;
  const w2 = parseWhen('in 20 minutes', 0); assert.ok(Math.abs(w2.date - Date.now() - 20 * 60000) < 2000); pass++;
  assert.strictEqual(parseWhen('nothing to see here', 0), null); pass++;
  assert.strictEqual(K.naturalMath('what is 15% of 240').value, 36); pass++;
  assert.strictEqual(K.calc('2+3*4'), 14); assert.throws(() => K.calc('process.exit()')); pass += 2;

  await t('smalltalk: greet buddy', 'Hey buddy', r => has(r, /open task/));
  await t('smalltalk: how are you', 'how are you', r => has(r, /Doing well/));
  await t('smalltalk: identity', 'who made you', r => has(r, /runs on your own machine/));
  await t('capabilities phrasing', 'What you can able to do', r => has(r, /personal assistant/));
  await t('email without recipient asks who', 'email to', r => has(r, /Who should the email go to/));
  await t('email_to follow-up uses the name', 'Priya', r => has(r, /email to Priya/));
  await t('email to (again)', 'email to', r => has(r, /Who should/));
  await t('question cancels pending email_to', 'who made you', r => { has(r, /runs on your own machine/); assert.ok(!/email address/.test(r.reply)); });
  await t('briefing', 'summarize today', r => { has(r, /briefing for today/); has(r, /Q3/); has(r, /Product sync/); assert.ok(r.card.sections.length >= 4); });
  await t('briefing tomorrow', "brief me for tomorrow", r => has(r, /briefing for tomorrow/));
  await t('task add', 'add task finish the report by friday 5pm high priority', r => { has(r, /Added task: \*\*Finish the report/); assert.strictEqual(d.tasks.at(-1).priority, 'high'); assert.ok(d.tasks.at(-1).due); });
  await t('task list', 'show my tasks', r => has(r, /Finish the report/));
  await t('task done', 'mark finish the report as done', r => { has(r, /Marked done/); assert.ok(d.tasks.at(-1).done); });
  await t('reminder', 'remind me to call mom at 6pm', r => { has(r, /remind you to \*\*Call mom/); assert.ok(d.reminders.at(-1).at > Date.now()); });
  await t('reminder no time -> asks', 'remind me to water the plants', r => has(r, /When should I remind/));
  await t('reminder follow-up', 'tomorrow morning', r => has(r, /Water the plants/));
  await t('event', 'schedule meeting with Priya tomorrow at 3pm for 2 hours', r => { has(r, /Scheduled \*\*Meeting with Priya/); const e = d.events.at(-1); assert.strictEqual(e.end - e.start, 7200000); });
  await t('calendar', "what's on my calendar this week", r => has(r, /Product sync/));
  await t('email list', 'check my emails', r => has(r, /Q3 report/));
  await t('email summary', 'summarize my emails', r => has(r, /need.* a reply or action/));
  await t('email read', 'read email from Raj', r => has(r, /Invoice #4471/));
  await t('email draft', 'draft an email to Priya about the Q3 report asking for the revised numbers', r => { has(r, /Draft ready/); has(r, /Could you please share the revised numbers/); assert.strictEqual(d.emails.at(-1).folder, 'drafts'); });
  await t('email refine', 'make it more casual', r => has(r, /Hi Priya,/));
  await t('email not sent without confirm', 'hmm', r => assert.strictEqual(sent.length, 0));
  await t('email send needs confirm', 'send it', r => { /* 'hmm' went to knowledge; pending should survive */ });
  assert.strictEqual(sent.length, 1, 'send must happen after the confirmation'); assert.strictEqual(d.emails.at(-1).folder, 'sent'); pass++;
  await t('email reply', 'reply to Priya saying I will send it tomorrow', r => { has(r, /Re: Q3 report/); has(r, /I will send it tomorrow/); });
  await t('email cancel', 'no', r => has(r, /did not send/));
  await t('message', 'message Priya: running 5 minutes late', r => has(r, /Message drafted/));
  await t('message send', 'yes', r => { has(r, /Logged as sent/); assert.ok(r.actions[0].url.startsWith('https://wa.me/') || r.actions[0].url.startsWith('sms:')); });
  await t('call', 'call Raj', r => assert.ok(r.actions[0].url.startsWith('tel:+919800000002')));
  await t('missed calls', 'any missed calls', r => has(r, /Raj Mehta/));
  await t('note', 'note: ideas for the demo video', r => has(r, /Noted/));
  await t('note search', 'find my notes about demo', r => has(r, /demo video/));
  await t('memory save', "remember that my sister's birthday is 12 March", r => has(r, /I'll remember/));
  await t('memory recall', "when is my sister's birthday", r => has(r, /12 March/));
  await t('memory refuses secrets', 'remember my bank password is hunter2', r => has(r, /won't store passwords/));
  await t('memory forget', 'forget sister birthday', r => has(r, /Forgotten/));
  await t('permission denied (files)', 'create file todo.txt with milk and eggs', r => { has(r, /don't have access/); assert.strictEqual(r.needs, 'files'); });
  await t('grant', 'allow file access', r => has(r, /Granted/));
  await t('file create+verify', 'create file todo.txt with milk and eggs', r => { has(r, /Created \*\*todo.txt/); assert.strictEqual(r.steps[0].verified, true); });
  await t('file traversal blocked', 'create file ../../evil.txt with x', r => { assert.ok(!fs.existsSync(path.join(root, 'evil.txt'))); has(r, /went wrong|workspace|couldn/i); });
  await t('routine create', 'create routine wrapup: show my tasks; summarize tomorrow', r => has(r, /Saved routine/));
  await t('routine run', 'run wrapup routine', r => { has(r, /finished \(2 steps\)/); });
  await t('multi-step', 'add task buy milk and remind me at 8pm to take out trash', r => { assert.strictEqual(r.intent, 'multi'); has(r, /Added task/); has(r, /remind you/); });
  await t('knowledge', 'what is RAG?', r => has(r, /retrieval|Retrieval/));
  await t('knowledge 2', 'explain compound interest', r => has(r, /Compound interest/));
  await t('math', "what is 15% of 2400", r => has(r, /360/));
  await t('math 2', 'calculate (12 + 8) * 3 squared', r => has(r, /=/));
  await t('units', '72 kg to lb', r => has(r, /158\.7/));
  await t('temp', '100 f to c', r => has(r, /37\.78/));
  await t('live data honesty', "what's the weather in Pune", r => has(r, /live data/));
  await t('open', 'open youtube', r => assert.ok(r.actions[0].url.includes('youtube.com')));
  await t('web denied', 'summarize https://example.com', r => assert.strictEqual(r.needs, 'web'));
  await t('help', 'help', r => has(r, /SamAI/));
  await t('unknown topic is honest', 'who won the 1987 pottery festival in Zug', r => has(r, /don't have a confident offline answer/));
  await t('sample clear', 'clear sample data', r => { assert.ok(!d.emails.some(e => e.demo)); });


  // ---- regression tests from the tester review ----
  const fresh = () => { for (const k of ['tasks', 'reminders', 'events', 'emails', 'messages', 'calls', 'contacts', 'routines', 'notes']) d[k].length = 0; agent.seed(ctx); };
  fresh();
  await t('what do I have today -> briefing', 'what do I have today', r => has(r, /briefing for today/));
  await t("what's on tomorrow -> briefing", "what's on tomorrow", r => has(r, /briefing for tomorrow/));
  await t('plan my week', 'plan my week', r => has(r, /next 7 days/));
  await t('alarm', 'set an alarm for 7am', r => { has(r, /\*\*Alarm\*\*/); });
  await t('note this', 'note this: call plumber', r => has(r, /Noted/));
  await t('done with', 'done with review product launch checklist', r => has(r, /Marked done/));
  await t('call without number does not log', 'call mom', r => { has(r, /haven't placed or logged/); assert.ok(!d.calls.some(c => c.contact === 'mom')); });
  await t('ordinal email', 'open the second email', r => has(r, /Invoice #4471/));
  await t('latest email', 'read my latest email', r => has(r, /Q3 report/));
  await t('reply yes (bare)', 'reply yes', r => has(r, /Draft ready/));
  await t('thank-you email', 'help me write a thank you email to Priya', r => { has(r, /Subject: Thank you/); has(r, /Dear Priya,/); });
  await t('email by address uses contact', 'email priya@example.com about lunch saying lets meet at 1', r => { has(r, /To: Priya Sharma/); });
  await t('task text with email word is a task', 'create task to email Raj the report', r => has(r, /Added task/));
  // pending confirmation must NOT be hijacked by other commands
  await t('draft for confirm', 'draft an email to Raj about the invoice saying thanks', r => has(r, /Draft ready/));
  const before = sent.length;
  await t('unrelated "send an email" does not confirm', 'send an email to Raj', r => has(r, /What should the email/));
  assert.strictEqual(sent.length, before, 'must not send on a non-confirming command'); pass++;
  await t('cancel reminder does not cancel pending', 'cancel reminder drink water', r => has(r, /Cancelled reminder/));
  await t('fresh command beats stale follow-up', 'add task renew passport', r => has(r, /Added task/));
  // bulk ops need confirmation
  const nt = d.tasks.length;
  await t('bulk delete asks first', 'delete all tasks', r => has(r, /Say "yes"/));
  assert.strictEqual(d.tasks.length, nt); pass++;
  await t('bulk delete confirmed', 'yes', r => { has(r, /Removed/); assert.strictEqual(d.tasks.length, 0); });
  // knowledge precision
  await t('capital answer is focused', 'what is the capital of France', r => { has(r, /France Paris/); assert.ok(!/Germany/.test(r.reply)); });
  await t('no junk KB match', 'how many days in a week', r => assert.ok(!/Hydration/.test(r.reply)));
  await t('partial match is labelled', 'who is Albert Einstein', r => has(r, /Closest match|Relativity/));
  await t('no unknown nonsense answers', 'what is the airspeed of a swallow', r => has(r, /confident offline answer/));


  // ---- local model integration (mock model; no real LLM needed) ----
  const calls = [];
  ctx.llm = async msgs => { calls.push(msgs); const last = msgs[msgs.length - 1].content; if (/rewrite email drafts/.test(msgs[0].content)) return 'BAD OUTPUT'; return 'MODEL: ' + last.slice(0, 40); };
  await t('LLM answers unknown questions', 'what is the airspeed of a swallow', r => { has(r, /MODEL:/); has(r, /Answer from SamAI/); });
  await t('exact KB still wins (fast, no model call)', 'what is RAG?', r => { has(r, /Retrieval|retrieval/); assert.ok(!/MODEL:/.test(r.reply)); });
  await t('partial KB match goes to model', 'who is Albert Einstein', r => has(r, /MODEL:/));
  await t('ask ai prefix', 'ask ai: give me a pun about cats', r => has(r, /MODEL:/));
  await t('generation route', 'translate good morning into Hindi', r => has(r, /MODEL:/));
  const nTasks = d.tasks.length;
  await t('actions never go through the model', 'add task water plants', r => { has(r, /Added task/); assert.ok(!/MODEL:/.test(r.reply)); });
  assert.strictEqual(d.tasks.length, nTasks + 1); pass++;
  await t('bad model email rewrite is rejected -> template used', 'draft an email to Raj about the invoice saying thanks', r => { has(r, /Dear Raj,/); assert.ok(!/BAD OUTPUT/.test(r.reply)); });
  const sentBefore = sent.length;
  await t('model cannot confirm sends', 'ask ai: send the email now', r => has(r, /MODEL:/)); assert.strictEqual(sent.length, sentBefore); pass++;
  ctx.llm = async () => { throw new Error('cannot reach the model server (is Ollama running?)'); };
  await t('model failure degrades gracefully', 'what is the airspeed of a swallow', r => has(r, /confident offline answer/) && !/Ollama/.test(r.reply));
  await t('ask ai while failing reports clearly', 'ask ai: hello there', r => has(r, /could not answer/));
  delete ctx.llm;
  await t('ask ai when disabled explains how', 'ask ai: hi', r => has(r, /Settings → Local AI model/));
  await t('translate uses offline phrasebook without model', 'translate good morning into Hindi', r => has(r, /सुप्रभात/));
  await t('long generation without model explains', 'write a poem about rain', r => has(r, /local AI model/));


  // ---- model-assisted understanding (mock parser; the engine still does the work) ----
  ctx.llm = async () => 'MODEL ANSWER';
  ctx.llmParse = async msgs => { const u = msgs[1].content; if (/ring the dentist/.test(u)) return 'add task call the dentist tomorrow at 5pm'; if (/let it read files/.test(u)) return 'allow file access'; if (/forge confirm/.test(u)) return 'yes'; if (/gibberish cmd/.test(u)) return 'do the laundry now'; if (/wipe/.test(u)) return 'delete all tasks'; return 'NONE'; };
  const tBefore = d.tasks.length;
  await t('parser: messy phrasing becomes a real task', 'i really should ring the dentist tomorrow evening', r => { has(r, /Understood as: "add task call the dentist tomorrow at 5pm"/); has(r, /Added task/); assert.strictEqual(r.interpreted, 'add task call the dentist tomorrow at 5pm'); });
  assert.strictEqual(d.tasks.length, tBefore + 1); pass++;
  const filesBefore = ctx.perms.files;
  await t('parser cannot change permissions', 'please let it read files for me', r => { assert.ok(!/Understood as/.test(r.reply)); });
  assert.strictEqual(ctx.perms.files, filesBefore); pass++;
  await t('parser cannot fake a confirmation', 'draft an email to Raj about the invoice saying thanks', r => has(r, /Draft ready/));
  const s0 = sent.length;
  await t('parser output "yes" is ignored', 'forge confirm please', r => assert.ok(!/Sent to/.test(r.reply)));
  assert.strictEqual(sent.length, s0); pass++;
  await t('parser output that is not a real command is ignored', 'gibberish cmd', r => assert.ok(!/Understood as/.test(r.reply)));
  await t('parser NONE falls through to the model answer', 'what is the airspeed of a swallow', r => has(r, /MODEL ANSWER/));
  let parseCalls = 0; const keep = ctx.llmParse; ctx.llmParse = async m => { parseCalls++; return keep(m); };
  await t('instant answers skip the parser (no extra latency)', 'what is 12 * 12', r => has(r, /144/)); assert.strictEqual(parseCalls, 0); pass++;
  delete ctx.llm; delete ctx.llmParse;

  await t('reminder in seconds', 'set an alarm for 10seconds', r => has(r, /10 seconds/));
  await t('reminder typo tolerance', 'can remained me after 10 sec to drink water', r => has(r, /drink water[\s\S]*10 seconds/i));
  await t('news without web access says so', 'latest news about crypto and geopolitics', r => has(r, /web access/i));

  { const { classify } = agent; const c0 = { d: { routines: [] } };
    for (const [q, route] of [['hey sam, pls show my permissions', 'perm_list'], ['pls can you show my tasks', 'task_list'], ["don't let me forget to finish the quarterly review tonight", 'rem_add'], ['give me a heads up in 30 minutes to schedule the car service', 'rem_add'], ['drop pay the electricity bill from my list', 'task_del'], ['let me know when 20 minutes are up', 'timer'], ['did anyone write to me?', 'email_list'], ['did anyone ring me', 'call_log'], ['open my most recent mail', 'email_read'], ['what does tomorrow look like', 'brief'], ['i want you to know that my gym day is Wednesday', 'mem_save'], ['shoot Kavya a mail about the budget review and say let us meet at 4', 'email_draft'], ['let Rohan know let us meet at 4', 'msg_send']]) {
      try { assert.strictEqual(classify(c0, q).route, route); pass++; console.log('  ok   routes: ' + q); } catch (e) { fail++; console.log('  FAIL routes:', q, '->', classify(c0, q).route, 'expected', route); } }
    for (const q of ['give me tips for a job interview', 'why do cats purr', 'how do i stay motivated']) {
      const r = classify(c0, q).route; if (['knowledge', 'gen', 'chitchat'].includes(r)) { pass++; console.log('  ok   not misrouted: ' + q); } else { fail++; console.log('  FAIL not misrouted:', q, '->', r); } } }

  console.log(`\n${pass} passed, ${fail} failed`);
  fs.rmSync(root, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
