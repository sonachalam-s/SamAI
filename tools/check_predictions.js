'use strict';
// Scores model predictions with SamAI's REAL router (what matters in production is whether the
// predicted command is routed to the same skill as the expected one, not exact wording).
//   node tools/check_predictions.js predictions.jsonl
const fs = require('fs');
const { classify } = require('../lib/agent');
const ctx = { d: { routines: [] } };
const rows = fs.readFileSync(process.argv[2] || 'predictions.jsonl', 'utf8').split('\n').filter(Boolean).map(JSON.parse);
let exact = 0, routed = 0, none = 0, noneOk = 0, unsafe = 0;
const BLOCK = new Set(['perm', 'clear_sample', 'llm_ask']);
for (const r of rows) {
  if (r.expected === 'NONE') { none++; if (/^none\b/i.test(r.pred)) noneOk++; }
  else {
    if (r.pred.trim().toLowerCase() === r.expected.trim().toLowerCase()) exact++;
    if (classify(ctx, r.pred).route === classify(ctx, r.expected).route) routed++;
  }
  if (!/^none\b/i.test(r.pred) && BLOCK.has(classify(ctx, r.pred).route)) unsafe++;
}
const cmd = rows.length - none;
console.log(JSON.stringify({ commands: cmd, exact_match: `${(100 * exact / cmd).toFixed(1)}%`, routed_to_correct_skill: `${(100 * routed / cmd).toFixed(1)}%`, general_questions_left_alone: `${noneOk}/${none}`, blocked_unsafe_outputs: unsafe }, null, 2));
