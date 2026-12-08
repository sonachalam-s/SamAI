#!/usr/bin/env bash
# Convert the merged model to GGUF and serve it WITHOUT Ollama (llama.cpp). Run after train/finetune.py.
set -euo pipefail
MERGED=${1:-out/merged}
[ -d llama.cpp ] || git clone --depth 1 https://github.com/ggml-org/llama.cpp
pip install -q -r llama.cpp/requirements/requirements-convert_hf_to_gguf.txt
python llama.cpp/convert_hf_to_gguf.py "$MERGED" --outfile samai-model.gguf --outtype q8_0
echo "Done: samai-model.gguf"
echo "Serve (build llama.cpp first: cmake -B build && cmake --build build -j):"
echo "  ./llama.cpp/build/bin/llama-server -m samai-model.gguf -c 2048 --port 8080"
echo "Then start SamAI with:"
echo "  LLM_API=openai LLM_URL=http://127.0.0.1:8080 LLM_MODEL=samai-model node server.js"
echo "(Ollama alternative: put 'FROM ./samai-model.gguf' in a Modelfile, run 'ollama create samai -f Modelfile', LLM_MODEL=samai)"
