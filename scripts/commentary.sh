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
model=qwen2.5-7b-instruct-q4_k_m
for shard in 00001 00002; do
  name="$model-$shard-of-00002.gguf"
  curl -fsSL --retry 2 --max-time 180 "https://huggingface.co/Qwen/Qwen2.5-7B-Instruct-GGUF/resolve/bb5d59e06d9551d752d08b292a50eb208b07ab1f/$name" -o "$name"
done
echo 'df6005e5b60e68639ddca755a23919a7cacefe02c4a0fe056a37b080fe327402  llama.tar.gz' | sha256sum -c -
echo "dfce12e3862a5283ccfb88221b48480e58745165de856439950d0f22590580db  $model-00001-of-00002.gguf" | sha256sum -c -
echo "539cf93f78e887edea1c04e2d7d8cdaca9d01dae9c9025bcb8accbe29df3d72a  $model-00002-of-00002.gguf" | sha256sum -c -
tar xzf llama.tar.gz
binary=$(find . -name llama-server -type f -print -quit)
LD_LIBRARY_PATH="$(dirname "$binary")" "$binary" --model "$model-00001-of-00002.gguf" --host 127.0.0.1 --port 8089 -c 4096 -t 4 > llama.log 2>&1 &
pid=$!
cd "$GITHUB_WORKSPACE"
trap 'kill "$pid" 2>/dev/null || true; rm -f site/generate-recap.cjs' EXIT
for i in {1..60}; do
  curl -fsS http://127.0.0.1:8089/health >/dev/null 2>&1 && break
  kill -0 "$pid" || { tail "$RUNNER_TEMP/llama.log"; exit 1; }
  sleep 1
done
if [[ "${BACKFILL_COMMENTARY:-false}" == true ]]; then
  node site/generate-recap.cjs --all
else
  node site/generate-recap.cjs
fi
