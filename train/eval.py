#!/usr/bin/env python3
"""Evaluate the fine-tuned model on UNSEEN phrasings (train/data/test.jsonl) and write predictions.jsonl.
  python train/eval.py --model out/merged
Then check them against the real SamAI router:  node tools/check_predictions.js predictions.jsonl
"""
import argparse, json, re
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

ap = argparse.ArgumentParser()
ap.add_argument("--model", default="out/merged")
ap.add_argument("--test", default="train/data/test.jsonl")
ap.add_argument("--out", default="predictions.jsonl")
ap.add_argument("--limit", type=int, default=0)
a = ap.parse_args()
tok = AutoTokenizer.from_pretrained(a.model)
model = AutoModelForCausalLM.from_pretrained(a.model, torch_dtype=torch.float16 if torch.cuda.is_available() else torch.float32)
model.to("cuda" if torch.cuda.is_available() else "cpu").eval()
rows = [json.loads(l) for l in open(a.test, encoding="utf-8") if l.strip()]
if a.limit: rows = rows[: a.limit]
norm = lambda s: re.sub(r"\s+", " ", s.strip().lower())
exact = 0
with open(a.out, "w", encoding="utf-8") as f:
    for r in rows:
        msgs = r["messages"]
        ids = tok.apply_chat_template(msgs[:-1], add_generation_prompt=True, return_tensors="pt").to(model.device)
        with torch.no_grad():
            out = model.generate(ids, max_new_tokens=80, do_sample=False, pad_token_id=tok.pad_token_id or tok.eos_token_id)
        pred = tok.decode(out[0][ids.shape[1]:], skip_special_tokens=True).strip().split("\n")[0]
        exp = msgs[-1]["content"]
        exact += norm(pred) == norm(exp)
        f.write(json.dumps({"prompt": msgs[1]["content"], "expected": exp, "pred": pred}) + "\n")
print(f"exact match: {exact}/{len(rows)} = {100 * exact / len(rows):.1f}%  -> wrote {a.out}")
