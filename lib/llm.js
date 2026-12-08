'use strict';
// Optional local pretrained / fine-tuned model. Two backends, both free and keyless:
//   LLM_API=ollama (default)  -> Ollama            (http://127.0.0.1:11434)
//   LLM_API=openai            -> any OpenAI-compatible local server: llama.cpp `llama-server`, vLLM, LM Studio, LocalAI...
// The URL is set by the server owner (env), never by users, so it cannot be abused as an SSRF proxy.
const API = (process.env.LLM_API || 'ollama').toLowerCase();
const BASE = (process.env.LLM_URL || (API === 'openai' ? 'http://127.0.0.1:8080' : 'http://127.0.0.1:11434')).replace(/\/$/, '');
const DEFAULT_MODEL = process.env.LLM_MODEL || (API === 'openai' ? 'samai-model' : 'llama3.2:3b');
const PARSER_MODEL = process.env.LLM_PARSER_MODEL || '';
const HEADERS = { 'content-type': 'application/json', ...(process.env.LLM_API_KEY ? { authorization: 'Bearer ' + process.env.LLM_API_KEY } : {}) };
let cache = { t: 0, v: null };
let inflight = 0;
const MAX_PARALLEL = +process.env.LLM_PARALLEL || 2;

async function status(force = false) {
  if (!force && cache.v && Date.now() - cache.t < 8000) return cache.v;
  let v;
  try {
    const r = await fetch(BASE + (API === 'openai' ? '/v1/models' : '/api/tags'), { headers: HEADERS, signal: AbortSignal.timeout(2500) });
    const j = await r.json();
    const models = API === 'openai' ? (j.data || []).map(m => m.id) : (j.models || []).map(m => m.name);
    v = { available: r.ok, models, backend: API };
  } catch { v = { available: false, models: [], backend: API }; }
  cache = { t: Date.now(), v }; return v;
}

async function chat(messages, { model, timeout = 90000, temperature = 0.4, maxTokens = 700 } = {}) {
  if (inflight >= MAX_PARALLEL) throw new Error('the model is busy, try again in a moment');
  inflight++;
  const m = model || DEFAULT_MODEL;
  try {
    const r = API === 'openai'
      ? await fetch(BASE + '/v1/chat/completions', { method: 'POST', headers: HEADERS, signal: AbortSignal.timeout(timeout), body: JSON.stringify({ model: m, messages, temperature, max_tokens: maxTokens, stream: false }) })
      : await fetch(BASE + '/api/chat', { method: 'POST', headers: HEADERS, signal: AbortSignal.timeout(timeout), body: JSON.stringify({ model: m, messages, stream: false, options: { temperature, num_predict: maxTokens } }) });
    if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error(r.status === 404 ? `model "${m}" is not available on the model server${API === 'ollama' ? ` (run: ollama pull ${m})` : ''}` : `model server HTTP ${r.status} ${t.slice(0, 80)}`); }
    const j = await r.json();
    const text = API === 'openai' ? j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content : j.message && j.message.content;
    if (!text || !text.trim()) throw new Error('the model returned an empty reply');
    return text.trim();
  } catch (e) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') throw new Error('the model took too long to answer');
    if (/fetch failed|ECONNREFUSED/.test(e.message)) throw new Error('cannot reach the model server (is it running?)');
    throw e;
  } finally { inflight--; }
}
module.exports = { status, chat, DEFAULT_MODEL, PARSER_MODEL, BASE, API };
