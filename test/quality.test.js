'use strict';
const assert = require('assert');
const W = require('../lib/web');
const Code = require('../lib/code');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
ok(W.tidyText('Testing , also known as beta testing , is done. [ 5 ] : 41–43') === 'Testing, also known as beta testing, is done.', 'citations');
ok(!/ago/.test(W.tidyText('3 days ago · India won the match by five runs.')), 'date prefix');
ok(W.isJunk('Track the current Gold price with the chart today.'), 'promo junk');
ok(W.isJunk('The market moved higher after the report was released…'), 'cut-off junk');
ok(!W.isJunk('Gold usually rises when the dollar weakens and investors look for safety.'), 'good sentence kept');
const t = W.trimStory('India beat Australia in the final on Sunday evening. The captain praised the bowlers for the effort. In among the');
ok(t.endsWith('effort.'), 'fragment dropped: ' + t);
ok(W.trimStory('Something was said about the market and then it was cut off…') === '', 'cut-off story dropped'); ok(W.trimStory('Sensex jumps 500 points as IT stocks rally') === 'Sensex jumps 500 points as IT stocks rally', 'headline kept');
ok(W.newsTopic('tell me present news in india') === 'india', 'present is not a topic word');
ok(Code.match('give the python code for two sum problem'), 'code route');
console.log(`quality test passed (${n})`);
// opt-in reader fallback for script-built pages
(async () => {
  process.env.WEB_READER = 'jina';
  const bing = '<li class="b_algo"><h2><a href="https://spa.example.org/quantum">Quantum computing explained</a></h2><div class="b_caption"><p>Quantum computing explained simply.</p></div></li>';
  const fetcher = async url => {
    if (/bing\.com/.test(url)) return { type: 'text/html', text: bing };
    if (/r\.jina\.ai/.test(url)) return { type: 'text/plain', text: 'Quantum computers use qubits, which can hold a mix of zero and one at the same time, so some problems become much faster.\n\nError correction is the hardest engineering problem because qubits lose their state quickly when disturbed by heat or noise.\n\nCompanies and universities now run small quantum computers in the cloud for research and teaching.' };
    if (/spa\.example/.test(url)) return { type: 'text/html', text: '<html><body><div id="root"></div><script>app()</script></body></html>' };
    throw new Error('blocked');
  };
  const r = await W.research('quantum computing qubits error correction', { fetcher, pages: 1, max: 4 }).catch(() => null);
  ok(r && r.passages.some(p => /qubits/.test(p.text)), 'reader fallback fills script-built pages');
  console.log(`quality reader test passed`);
})();
// answers for the questions a user actually typed
(async () => {
  const agent = require('../lib/agent'), fs = require('fs'), os = require('os'), path = require('path');
  const d = { tasks: [], reminders: [], events: [], notes: [], memory: [], emails: [], messages: [], calls: [], contacts: [], routines: [], docs: [], chat: [], audit: [] };
  const ask = async q => (await agent.handle({ uid: 'u', user: { name: 'b', email: 'b@example.com' }, d, off: 330, perms: { ...agent.DEFAULT_PERMS, web: false }, root: fs.mkdtempSync(path.join(os.tmpdir(), 'q-')), save() {}, depth: 0 }, q)).reply;
  const eq = async (q, re, m) => { const r = await ask(q); assert(re.test(r), m + ' :: ' + r.slice(0, 120)); n++; };
  await eq('give the c code for two sum', /\*\*Two Sum\*\* \(C\)[\s\S]*```c/, 'C code');
  await eq('give the c## code for two sum', /C# version[\s\S]*Java/, 'C# is not silently Python');
  await eq('differentiate between LSTM and GRU', /LSTM vs GRU[\s\S]*update, reset/, 'LSTM vs GRU');
  await eq('explain the concept of biological neuron and artificial neuron', /dendrites[\s\S]*activation/, 'biological vs artificial neuron');
  await eq('explain the concept of ANN', /^\*\*Artificial neural network/, 'ANN');
  await eq('what is ANN', /Artificial neural network/, 'ANN 2');
  await eq('give me access to files', /Granted/, 'permissions still work');
  assert(W.tidyText('The Federal Reserve&#x27;s rate hike') === "The Federal Reserve's rate hike"); n++;
  assert(W.isJunk('The Federal Reserve rate hike of 25 basis point')); n++; // cut off, no full stop
  assert(W.isJunk('Kitco News is the world\'s largest newsroom for metals and reports on the forces behind every move.')); n++;
  console.log(`quality answers test passed (${n})`);
})().catch(e => { console.error(e); process.exit(1); });
