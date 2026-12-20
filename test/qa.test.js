'use strict';
// Question-and-answer regression: many kinds of user questions must give the RIGHT answer (or correctly say it needs the web), never a wrong one.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const agent = require('../lib/agent');
const ask = async q => {
  const d = { tasks: [], reminders: [], events: [], notes: [], memory: [], emails: [], messages: [], calls: [], contacts: [], routines: [], docs: [], chat: [], audit: [] };
  return (await agent.handle({ uid: 'u', user: { name: 'Bala', email: 'b@example.com' }, d, off: 330, perms: { ...agent.DEFAULT_PERMS, web: false }, root: fs.mkdtempSync(path.join(os.tmpdir(), 'qa-')), save() {}, depth: 0 }, q)).reply;
};
const CASES = [
  // [question, must match, must NOT match]
  ['what is the capital of france', /Paris/, /Germany/],
  ['what is the capital of australia', /Canberra/],
  ['who wrote hamlet', /Shakespeare/],
  ['who invented the telephone', /Bell/],
  ['what is 15% of 240', /\*\*36\*\*/],
  ['convert 5 km to miles', /3\.1/],
  ['square root of 144', /\*\*12\*\*/],
  ['what is 2^10', /1024/],
  ['how many days are in a leap year', /366/],
  ['what is the boiling point of water', /100 °C/],
  ['what is the largest planet', /Jupiter is the largest/],
  ['who is Albert Einstein', /relativity/i],
  ['what is the speed of light', /299,792,458/],
  ['how many seconds in a day', /86,400/],
  ['what is the formula for area of a circle', /πr²/],
  ['what is the quadratic formula', /sqrt\(b\^2 - 4ac\)/],
  ['solve 2x + 3 = 11', /x = 4/],
  ['what is the time complexity of quicksort', /O\(n log n\)[\s\S]*O\(n\^2\)/, /\d\d?:\d\d (?:AM|PM)/],
  ['what is an operating system', /manages the hardware/, /Solar/],
  ['what is the difference between process and thread', /share its memory|share its memory/],
  ['what is deadlock', /circular wait/],
  ['what is normalization in dbms', /1NF/],
  ['what is a database index', /B-tree/, /^\*\*RAG/],
  ['what is a confusion matrix', /true positives/, /Eisenhower/],
  ['what is precision and recall', /TP \/ \(TP \+ FP\)/],
  ['differentiate between LSTM and GRU', /three \(forget, input, output\)[\s\S]*two \(update, reset\)/],
  ['what is the difference between machine learning and deep learning', /inside machine learning/],
  ['explain the concept of biological neuron and artificial neuron', /dendrites/],
  ['what is the difference between compiler and interpreter', /whole program/],
  ['what is the difference between stack and heap', /local variables/],
  ['difference between delete and truncate', /TRUNCATE removes all rows/],
  ['what is the difference between == and === in javascript', /strict equality/],
  ['what is a lambda function', /unnamed function/],
  ['how to center a div in css', /justify-content: center/],
  ['what is the full form of CPU', /Central Processing Unit/, /Graphics/],
  ['what is the difference between RAM and ROM', /temporary/],
  ['what is a firewall', /blocks network traffic/],
  ['what is phishing', /scam/],
  ['what are the sdlc phases', /requirement gathering/],
  ['explain agile methodology', /iterations/],
  ['explain the testing strategies for software testing', /unit testing/],
  ['what is react', /components/],
  ['what is the difference between list and tuple in python', /immutable/],
  ['what is python used for', /data science/],
  ['give the python code for two sum problem', /def two_sum/],
  ['give the c code for two sum', /#include <stdio\.h>/],
  ['what is my name', /Bala/],
  ['what is the meaning of life', /42/, /^\*\*SDLC/],
  ['who won the world cup 2022', /Argentina/],
  ['who is the prime minister of india', /confident offline answer/, /Closest match/],
  ['who is the ceo of google', /confident offline answer/],
  ['what is the weather in chennai', /live data/],
];
(async () => {
  let n = 0;
  for (const [q, yes, no] of CASES) {
    const r = await ask(q);
    assert(yes.test(r), `"${q}" should match ${yes} but gave: ${r.slice(0, 200)}`);
    if (no) assert(!no.test(r), `"${q}" must not match ${no}: ${r.slice(0, 200)}`);
    n++;
  }
  console.log(`qa test passed (${n} questions)`);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
