#!/usr/bin/env bash
set -euo pipefail
export OLLAMA_HOST=127.0.0.1:14578
export OLLAMA_MODELS="${GUIDE_MODEL_DIR:-$HOME/LocalOnly/ai-product-guide-checker/models}"
export OLLAMA_KEEP_ALIVE=15m OLLAMA_NO_CLOUD=1 OLLAMA_NUM_PARALLEL=1
mkdir -p "$OLLAMA_MODELS"
if [[ "${1:-}" == "pull" ]]; then
  case "${2:-qwen3.5:4b}" in
    qwen3-vl:4b-instruct|qwen3.5:4b) exec ollama pull "${2:-qwen3.5:4b}";;
    *) echo 'Unknown checkpoint.' >&2; exit 1;;
  esac
fi
exec ollama serve
