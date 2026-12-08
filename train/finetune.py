#!/usr/bin/env python3
"""LoRA fine-tune a pretrained chat model on SamAI data. Runs on a free Colab T4 GPU (or any CUDA GPU).

  pip install -q "transformers>=4.44" peft accelerate
  python train/finetune.py --base Qwen/Qwen2.5-1.5B-Instruct --out out

Outputs: out/adapter (LoRA weights) and out/merged (full model, ready for GGUF conversion).
Only the assistant's reply is trained on (prompt tokens are masked), so the model learns the output format.
"""
import argparse, json, math, os, random
import torch
from torch.utils.data import Dataset
from transformers import AutoModelForCausalLM, AutoTokenizer, Trainer, TrainingArguments
from peft import LoraConfig, get_peft_model

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="Qwen/Qwen2.5-1.5B-Instruct", help="any HF chat model (0.5B for a quick test, 3B for better quality)")
ap.add_argument("--train", default="train/data/train.jsonl")
ap.add_argument("--valid", default="train/data/valid.jsonl")
ap.add_argument("--out", default="out")
ap.add_argument("--epochs", type=float, default=3)
ap.add_argument("--lr", type=float, default=2e-4)
ap.add_argument("--bs", type=int, default=8)
ap.add_argument("--accum", type=int, default=2)
ap.add_argument("--max-len", type=int, default=768)
ap.add_argument("--lora-r", type=int, default=16)
ap.add_argument("--seed", type=int, default=7)
ap.add_argument("--max-steps", type=int, default=-1, help="set e.g. 20 for a smoke test")
a = ap.parse_args()
random.seed(a.seed); torch.manual_seed(a.seed)

tok = AutoTokenizer.from_pretrained(a.base)
if tok.pad_token is None:
    tok.pad_token = tok.eos_token

def encode(ex):
    msgs = ex["messages"]
    prompt = tok.apply_chat_template(msgs[:-1], tokenize=False, add_generation_prompt=True)
    answer = msgs[-1]["content"] + (tok.eos_token or "")
    p_ids = tok(prompt, add_special_tokens=False)["input_ids"]
    r_ids = tok(answer, add_special_tokens=False)["input_ids"]
    ids = (p_ids + r_ids)[: a.max_len]
    labels = ([-100] * len(p_ids) + r_ids)[: a.max_len]
    return {"input_ids": ids, "labels": labels}

class DS(Dataset):
    def __init__(self, path):
        self.rows = [encode(json.loads(l)) for l in open(path, encoding="utf-8") if l.strip()]
    def __len__(self): return len(self.rows)
    def __getitem__(self, i): return self.rows[i]

def collate(batch):
    m = max(len(b["input_ids"]) for b in batch)
    pad = tok.pad_token_id
    ids = torch.tensor([b["input_ids"] + [pad] * (m - len(b["input_ids"])) for b in batch])
    lab = torch.tensor([b["labels"] + [-100] * (m - len(b["labels"])) for b in batch])
    att = torch.tensor([[1] * len(b["input_ids"]) + [0] * (m - len(b["input_ids"])) for b in batch])
    return {"input_ids": ids, "labels": lab, "attention_mask": att}

use_bf16 = torch.cuda.is_available() and torch.cuda.is_bf16_supported()
dtype = torch.bfloat16 if use_bf16 else (torch.float16 if torch.cuda.is_available() else torch.float32)
model = AutoModelForCausalLM.from_pretrained(a.base, torch_dtype=dtype)
model.config.use_cache = False
model.enable_input_require_grads()
model = get_peft_model(model, LoraConfig(r=a.lora_r, lora_alpha=2 * a.lora_r, lora_dropout=0.05, task_type="CAUSAL_LM",
                                         target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]))
for n, p in model.named_parameters():   # keep trainable adapter weights in fp32 for stable fp16 training
    if p.requires_grad: p.data = p.data.float()
model.print_trainable_parameters()

train_ds = DS(a.train)
print(f"train examples: {len(train_ds)}  (longest {max(len(r['input_ids']) for r in train_ds.rows)} tokens)")
args = TrainingArguments(output_dir=os.path.join(a.out, "ckpt"), num_train_epochs=a.epochs, max_steps=a.max_steps,
                         per_device_train_batch_size=a.bs, gradient_accumulation_steps=a.accum, learning_rate=a.lr,
                         lr_scheduler_type="cosine", warmup_ratio=0.05, weight_decay=0.0, logging_steps=10,
                         save_strategy="no", bf16=use_bf16, fp16=(not use_bf16 and torch.cuda.is_available()),
                         gradient_checkpointing=True, report_to="none", seed=a.seed, remove_unused_columns=False)
Trainer(model=model, args=args, train_dataset=train_ds, data_collator=collate).train()

# validation loss (simple, version-proof)
model.eval(); tot = 0.0; n = 0
val = DS(a.valid)
with torch.no_grad():
    for i in range(0, len(val), a.bs):
        b = {k: v.to(model.device) for k, v in collate([val[j] for j in range(i, min(i + a.bs, len(val)))]).items()}
        tot += model(**b).loss.item(); n += 1
print(f"validation loss: {tot / max(n, 1):.4f}  (perplexity {math.exp(tot / max(n, 1)):.2f})")

os.makedirs(a.out, exist_ok=True)
model.save_pretrained(os.path.join(a.out, "adapter")); tok.save_pretrained(os.path.join(a.out, "adapter"))
merged = model.merge_and_unload()
merged.config.use_cache = True
merged.save_pretrained(os.path.join(a.out, "merged"), safe_serialization=True); tok.save_pretrained(os.path.join(a.out, "merged"))
print("saved:", os.path.join(a.out, "adapter"), "and", os.path.join(a.out, "merged"))
