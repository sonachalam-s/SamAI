#!/usr/bin/env bash
# One-shot setup for a fresh Ubuntu/Debian server (x86 or ARM). Run as root from the unzipped samai folder:
#   sudo bash deploy/setup.sh your-domain.com samai-model.gguf
# Needs: DNS A record for your-domain.com pointing at this server, and the .gguf model file (or any chat GGUF) in this folder.
set -euo pipefail
DOMAIN=${1:?usage: setup.sh <domain> <model.gguf>}
MODEL=${2:?usage: setup.sh <domain> <model.gguf>}
APP=/opt/samai
[ -f "$MODEL" ] || { echo "Model file $MODEL not found in $(pwd)"; exit 1; }
[ -f .env ] || { echo "Create .env first (copy .env.example). Set SMTP_* and the other values."; exit 1; }

apt-get update -y
apt-get install -y curl git build-essential cmake ca-certificates debian-keyring debian-archive-keyring apt-transport-https gpg
# Node 20
command -v node >/dev/null || { curl -fsSL https://deb.nodesource.com/setup_20.x | bash -; apt-get install -y nodejs; }
# Caddy (automatic HTTPS)
command -v caddy >/dev/null || {
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt | sed 's#^deb #deb [signed-by=/usr/share/keyrings/caddy.gpg] #' > /etc/apt/sources.list.d/caddy.list
  apt-get update -y && apt-get install -y caddy; }
# llama.cpp server (built from source, takes several minutes)
[ -x /opt/llama.cpp/build/bin/llama-server ] || {
  git clone --depth 1 https://github.com/ggml-org/llama.cpp /opt/llama.cpp
  cmake -S /opt/llama.cpp -B /opt/llama.cpp/build -DCMAKE_BUILD_TYPE=Release -DLLAMA_CURL=OFF
  cmake --build /opt/llama.cpp/build -j"$(nproc)" --target llama-server; }

id samai >/dev/null 2>&1 || useradd --system --home $APP --shell /usr/sbin/nologin samai
mkdir -p $APP/data $APP/models
cp -r . $APP/ 2>/dev/null || true
cp "$MODEL" $APP/models/samai-model.gguf
grep -q '^LLM_API=' $APP/.env || printf '\nLLM_API=openai\nLLM_URL=http://127.0.0.1:8080\nLLM_MODEL=samai-model\nDATA_DIR=%s/data\nSECURE_COOKIES=1\nTRUST_PROXY=1\n' "$APP" >> $APP/.env
grep -q '^PUBLIC_URL=' $APP/.env || echo "PUBLIC_URL=https://$DOMAIN" >> $APP/.env
chown -R samai:samai $APP && chmod 600 $APP/.env

sed "s#@APP@#$APP#g" deploy/samai-model.service > /etc/systemd/system/samai-model.service
sed "s#@APP@#$APP#g" deploy/samai.service > /etc/systemd/system/samai.service
sed "s#@DOMAIN@#$DOMAIN#g" deploy/Caddyfile > /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable --now samai-model samai
systemctl restart caddy
echo "Done. Open https://$DOMAIN (the first HTTPS certificate can take a minute)."
echo "Logs: journalctl -u samai -f    journalctl -u samai-model -f"
