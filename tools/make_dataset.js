'use strict';
// Generates a VERIFIED fine-tuning dataset from SamAI's own engine.
//   node tools/make_dataset.js          -> train/data/{train,valid,test}.jsonl
// Every target command is run through the real router; examples whose command is not routed to the intended
// skill are dropped. The test split uses phrasings that never appear in training (honest generalisation check).
const fs = require('fs'), path = require('path');
const { classify } = require('../lib/agent');
const { PARSER_SYSTEM, ANSWER_SYSTEM } = require('../lib/prompts');
const K = require('../lib/knowledge');

let seed = +process.env.SEED || 1337;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296); // deterministic
const pick = a => a[Math.floor(rnd() * a.length)];
const ctx = { d: { routines: [] } };

const S = {
  task: ['send the invoice to the client', 'book flight tickets', 'renew my passport', 'buy groceries', 'call the plumber', 'submit the expense report', 'water the plants', 'prepare slides for the demo', 'pay the electricity bill', 'back up my laptop', 'reply to the landlord', 'update my resume', 'order a birthday cake', 'return the library books', 'finish the quarterly review', 'pick up the dry cleaning', 'cancel the gym membership', 'schedule the car service', 'write the project summary', 'check the server logs'],
  when: ['tomorrow at 5pm', 'tomorrow morning', 'today at 6pm', 'on friday at 3pm', 'next monday at 10am', 'in 2 hours', 'in 30 minutes', 'tonight', 'on 5 dec at 9am', 'tomorrow evening', 'on saturday at 11am'],
  name: ['Priya', 'Raj', 'Ananya', 'Vikram', 'Meera', 'Neha', 'Arjun', 'Kavya', 'Rohan', 'Sara'],
  topic: ['the Q3 report', 'tomorrow\'s meeting', 'the project deadline', 'my leave request', 'the invoice', 'dinner plans', 'the new proposal', 'the budget review', 'the client feedback'],
  msg: ['I will be 10 minutes late', 'thanks for your help', 'please send the report by Friday', 'let us meet at 4', 'I have reviewed the document', 'I am running behind schedule', 'the files are ready'],
  site: ['youtube', 'gmail', 'github', 'maps', 'calendar', 'drive', 'whatsapp'],
  n: ['5', '10', '15', '20', '45'], fact: ["my sister's birthday is 12 March", 'I prefer window seats', 'my gym day is Wednesday', 'the spare key is with my neighbour', 'I am allergic-free but dislike mushrooms', 'my favourite tea is masala chai'],
  note: ['ideas for the demo video', 'ask about the lease renewal', 'try the new cafe near the office', 'compare laptop prices', 'read the paper on retrieval'],
  title: ['meeting with {name}', 'lunch with {name}', 'call with {name}', 'doctor appointment', 'interview with {name}', 'team standup', 'project review meeting'],
};
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k]).replace(/\s+/g, ' ').replace(/\s+([,.?!])/g, '$1').trim();
const slots = (need) => { const v = {}; for (const k of ['task', 'when', 'name', 'topic', 'msg', 'site', 'n', 'fact', 'note']) v[k] = pick(S[k]); v.title = fill(pick(S.title), v); return v; };

// intent: canonical template, expected router skill, messy phrasings (train) and unseen phrasings (test)
const INTENTS = [
  { id: 'add_task', route: 'task_add', canon: 'add task {task} {when}', train: ['i should {task} {when}', 'put {task} on my to-do list {when}', 'can you add {task} to my tasks {when}', 'got to {task} {when}, add it to the list', 'add a todo for {task} {when}', 'i have to {task} {when} so track it', 'make sure {task} is on my list {when}'], test: ['track this as a task: {task} {when}', 'pls log a to do - {task} {when}', 'something i must get done: {task} {when}'] },
  { id: 'reminder', route: 'rem_add', canon: 'remind me to {task} {when}', train: ["don't let me forget to {task} {when}", 'nudge me to {task} {when}', 'i keep forgetting, tell me to {task} {when}', 'ping me {when} so i {task}', 'give me a heads up {when} to {task}', 'alert me {when}: {task}'], test: ['could you prompt me to {task} {when}', 'make a note to buzz me {when} about this: {task}', 'shout at me {when} to {task}'] },
  { id: 'event', route: 'event_add', canon: 'schedule {title} {when}', train: ['block time for {title} {when}', "i've got {title} {when}, put it on my calendar", 'set up {title} {when}', 'can you book {title} {when}', 'pencil in {title} {when}', 'add {title} to my calendar {when}'], test: ['reserve a slot for {title} {when}', 'my calendar needs {title} {when}', 'lock in {title} {when}'] },
  { id: 'email', route: 'email_draft', canon: 'draft an email to {name} about {topic} saying {msg}', train: ['write to {name} regarding {topic}, tell them {msg}', 'shoot {name} a mail about {topic} and say {msg}', 'compose a note for {name} on {topic}: {msg}', 'i need to email {name} about {topic} - {msg}', 'mail {name} regarding {topic} saying {msg}', 'prepare an email for {name} about {topic} to say {msg}'], test: ['could you put together an email to {name} about {topic} letting them know {msg}', 'pls write {name} an email re {topic}: {msg}', 'get an email ready for {name} on {topic} saying {msg}'] },
  { id: 'message', route: 'msg_send', canon: 'message {name}: {msg}', train: ['text {name} that {msg}', 'let {name} know {msg}', 'send {name} a quick message saying {msg}', 'tell {name} {msg} by message', 'ping {name} on sms: {msg}', 'drop {name} a text - {msg}'], test: ['whatsapp-style note to {name}: {msg}', 'quick text for {name}, {msg}', 'inform {name} via message that {msg}'] },
  { id: 'call', route: 'call', canon: 'call {name}', train: ['get {name} on the phone', 'ring up {name}', 'i need to speak with {name} right now, dial', 'dial {name} for me', 'phone {name} please', 'can you call up {name}'], test: ['place a call to {name}', 'connect me with {name} by phone', 'i want to talk to {name}, make the call'] },
  { id: 'brief_today', route: 'brief', canon: 'summarize today', train: ["what's my day look like", 'give me the rundown for the day', 'catch me up on everything', 'what do i need to know today', 'brief me on my day', 'walk me through today', 'what is on my plate right now'], test: ['overview of my day please', 'tell me what today holds', 'run me through everything happening today'] },
  { id: 'brief_tomorrow', route: 'brief', canon: 'summarize tomorrow', train: ["what's lined up for tomorrow", 'prep me for tomorrow', 'give me a preview of tomorrow', 'what does tomorrow look like', 'brief me about tomorrow'], test: ['rundown of tomorrow please', 'what should i expect tomorrow overall'] },
  { id: 'check_mail', route: 'email_list', canon: 'check my emails', train: ['anything new in my inbox?', 'did anyone write to me?', 'see if i got mail', 'any new mail for me', 'what is in my inbox', 'look at my email'], test: ['has anybody emailed me', 'show whatever came into my mailbox', 'inbox status please'] },
  { id: 'read_mail', route: 'email_read', canon: 'read my latest email', train: ['what did the last email say', 'open my most recent mail', 'read me the newest email', 'show the latest message in my inbox mail'], test: ['let me hear the newest email', 'open the freshest email'] },
  { id: 'list_tasks', route: 'task_list', canon: 'show my tasks', train: ["what's left on my plate", 'what do i still need to get done', "list what's pending", 'show me my to-do list', 'what tasks are open'], test: ['what remains on my todo list', 'which tasks have i not finished'] },
  { id: 'calendar', route: 'event_list', canon: "what's on my calendar {span}", train: ['am i free {span}', 'what meetings are coming up {span}', 'do i have appointments {span}', 'show my schedule for {span}', 'what is planned {span} on my calendar'], test: ['anything booked {span} in my calendar', 'tell me my meetings {span}'], spans: ['today', 'tomorrow', 'this week'] },
  { id: 'memory', route: 'mem_save', canon: 'remember that {fact}', train: ['keep in mind that {fact}', 'make a mental note: {fact}', 'please store this fact: {fact}', 'i want you to know that {fact}', 'file away that {fact}'], test: ['for future reference {fact}', 'memorise this about me: {fact}'] },
  { id: 'note', route: 'note_add', canon: 'note: {note}', train: ['jot down {note}', 'write this down: {note}', 'capture a quick note on {note}', 'save a note about {note}'], test: ['scribble {note} into my notes', 'add to my notebook: {note}'] },
  { id: 'timer', route: 'timer', canon: 'set a timer for {n} minutes', train: ['countdown {n} minutes', 'start a {n} minute timer', 'time {n} minutes for me', 'let me know when {n} minutes are up'], test: ['{n} minute countdown please', 'can you time {n} minutes'] },
  { id: 'done', route: 'task_done', canon: 'mark {task} as done', train: ['i finished {task}', '{task} is done now', 'tick off {task}', 'i have completed {task}', 'consider {task} finished'], test: ['{task} - all done', 'cross {task} off my list'] },
  { id: 'delete_task', route: 'task_del', canon: 'delete task {task}', train: ['get rid of the {task} task', 'drop {task} from my list', 'remove the task about {task}', 'i no longer need the task {task}'], test: ['scrap the {task} task', 'take {task} off my tasks entirely'] },
  { id: 'open', route: 'open', canon: 'open {site}', train: ['take me to {site}', 'launch {site} for me', 'pull up {site}', 'go to {site}', 'bring up {site}'], test: ['can you open up {site}', 'switch me over to {site}'] },
  { id: 'free', route: 'event_free', canon: 'am i free {span}', train: ['do i have time {span}', 'am i busy {span}', 'is my calendar open {span}', 'will i be available {span}'], test: ['are we free {span}', 'am i occupied {span}'], spans: ['tomorrow afternoon', 'tomorrow', 'today', 'on friday', 'tomorrow morning'] },
  { id: 'next_meeting', route: 'event_next', canon: "what's my next meeting", train: ['when is my next meeting', 'what is my next appointment', 'tell me my next event', 'show my next call'], test: ['when is my next event', "what's the next meeting i have"] },
  { id: 'move_event', route: 'event_move', canon: 'move {title} to {when}', train: ['reschedule {title} to {when}', 'push {title} to {when}', 'shift {title} to {when}', 'postpone {title} to {when}'], test: ['can you move {title} to {when}', 'please reschedule {title} to {when}'] },
  { id: 'next_action', route: 'next_action', canon: 'what should i do next', train: ['what should i work on now', "what's my top priority", 'where do i start', "what's most urgent"], test: ['what should i tackle first', 'what is next for me'] },
  { id: 'countdown', route: 'countdown', canon: 'how many days until {when_d}', train: ['days left until {when_d}', 'how long until {when_d}', 'how many days till {when_d}'], test: ['how many days to {when_d}', 'days until {when_d}'] },
  { id: 'search_mail', route: 'email_search', canon: 'find emails about {topic}', train: ['search my mail for {topic}', 'show emails about {topic}', 'look for emails regarding {topic}', 'mail from {name}'], test: ['find me all emails about {topic}', 'show mail from {name}'] },
  { id: 'mark_read', route: 'email_markread', canon: 'mark all emails as read', train: ['mark my inbox as read', 'set all mail as read', 'mark all as read'], test: ['please mark everything read in my mail', 'mark all my emails read'] },
  { id: 'recap', route: 'recap', canon: 'what did i do {rd}', train: ['what have i completed {rd}', 'what did i finish {rd}', 'what did i get done {rd}'], test: ['what have i done {rd}', 'show me what i accomplished {rd}'], spans: [] },
  { id: 'perm_list', route: 'perm_list', canon: 'what can you access', train: ['what permissions do you have', 'which access have i given you', 'show my permissions', 'what are you allowed to do'], test: ['what access do you have', 'list my permissions'] },
  { id: 'revoke_all', route: 'perm', canon: 'revoke all access', train: ['turn off all access', 'disable all access', 'deny everything'], test: ['revoke all of your access', 'turn off all your access'] },
  { id: 'missed', route: 'call_log', canon: 'any missed calls', train: ['did anyone ring me', 'who tried calling me', 'show calls i missed', 'were there any calls i did not pick up'], test: ['missed any calls today', 'has someone tried to phone me'] },
];
const NONE_Q = ['what is photosynthesis', 'tell me a joke', 'who wrote hamlet', 'explain how vaccines work', 'how are you doing', 'write a poem about rain', 'translate hello into french', "what's 15% of 80", 'why is the sky blue', 'what is the capital of australia', 'give me tips for a job interview', 'how does a transformer model work', 'suggest a name for my dog', 'compare python and javascript', 'what should i cook tonight', 'is it healthy to fast', 'explain recursion simply', 'who was the first person on the moon', 'how do i stay motivated', 'what is the meaning of life', 'rewrite this sentence to sound polite: give me the file', 'what is inflation', 'convert 10 miles to km', 'how many continents are there', 'recommend a good book on habits', 'why do cats purr', 'describe how compound interest works', 'what is the speed of light'];

const noise = s => {
  let r = rnd();
  if (r < 0.2) s = s.toLowerCase();
  else if (r < 0.3) s = 'hey sam, ' + s;
  else if (r < 0.38) s = 'pls ' + s;
  else if (r < 0.44) s = s + ' please';
  if (rnd() < 0.15) s = s.replace(/[.,?!:]/g, '');
  return s;
};
const mk = (user, assistant, system = PARSER_SYSTEM) => ({ messages: [{ role: 'system', content: system }, { role: 'user', content: user }, { role: 'assistant', content: assistant }] });

const stats = { generated: 0, droppedUnrouted: 0 };
function make(split, perIntent) {
  const out = [];
  for (const it of INTENTS) {
    const tpls = it[split];
    for (let i = 0; i < perIntent; i++) {
      const v = slots(); if (it.spans && it.spans.length) v.span = pick(it.spans); v.when_d = pick(['christmas', '25 december', 'new year', '1 january', 'halloween']); v.rd = pick(['today', 'yesterday', 'this week']);
      const canon = fill(it.canon, v), msg = noise(fill(pick(tpls), v));
      if (it.id === 'reminder' || it.id === 'event') { /* needs a time: always present via {when} */ }
      stats.generated++;
      const got = classify(ctx, canon).route;
      if (got !== it.route) { stats.droppedUnrouted++; stats.bad = stats.bad || {}; stats.bad[it.id + ':' + got] = (stats.bad[it.id + ':' + got] || 0) + 1; continue; }
      out.push(mk(msg, canon));
    }
  }
  const nNone = Math.round(perIntent * 4);
  for (let i = 0; i < nNone; i++) out.push(mk(noise(pick(NONE_Q)), 'NONE'));
  for (const t of K.kbTitles ? K.kbTitles() : []) { /* optional */ }
  return out;
}
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// grounded Q&A from the built-in knowledge base (teaches concise, accurate answers; same facts the app trusts)
function kbExamples() {
  const out = [];
  const { KB } = require('../lib/knowledge');
  for (const [title, , answer] of KB) {
    const t = title.replace(/\s*\(.*\)/, '');
    for (const q of [`what is ${t.toLowerCase()}`, `explain ${t.toLowerCase()}`, `tell me about ${t.toLowerCase()}`]) out.push(mk(q, answer, ANSWER_SYSTEM));
  }
  return out;
}

const train = shuffle([...make('train', 70), ...kbExamples()]);
const nVal = Math.round(train.length * 0.05);
const valid = train.splice(0, nVal);
const test = shuffle(make('test', 14));
const dir = path.join(__dirname, '..', 'train', 'data'); fs.mkdirSync(dir, { recursive: true });
const w = (n, a) => fs.writeFileSync(path.join(dir, n + '.jsonl'), a.map(x => JSON.stringify(x)).join('\n') + '\n');
w('train', train); w('valid', valid); w('test', test);

// Baseline: how often does the rule engine ALONE route the unseen test phrasings correctly?
let base = 0, total = 0, byRoute = {};
const expectedRoute = new Map(INTENTS.map(i => [i.id, i.route]));
for (const ex of test) {
  const user = ex.messages[1].content, target = ex.messages[2].content; if (target === 'NONE') continue;
  const want = classify(ctx, target).route, got = classify(ctx, user).route; total++; if (got === want) base++;
}
console.log(JSON.stringify({ train: train.length, valid: valid.length, test: test.length, generated: stats.generated, droppedUnrouted: stats.droppedUnrouted, dropped_detail: stats.bad || {},
  baseline_rule_engine_alone_on_unseen_phrasings: `${base}/${total} = ${(100 * base / total).toFixed(1)}%` }, null, 2));
