# Fine-tuning a pretrained model for SamAI

**Goal:** a pretrained chat model (Qwen2.5 / Llama 3.2) is LoRA-fine-tuned so it (1) turns messy requests into
one command SamAI's checked engine can run, (2) answers "NONE" for general questions/chit-chat so the normal
answer path handles them, and (3) answers built-in topics concisely. The model never executes anything.

**Numbers you can verify yourself.** `node tools/make_dataset.js` generated 1,723 training / 91 validation / 322 test
examples. Every target command was run through the real router (0 dropped). On the 266 *unseen* test phrasings the
rule engine alone routes only **12.4%** correctly, so that is the baseline the model has to beat. The scoring tool
(`tools/check_predictions.js`) was checked with a perfect oracle (100%) and a do-nothing predictor (12.4%).
*No fine-tuned result is claimed here: training needs a GPU, which the build environment didn't have.*

## 1. Train (free Colab T4 GPU, a few minutes to ~half an hour depending on model size)
In Colab: Runtime → Change runtime type → T4 GPU. Upload `samai.zip`, then:
```bash
!unzip -q samai.zip && cd samai
!pip install -q "transformers>=4.44" peft accelerate
!python train/finetune.py --base Qwen/Qwen2.5-1.5B-Instruct --out out     # quick test: add --max-steps 20 and --base Qwen/Qwen2.5-0.5B-Instruct
!python train/eval.py --model out/merged                                    # writes predictions.jsonl
!node tools/check_predictions.js predictions.jsonl                          # (Colab has Node; or download predictions.jsonl and run locally)
```
Read the check output: `routed_to_correct_skill` should be far above 12.4%; `general_questions_left_alone` should be
close to all; `blocked_unsafe_outputs` should be 0. If not, train longer (`--epochs 5`), use a 3B base, or add more
phrasings to `tools/make_dataset.js` and regenerate.

## 2. Serve it without Ollama (llama.cpp)
```bash
bash train/export_gguf.sh out/merged         # makes samai-model.gguf (q8_0)
./llama.cpp/build/bin/llama-server -m samai-model.gguf -c 2048 --port 8080
LLM_API=openai LLM_URL=http://127.0.0.1:8080 LLM_MODEL=samai-model node server.js
```
(Prefer Ollama? `FROM ./samai-model.gguf` in a Modelfile, `ollama create samai -f Modelfile`, `LLM_MODEL=samai`.)
Then in SamAI: Settings → Local AI model → switch on. Try: "i really should ring the dentist tomorrow evening" and
check the reply starts with `Understood as: "add task call the dentist tomorrow at 5pm"`.

## 3. Improve over time
Add the phrasings your real users use that SamAI misses to `tools/make_dataset.js` (new templates in `INTENTS`),
regenerate, retrain. The generator refuses any example whose command the engine would not route, so bad data cannot slip in.
Keep the *test* templates unseen by training, otherwise your score is inflated.

## Safety design
* Model output must map onto an existing, allowed skill; otherwise it is ignored. Permission changes, sample-data
  clearing and `ask ai` can never come from the model.
* A model can't confirm a send/delete: confirmations are handled before the model is consulted and need a bare "yes".
* Prompts live in `lib/prompts.js` and are used by both the app and the dataset generator, so training matches runtime.
