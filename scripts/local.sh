#!/usr/bin/env bash
# Start only a private Ollama process that this terminal can own.
set -euo pipefail
MODEL_PID=''
stop_model() {
 if [[ -n "$MODEL_PID" ]] && kill -0 "$MODEL_PID" 2>/dev/null; then
  kill "$MODEL_PID"
  wait "$MODEL_PID" || true
 fi
}
trap stop_model EXIT
local_model_ready() {
 curl --noproxy '*' --max-time 1 -fsS http://127.0.0.1:14578/api/version 2>/dev/null | grep -q '"version"'
}
if ! local_model_ready; then
 if ! command -v ollama >/dev/null; then
  echo 'Install Ollama to generate new local drafts. Saved replays still work.'
 else
  mkdir -p .local
  bash scripts/model.sh > .local/ollama.log 2>&1 &
  MODEL_PID=$!
  for ((attempt=0;attempt<40;attempt++)); do
   if local_model_ready; then break; fi
   if ! kill -0 "$MODEL_PID" 2>/dev/null; then break; fi
   sleep .25
  done
  if ! local_model_ready; then
   echo 'The private model service could not start. See .local/ollama.log.' >&2
   exit 1
  fi
 fi
fi
if [[ ! -e dist/index.html ]]; then pnpm build; fi
pnpm start
