#!/usr/bin/env bash
set -euo pipefail
# Carry completed editions forward between static Pages builds.
status=$(curl --retry 2 --max-time 25 -sSL -o "$RUNNER_TEMP/previous-edition.js" -w '%{http_code}' "https://deeth-coder.github.io/maptappas-scoreboard/edition.js?run=$GITHUB_RUN_ID")
if [[ "$status" == 200 ]]; then
  node -e "const s=require('fs').readFileSync(process.argv[1],'utf8');if(!s.startsWith('window.clubEdition = '))throw Error('Bad edition');JSON.parse(s.slice(21))" "$RUNNER_TEMP/previous-edition.js"
  cp "$RUNNER_TEMP/previous-edition.js" site/edition.js
fi
cp generate-recap.cjs site/
trap 'rm -f site/generate-recap.cjs' EXIT
[[ "$(node site/generate-recap.cjs --check)" == yes ]] || exit 0
cd "$RUNNER_TEMP"
curl -fsSL --retry 2 --max-time 100 https://github.com/ggml-org/llama.cpp/releases/download/b7350/llama-b7350-bin-ubuntu-x64.tar.gz -o llama.tar.gz
curl -fsSL --retry 2 --max-time 180 https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf -o model.gguf
echo 'df6005e5b60e68639ddca755a23919a7cacefe02c4a0fe056a37b080fe327402  llama.tar.gz' | sha256sum -c -
echo '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e  model.gguf' | sha256sum -c -
tar xzf llama.tar.gz
binary=$(find . -name llama-server -type f -print -quit)
LD_LIBRARY_PATH="$(dirname "$binary")" "$binary" --model model.gguf --host 127.0.0.1 --port 8089 -c 4096 -t 4 > llama.log 2>&1 &
pid=$!
cd "$GITHUB_WORKSPACE"
trap 'kill "$pid" 2>/dev/null || true; rm -f site/generate-recap.cjs' EXIT
for i in {1..60}; do
  curl -fsS http://127.0.0.1:8089/health >/dev/null 2>&1 && break
  kill -0 "$pid" || { tail "$RUNNER_TEMP/llama.log"; exit 1; }
  sleep 1
done
node site/generate-recap.cjs
