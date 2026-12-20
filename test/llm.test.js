'use strict';
// Backend test: the OpenAI-compatible mode (llama.cpp llama-server, vLLM, LM Studio...). Uses a mock server.
const http = require('http'), assert = require('assert');
const srv = http.createServer((req, res) => {
  let b = ''; req.on('data', c => (b += c)); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'samai-model' }] }));
    if (req.url === '/v1/chat/completions') { const j = JSON.parse(b); assert.strictEqual(j.stream, false); return res.end(JSON.stringify({ choices: [{ message: { content: 'hello from ' + j.model + ' t=' + j.temperature } }] })); }
    res.statusCode = 404; res.end('{}');
  });
}).listen(0, '127.0.0.1', async () => {
  process.env.LLM_API = 'openai'; process.env.LLM_URL = 'http://127.0.0.1:' + srv.address().port;
  const llm = require('../lib/llm');
  const st = await llm.status(true); assert.deepStrictEqual(st, { available: true, models: ['samai-model'], backend: 'openai', hosted: false, provider: '' });
  const out = await llm.chat([{ role: 'user', content: 'hi' }], { temperature: 0 }); assert.strictEqual(out, 'hello from samai-model t=0');
  await assert.rejects(() => llm.chat([{ role: 'user', content: 'x' }], { model: 'nope' }).then(() => { throw new Error('should have thrown'); }).catch(e => { if (/should have thrown/.test(e.message)) throw e; return Promise.reject(e); }), /./);
  srv.close(); console.log('  ok   openai-compatible backend (status, chat, errors)\n\nllm backend test passed'); process.exit(0);
});
