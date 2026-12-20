'use strict';
// Hosted-provider mode: LLM_PROVIDER preset, API key header, custom chat path, friendly errors.
const http = require('http'), assert = require('assert');
let seenAuth = '', mode = 'ok';
const srv = http.createServer((req, res) => {
  let b = ''; req.on('data', c => (b += c)); req.on('end', () => {
    res.setHeader('content-type', 'application/json'); seenAuth = req.headers.authorization || '';
    if (req.url === '/v1beta/openai/models') return res.end(JSON.stringify({ data: [{ id: 'gemini-x' }] }));
    if (req.url === '/v1beta/openai/chat/completions') {
      if (mode === '429') { res.statusCode = 429; return res.end('{}'); }
      if (mode === '401') { res.statusCode = 401; return res.end('{}'); }
      const j = JSON.parse(b); return res.end(JSON.stringify({ choices: [{ message: { content: 'model=' + j.model } }] }));
    }
    res.statusCode = 404; res.end('{}');
  });
}).listen(0, '127.0.0.1', async () => {
  process.env.LLM_PROVIDER = 'gemini'; process.env.LLM_API_KEY = 'k-123'; process.env.LLM_URL = 'http://127.0.0.1:' + srv.address().port;
  const llm = require('../lib/llm');
  assert.strictEqual(llm.API, 'openai'); assert.ok(llm.HOSTED === false || llm.HOSTED === true);
  const st = await llm.status(true); assert.ok(st.available && st.models[0] === 'gemini-x' && st.provider === 'gemini', 'status via provider path');
  assert.strictEqual(seenAuth, 'Bearer k-123', 'api key sent');
  assert.strictEqual(await llm.chat([{ role: 'user', content: 'hi' }]), 'model=' + llm.DEFAULT_MODEL, 'preset default model');
  mode = '429'; await assert.rejects(() => llm.chat([{ role: 'user', content: 'x' }]), /busy or over its free limit/);
  mode = '401'; await assert.rejects(() => llm.chat([{ role: 'user', content: 'x' }]), /rejected the API key/);
  srv.close(); console.log('provider test passed'); process.exit(0);
});
