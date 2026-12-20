'use strict';
// Offline knowledge: built-in encyclopedia, safe calculator, unit conversion.
const { BM25 } = require('./nlp');

// [title, keywords, answer]
const KB = [
  // --- AI & computing
  // --- neural networks
  ['Artificial neural network (ANN)', 'ann artificial neural network neurons layers weights activation hidden', 'An artificial neural network is a model loosely inspired by the brain: layers of simple units (artificial neurons) joined by weighted connections. Each neuron multiplies its inputs by weights, adds a bias, passes the sum through an activation function (such as ReLU, sigmoid or tanh) and sends the result to the next layer. The layers are an input layer, one or more hidden layers and an output layer. Training adjusts the weights with backpropagation and gradient descent so the loss (the error) gets smaller.'],
  ['Biological neuron vs artificial neuron', 'biological neuron artificial neuron difference compare concept brain', 'A biological neuron is a living cell: dendrites receive signals, the cell body adds them up, the axon carries an all-or-nothing electrical spike when the total passes a threshold, and synapses pass the signal to the next cell. The strength of synapses changes as we learn. The brain has roughly 86 billion of them working in parallel on very little energy.\n\nAn artificial neuron is a small formula: it multiplies each input by a weight, adds a bias and applies an activation function. Inputs play the part of dendrites, weights the part of synapse strength, the sum the cell body and the activation the firing threshold.\n\nKey differences: biological neurons send timed spikes while artificial ones pass numbers; the brain keeps rewiring itself while a network has a fixed structure that is trained by backpropagation; and the brain is far more energy efficient than the hardware that runs a large network.'],
  ['Recurrent neural network (RNN)', 'rnn recurrent neural network sequence hidden state time series text', 'A recurrent neural network reads a sequence one step at a time and carries a hidden state from step to step, so it can use earlier items when handling later ones. It is used for text, speech and time series. Plain RNNs struggle to remember things from far back because gradients vanish during training, which is why LSTM and GRU were created.'],
  ['LSTM (long short-term memory)', 'lstm long short-term memory gates cell state forget input output', 'LSTM is a kind of RNN, introduced in 1997 by Hochreiter and Schmidhuber. Besides the hidden state it keeps a cell state, a memory lane that information can travel along. Three gates control it: the forget gate decides what to erase, the input gate decides what to write, and the output gate decides what to show. This lets it learn long-range dependencies.'],
  ['GRU (gated recurrent unit)', 'gru gated recurrent unit update reset gate', 'A GRU is a simpler cousin of the LSTM, introduced in 2014 by Cho and colleagues. It has two gates, an update gate and a reset gate, and no separate cell state: the hidden state does both jobs. That means fewer parameters, faster training, and usually similar accuracy on many tasks.'],
  ['LSTM vs GRU', 'lstm gru difference differentiate compare versus', 'Both are gated RNNs that fix the vanishing-gradient problem of plain RNNs.\n\n- Gates: LSTM has three (forget, input, output); GRU has two (update, reset).\n- Memory: LSTM keeps a separate cell state besides the hidden state; GRU has only a hidden state.\n- Size and speed: GRU has fewer parameters, so it trains and runs faster and needs less data.\n- Accuracy: usually close; LSTM can be better on long or complex sequences, GRU on smaller datasets.\n\nIn practice try GRU first for speed, and LSTM if the sequences are long. For many language tasks, Transformers have largely replaced both.'],
  ['CNN (convolutional neural network)', 'cnn convolutional neural network image filters pooling convolution', 'A convolutional neural network slides small filters over an image to detect local patterns: edges first, then shapes, then whole objects in the deeper layers. Pooling layers shrink the maps, and because the same filter is reused across the image there are far fewer weights than in a fully connected network. CNNs are the standard choice for image and video tasks.'],
  ['Artificial intelligence', 'ai artificial intelligence', 'Artificial intelligence is the field of building systems that perform tasks normally needing human intelligence: perceiving, reasoning, learning, and acting. Modern AI is mostly machine learning, where models learn patterns from data instead of following hand-written rules.'],
  ['Machine learning', 'machine learning ml supervised unsupervised reinforcement', 'Machine learning trains models on data. Supervised learning uses labelled examples (spam vs not spam), unsupervised learning finds structure without labels (clustering), and reinforcement learning learns by trial and reward. The usual workflow is: collect data, split into train/validation/test, train, evaluate, and monitor in production.'],
  ['Deep learning and neural networks', 'deep learning neural network layers backpropagation', 'A neural network is stacked layers of simple units whose weights are tuned by gradient descent and backpropagation. Deep learning uses many layers, which lets models learn features automatically from images, audio and text.'],
  ['Large language models and transformers', 'llm large language model transformer attention gpt', 'A large language model is a transformer network trained to predict the next token in huge text corpora. The transformer uses self-attention so each token can weigh every other token in the context. Models are then fine-tuned with human feedback to follow instructions.'],
  ['RAG (retrieval-augmented generation)', 'rag retrieval augmented generation vector database embeddings', 'RAG retrieves relevant passages from your own documents and gives them to a language model as context, so answers are grounded in your data. Typical pieces: chunking, embeddings, a vector index, a retriever and a prompt that cites sources.'],
  ['Embeddings', 'embedding embeddings vector similarity cosine', 'An embedding maps text, images or other items to a vector so that similar meanings land close together. Similarity is measured with cosine similarity or dot product, and powers semantic search and recommendations.'],
  ['Overfitting', 'overfitting underfitting regularization variance bias', 'Overfitting is when a model memorises training data and fails on new data. Remedies: more data, simpler models, regularisation (L1/L2, dropout), early stopping and cross-validation. Underfitting is the opposite: the model is too simple to capture the pattern.'],
  ['Gradient descent', 'gradient descent learning rate optimizer sgd adam', 'Gradient descent minimises a loss by repeatedly stepping the parameters opposite to the gradient. The learning rate sets step size: too large diverges, too small is slow. Adam and SGD with momentum are common optimisers.'],
  ['AI agents', 'ai agent agents tool use planning autonomous', 'An AI agent pursues a goal by looping: plan, pick a tool, act, observe the result, verify, and adjust. Reliable agents need clear tool permissions, confirmation for risky actions, retries with fallbacks, and an audit log.'],
  ['Python', 'python programming language', 'Python is a high-level, dynamically typed language known for readable syntax. It is dominant in data science, automation and AI, with strong libraries such as NumPy, pandas, PyTorch and FastAPI.'],
  ['JavaScript', 'javascript js node nodejs', 'JavaScript is the language of the web browser and, through Node.js, of servers too. It is single-threaded with an event loop and uses promises and async/await for asynchronous work.'],
  ['HTTP and REST', 'http rest api status codes get post', 'HTTP is the request/response protocol of the web. REST APIs expose resources at URLs and use verbs: GET reads, POST creates, PUT/PATCH updates, DELETE removes. Common status codes: 200 OK, 201 Created, 400 bad request, 401 unauthenticated, 403 forbidden, 404 not found, 500 server error.'],
  ['SQL vs NoSQL', 'sql nosql database relational mongodb postgres', 'Relational (SQL) databases store tables with a fixed schema and support joins and ACID transactions. NoSQL stores (document, key-value, graph, column) trade some of that for flexible schemas and horizontal scale. Choose SQL by default and NoSQL when the access pattern clearly fits.'],
  ['Git', 'git version control commit branch merge rebase', 'Git is a distributed version control system. Core flow: edit, git add, git commit, git push. Branches isolate work, merge combines histories, and rebase replays commits on top of another base for a linear history.'],
  ['Docker and containers', 'docker container image dockerfile', 'A container packages an app with its dependencies and runs isolated on the host kernel. A Dockerfile defines the image, docker run starts a container, and docker compose runs multi-container setups.'],
  ['Kubernetes', 'kubernetes k8s pod deployment cluster', 'Kubernetes orchestrates containers across machines: it schedules pods, restarts failed ones, scales deployments and routes traffic through services and ingress.'],
  ['CI/CD', 'ci cd continuous integration deployment pipeline', 'Continuous integration automatically builds and tests every commit. Continuous delivery/deployment automatically ships passing builds to staging or production, shrinking release risk.'],
  ['DNS', 'dns domain name system resolver', 'DNS translates names like example.com into IP addresses. A resolver asks root, TLD and authoritative servers and caches the answer according to its TTL.'],
  ['TCP/IP and networking', 'tcp ip udp networking osi packet', 'IP routes packets between machines. TCP adds reliable, ordered delivery with a handshake and retransmission; UDP is connectionless and faster but unreliable, used for streaming and games.'],
  ['Encryption and hashing', 'encryption hashing hash aes rsa bcrypt salt', 'Encryption is reversible with a key (AES symmetric, RSA/ECC asymmetric). Hashing is one-way: use slow salted password hashes such as scrypt, bcrypt or Argon2, never plain SHA for passwords.'],
  ['OAuth and JWT', 'oauth jwt token authentication authorization', 'OAuth 2.0 lets an app act on your behalf without your password by using scoped access tokens. A JWT is a signed token carrying claims; verify its signature and expiry on every request.'],
  ['Web security basics', 'xss csrf sql injection owasp security', 'Main web risks: SQL injection (use parameterised queries), XSS (escape output, use a CSP), CSRF (SameSite cookies and tokens), broken access control (check ownership on every request) and weak password storage.'],
  ['Big-O notation', 'big o complexity algorithm time space', 'Big-O describes how runtime or memory grows with input size n. O(1) constant, O(log n) binary search, O(n) scan, O(n log n) good sorting, O(n^2) nested loops.'],
  ['Recursion', 'recursion recursive base case', 'A recursive function solves a problem by calling itself on a smaller input until it reaches a base case. Without a base case it never stops and overflows the stack.'],
  ['Microservices', 'microservices monolith architecture', 'Microservices split an application into small independently deployable services. They improve team autonomy and scaling but add network, consistency and operations complexity, so start with a well-structured monolith.'],
  ['Cloud computing', 'cloud computing aws azure gcp iaas paas saas', 'Cloud computing rents compute, storage and services on demand. IaaS gives virtual machines, PaaS gives a managed runtime, SaaS gives finished software.'],
  ['Blockchain', 'blockchain bitcoin ledger crypto', 'A blockchain is an append-only ledger shared by many nodes, where blocks are linked by hashes and agreed by a consensus mechanism, making past records very hard to alter.'],
  ['Quantum computing', 'quantum computing qubit superposition', 'Quantum computers use qubits that can be in superpositions and become entangled, which helps for specific problems such as factoring and simulating molecules. They do not speed up every task.'],
  // --- Science
  ['Photosynthesis', 'photosynthesis plants chlorophyll', 'Photosynthesis is how plants, algae and some bacteria turn light, water and carbon dioxide into glucose and oxygen: 6CO2 + 6H2O + light -> C6H12O6 + 6O2. It happens in chloroplasts using chlorophyll.'],
  ['DNA', 'dna genes genetics chromosome', 'DNA is the double-helix molecule that stores genetic information as a sequence of four bases: A, T, C and G. Genes are stretches of DNA that code for proteins.'],
  ['Gravity', 'gravity newton gravitation g', 'Gravity is the attraction between masses. Newton described it as F = G m1 m2 / r^2; Einstein described it as curvature of spacetime. Surface gravity on Earth is about 9.81 m/s^2.'],
  ['Relativity', 'relativity einstein spacetime e=mc2', 'Special relativity says the speed of light is constant for all observers, giving time dilation and E = mc^2. General relativity says mass-energy curves spacetime, which we feel as gravity.'],
  ['Black holes', 'black hole event horizon singularity', 'A black hole is a region where gravity is so strong that nothing, not even light, can escape beyond the event horizon. They form when massive stars collapse.'],
  ['Big Bang', 'big bang universe origin cosmology expansion', 'The Big Bang theory says the universe expanded from an extremely hot, dense state about 13.8 billion years ago. Evidence: the cosmic microwave background, galaxy redshift and the abundance of light elements.'],
  ['Climate change', 'climate change global warming greenhouse co2', 'Burning fossil fuels raises atmospheric CO2 and other greenhouse gases that trap heat, warming the planet. Effects include sea-level rise, heatwaves and shifting rainfall. Mitigation means cutting emissions; adaptation means preparing for impacts.'],
  ['Water cycle', 'water cycle evaporation condensation precipitation', 'Water evaporates from oceans and land, condenses into clouds, falls as precipitation, and flows back through rivers and groundwater to the sea.'],
  ['Solar system', 'solar system planets sun mercury venus earth mars jupiter saturn uranus neptune', 'The Solar System has eight planets in order from the Sun: Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus and Neptune. The Sun holds over 99% of the system mass.'],
  ['Speed of light', 'speed of light c light year', 'The speed of light in a vacuum is 299,792,458 m/s (about 300,000 km/s). A light-year, the distance light travels in a year, is about 9.46 trillion km.'],
  ['Atoms and the periodic table', 'atom periodic table element proton electron neutron', 'Atoms consist of a nucleus of protons and neutrons surrounded by electrons. The periodic table orders elements by atomic number (proton count); elements in a column share chemical behaviour.'],
  ['Vaccines and immunity', 'vaccine immune system antibodies', 'Vaccines train the immune system by showing it a harmless piece or weakened form of a pathogen so it can make antibodies and memory cells and respond fast to the real infection.'],
  // --- Money & business
  ['Inflation', 'inflation prices purchasing power cpi', 'Inflation is a general rise in prices that reduces purchasing power. It is measured with indices such as CPI, and central banks mainly fight it by raising interest rates.'],
  ['GDP', 'gdp gross domestic product economy', 'GDP is the total market value of goods and services produced in a country in a period. It is the headline measure of economic size and growth.'],
  ['Compound interest', 'compound interest formula investing', 'Compound interest earns interest on interest: A = P(1 + r/n)^(nt). Example: 10,000 at 8% a year for 10 years grows to about 21,589.'],
  ['Budgeting (50/30/20)', 'budget budgeting savings 50/30/20 money', 'The 50/30/20 rule splits take-home pay into 50% needs, 30% wants and 20% savings or debt repayment. Pay yourself first by automating the savings transfer.'],
  ['Supply and demand', 'supply demand price market equilibrium', 'Price settles where the quantity buyers want equals the quantity sellers offer. Higher demand or lower supply pushes prices up; the reverse pushes them down.'],
  ['Stock market basics', 'stock market shares index fund diversification', 'A stock is a share of ownership in a company. Diversification across many holdings, for example through low-cost index funds, reduces single-company risk. This is general education, not financial advice.'],
  // --- Productivity & life
  ['Pomodoro technique', 'pomodoro focus timer productivity', 'Work in focused 25-minute blocks separated by 5-minute breaks, with a longer break after four blocks. It reduces procrastination by making the start small.'],
  ['Eisenhower matrix', 'eisenhower matrix urgent important prioritize priority', 'Sort tasks by urgent and important: do urgent+important now, schedule important-not-urgent, delegate urgent-not-important, and drop the rest.'],
  ['Getting Things Done (GTD)', 'gtd getting things done inbox capture', 'GTD: capture everything in an inbox, clarify what each item is, organise by context and project, review weekly, and engage with the next concrete action.'],
  ['Time management tips', 'time management productivity schedule deep work', 'Plan the next day the evening before, do the hardest task first, batch email checks, protect two-hour deep-work blocks and say no to low-value commitments.'],
  ['Sleep hygiene', 'sleep hygiene insomnia rest', 'Keep fixed sleep and wake times, avoid caffeine in the afternoon, dim screens an hour before bed, keep the room cool and dark, and get morning daylight. Most adults need 7 to 9 hours. Persistent problems deserve a doctor visit.'],
  ['Hydration', 'water hydration drink', 'Roughly 2 to 3 litres of total fluid a day suits many adults, more in heat or exercise. Pale yellow urine is a good everyday indicator.'],
  ['Writing a good email', 'email writing professional tips subject', 'Use a specific subject line, lead with the request or purpose, keep paragraphs short, state deadlines clearly, end with the exact next step and sign off politely.'],
  ['Interview tips', 'job interview tips star method', 'Research the company, prepare stories using STAR (Situation, Task, Action, Result), ask thoughtful questions, and follow up with a thank-you note within 24 hours.'],
  ['Resume tips', 'resume cv tips', 'Keep it to one or two pages, lead with impact (verb + metric + result), tailor keywords to the role, and use a clean single-column layout.'],
  ['Public speaking', 'public speaking presentation nervous', 'Open with a hook, keep to three key points, practise out loud, slow down and pause, and look at the audience. Nerves fall once you rehearse the first minute until it is automatic.'],
  ['First aid: burns and cuts', 'first aid burn cut bleeding', 'Minor burn: cool under running water for 10 to 20 minutes, do not use ice or butter, cover loosely. Cut: apply firm pressure with clean cloth, then clean and cover. Seek emergency care for severe burns, deep wounds or bleeding that will not stop.'],
  // --- Geography & facts
  ['India', 'india capital new delhi population currency rupee', 'India is a South Asian country with New Delhi as its capital. It has about 1.4 billion people, a currency called the rupee (INR), and Hindi and English as official languages of the Union alongside many state languages.'],
  ['World capitals', 'capital capitals country city', 'Some capitals: France Paris, Germany Berlin, Japan Tokyo, China Beijing, USA Washington D.C., UK London, Canada Ottawa, Australia Canberra, Brazil Brasilia, Russia Moscow, Italy Rome, Spain Madrid, Egypt Cairo, South Africa Pretoria (executive), Pakistan Islamabad, Bangladesh Dhaka, Nepal Kathmandu, Sri Lanka Colombo/Sri Jayawardenepura Kotte, UAE Abu Dhabi.'],
  ['Continents and oceans', 'continent continents oceans seven', 'There are seven continents: Asia, Africa, North America, South America, Antarctica, Europe and Australia/Oceania. The five oceans are Pacific, Atlantic, Indian, Southern and Arctic.'],
  // --- Maths
  ['Pythagorean theorem', 'pythagoras pythagorean triangle hypotenuse', 'In a right triangle, a^2 + b^2 = c^2 where c is the hypotenuse. A 3-4-5 triangle is the classic example.'],
  ['Quadratic formula', 'quadratic equation formula roots', 'For ax^2 + bx + c = 0 the roots are x = (-b ± sqrt(b^2 - 4ac)) / (2a). The discriminant b^2 - 4ac tells you if the roots are real (positive), repeated (zero) or complex (negative).'],
  ['Prime numbers', 'prime number primes sieve', 'A prime has exactly two divisors: 1 and itself. The first primes are 2, 3, 5, 7, 11, 13, 17, 19, 23, 29. The Sieve of Eratosthenes finds all primes up to n efficiently.'],
  ['Fibonacci sequence', 'fibonacci sequence golden ratio', 'Each Fibonacci number is the sum of the previous two: 0, 1, 1, 2, 3, 5, 8, 13, 21, 34. Ratios of consecutive terms approach the golden ratio, about 1.618.'],
  ['Derivatives and integrals', 'derivative integral calculus differentiation', 'A derivative is the instantaneous rate of change (slope) of a function; an integral accumulates area under it. They are inverse operations by the fundamental theorem of calculus. Example: d/dx x^n = n x^(n-1).'],
  ['Probability', 'probability odds chance bayes', 'Probability measures how likely an event is, from 0 to 1. For independent events multiply; for exclusive events add. Bayes theorem updates a belief: P(A|B) = P(B|A) P(A) / P(B).'],
  ['Mean, median, mode', 'mean median mode average statistics standard deviation', 'Mean is the average, median is the middle value when sorted, mode is the most frequent value. Standard deviation measures spread around the mean.'],
  ['History: key dates', 'history world war independence french revolution', 'Key dates: French Revolution 1789; World War I 1914-1918; World War II 1939-1945; Indian independence 15 August 1947; Indian Republic 26 January 1950; Moon landing (Apollo 11) 20 July 1969; fall of the Berlin Wall 1989; the World Wide Web proposed 1989.'],
].concat(require('./knowledge2'));

const kbDocs = KB.map(([title, kw, answer], i) => ({ id: i, title, kw, text: `${title} ${title} ${kw} ${kw} ${answer}`, answer }));
const kbIndex = new BM25(kbDocs);

const { tok } = require('./nlp');
kbDocs.forEach(d => { d.set = new Set(tok(d.text)); d.core = new Set(tok(d.title + ' ' + d.kw)); });
// words that say what kind of answer is wanted, not what it is about; matching only these is not a real topic match
const GENERIC = new Set('method methods concept concepts type types way ways tip tips basic basics intro introduction overview tutorial guide step steps process best practice practices example examples tool tools list difference differences explain meaning definition define work works'.split(' '));
function lookup(q) {
  q = String(q).replace(/={2,3}/g, ' equality ');
  const qt = [...new Set(tok(q))]; if (!qt.length) return null;
  const hits = kbIndex.search(q, 4); if (!hits.length) return null;
  const top = hits[0], qc = qt.filter(t => !GENERIC.has(t)), qd = qc.length ? qc : qt, cov = qd.filter(t => top.doc.set.has(t)).length / qd.length;
  if (!qt.some(t => top.doc.core.has(t))) return null; // must match the topic itself, not just words in the body
  if (top.score < 1.6 + 0.2 * Math.min(qt.length, 3) || (qt.length > 1 && cov < 0.6)) return null;
  let answer = top.doc.answer;
  // long list entries (e.g. capitals): return only the pieces that mention the asked-for words
  const titleT = new Set(tok(top.doc.title)), extra = qt.filter(t => !titleT.has(t));
  if (/^Full forms/i.test(top.doc.title)) { const want = qt.filter(t => !titleT.has(t) && !GENERIC.has(t)); const sel = answer.split(/(?<=\.)\s+/).filter(x => want.some(t => tok(x).includes(t))); if (sel.length) answer = sel.join(' '); }
  const pieces = answer.split(/,\s+|;\s+/);
  if (pieces.length >= 8 && extra.length && /^(?:World capitals|Continents|History)/i.test(top.doc.title)) {
    const sel = pieces.filter(p => extra.some(t => tok(p).includes(t)));
    if (sel.length) answer = sel.join(', ').replace(/^Some capitals: /, '') + '.';
  }
  return { title: top.doc.title, answer, partial: cov < 0.75, strong: qt.some(t => top.doc.core.has(t) && !GENERIC.has(t)), related: hits.slice(1).filter(h => h.score > top.score * 0.6).map(h => h.doc.title) };
}

// ---------- calculator (recursive descent, no eval) ----------
function calc(expr) {
  const src = expr.replace(/,/g, '').toLowerCase();
  const toks = src.match(/\d+\.?\d*|\.\d+|[a-z]+|[-+*\/^%()]/g) || [];
  let p = 0;
  const F = { sqrt: Math.sqrt, sin: x => Math.sin(x * Math.PI / 180), cos: x => Math.cos(x * Math.PI / 180), tan: x => Math.tan(x * Math.PI / 180), log: Math.log10, ln: Math.log, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, exp: Math.exp };
  const peek = () => toks[p], next = () => toks[p++];
  function primary() {
    const t = next();
    if (t === undefined) throw new Error('incomplete');
    if (/^[\d.]/.test(t)) return parseFloat(t);
    if (t === '(') { const v = add(); if (next() !== ')') throw new Error('missing )'); return v; }
    if (t === '-') return -pow();
    if (t === '+') return pow();
    if (t === 'pi') return Math.PI;
    if (t === 'e') return Math.E;
    if (F[t]) { const a = primary(); return F[t](a); }
    throw new Error('unknown ' + t);
  }
  function post() { let v = primary(); while (peek() === '%') { next(); v /= 100; } return v; }
  function pow() { const b = post(); if (peek() === '^') { next(); return Math.pow(b, pow()); } return b; }
  function mul() { let v = pow(); while (peek() === '*' || peek() === '/' || (peek() && /^(\(|[\d.]|pi$)/.test(peek()))) { if (peek() === '*') { next(); v *= pow(); } else if (peek() === '/') { next(); v /= pow(); } else v *= pow(); } return v; }
  function add() { let v = mul(); while (peek() === '+' || peek() === '-') v = next() === '+' ? v + mul() : v - mul(); return v; }
  const v = add();
  if (p < toks.length) throw new Error('unexpected ' + toks[p]);
  if (!isFinite(v)) throw new Error('not finite');
  return v;
}

function naturalMath(q) {
  let s = q.toLowerCase().trim();
  let m = s.match(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/);
  if (m) { const r = (+m[1] * +m[2]) / 100; return { expr: `${m[1]}% of ${m[2]}`, value: r }; }
  m = s.match(/(\d+(?:\.\d+)?)\s*(?:is|as)\s*what\s*(?:percent|%)\s*of\s*(\d+(?:\.\d+)?)/);
  if (m) return { expr: `${m[1]} / ${m[2]}`, value: (+m[1] / +m[2]) * 100, suffix: '%' };
  s = s.replace(/^(?:hey sam,?\s*)?(?:please\s+)?(?:what(?:'s| is)|calculate|compute|solve|evaluate|how much is|find)\s*/, '').replace(/[?=]+\s*$/, '').trim();
  s = s.replace(/square root of\s*(\d+\.?\d*)/g, 'sqrt($1)').replace(/(\d+\.?\d*)\s*squared/g, '($1)^2').replace(/(\d+\.?\d*)\s*cubed/g, '($1)^3')
    .replace(/\bto the power of\b|\bpower\b/g, '^').replace(/\bplus\b/g, '+').replace(/\bminus\b/g, '-').replace(/\b(?:multiplied by|times)\b/g, '*')
    .replace(/\b(?:divided by|over)\b/g, '/').replace(/(\d)\s*x\s*(\d)/g, '$1*$2').replace(/×/g, '*').replace(/÷/g, '/');
  if (!/\d/.test(s) || !/[-+*\/^%]|sqrt|sin|cos|tan|log|ln|abs|round|exp/.test(s)) return null;
  if (/[a-z]/.test(s.replace(/\b(sqrt|sin|cos|tan|log|ln|abs|round|floor|ceil|exp|pi|e)\b/g, ''))) return null;
  try { return { expr: s, value: calc(s) }; } catch { return null; }
}

// ---------- unit conversion ----------
const U = {};
const add = (type, base, names) => Object.entries(names).forEach(([n, f]) => { n.split('|').forEach(a => (U[a] = { type, f })); });
add('len', 'm', { 'm|meter|meters|metre|metres': 1, 'km|kilometer|kilometers|kilometre|kilometres': 1000, 'cm|centimeter|centimeters': 0.01, 'mm|millimeter|millimeters': 0.001, 'mile|miles|mi': 1609.344, 'yard|yards|yd': 0.9144, 'foot|feet|ft': 0.3048, 'inch|inches|in': 0.0254 });
add('mass', 'kg', { 'kg|kilogram|kilograms|kilo|kilos': 1, 'g|gram|grams': 0.001, 'mg|milligram|milligrams': 1e-6, 'lb|lbs|pound|pounds': 0.45359237, 'oz|ounce|ounces': 0.0283495, 'tonne|tonnes|ton|tons': 1000 });
add('vol', 'l', { 'l|liter|liters|litre|litres': 1, 'ml|milliliter|milliliters|millilitre|millilitres': 0.001, 'gallon|gallons|gal': 3.785411784, 'cup|cups': 0.2365882365, 'tbsp|tablespoon|tablespoons': 0.01478676, 'tsp|teaspoon|teaspoons': 0.00492892 });
add('time', 's', { 'second|seconds|sec|s': 1, 'minute|minutes|min|mins': 60, 'hour|hours|hr|hrs|h': 3600, 'day|days': 86400, 'week|weeks': 604800, 'year|years': 31557600 });
add('data', 'b', { 'byte|bytes|b': 1, 'kb|kilobyte|kilobytes': 1e3, 'mb|megabyte|megabytes': 1e6, 'gb|gigabyte|gigabytes': 1e9, 'tb|terabyte|terabytes': 1e12, 'kib': 1024, 'mib': 1048576, 'gib': 1073741824 });
add('speed', 'mps', { 'mps|m/s': 1, 'kmh|km/h|kph|kmph': 1 / 3.6, 'mph': 0.44704, 'knot|knots': 0.514444 });
const TEMP = { c: 'c', celsius: 'c', f: 'f', fahrenheit: 'f', k: 'k', kelvin: 'k', '°c': 'c', '°f': 'f' };

function convert(q) {
  q = String(q).toLowerCase().replace(/\?+$/, '').trim().replace(/^how (?:many|much) ([a-z°\/ ]+?) (?:are |is )?(?:there )?in (-?\d+(?:\.\d+)?)\s*([a-z°\/]+(?:\s[a-z]+)?)$/, '$2 $3 to $1');
  const m = q.match(/(-?\d+(?:\.\d+)?)\s*(°?[a-z\/]+(?:\s[a-z]+)?)\s+(?:to|in|into|as)\s+(°?[a-z\/]+)/);
  if (!m) return null;
  const v = parseFloat(m[1]);
  let from = m[2].trim(), to = m[3].trim();
  if (TEMP[from] && TEMP[to]) {
    const a = TEMP[from], b = TEMP[to];
    const c = a === 'c' ? v : a === 'f' ? (v - 32) * 5 / 9 : v - 273.15;
    const r = b === 'c' ? c : b === 'f' ? c * 9 / 5 + 32 : c + 273.15;
    return { text: `${v}°${a.toUpperCase()} = ${+r.toFixed(2)}°${b.toUpperCase()}` };
  }
  const FLOZ = { type: 'vol', f: 0.0295735 };
  if (/^(?:fl\.? ?oz|fluid ounces?)$/.test(to)) to = 'fl oz'; if (/^(?:fl\.? ?oz|fluid ounces?)$/.test(from)) from = 'fl oz';
  let f = from === 'fl oz' ? FLOZ : (U[from] || U[from.split(' ')[0]]), t = to === 'fl oz' ? FLOZ : U[to];
  if (f && t && f.type !== t.type) { if (f.type === 'vol' && /^(?:oz|ounces?)$/.test(to)) { t = FLOZ; to = 'fl oz'; } else if (t.type === 'vol' && /^(?:oz|ounces?)$/.test(from)) { f = FLOZ; from = 'fl oz'; } }
  if (!f || !t || f.type !== t.type) return null;
  const r = v * f.f / t.f;
  return { text: `${v} ${from} = ${+r.toPrecision(7)} ${to}` };
}

module.exports = { KB, lookup, calc, naturalMath, convert, KB_SIZE: KB.length };
