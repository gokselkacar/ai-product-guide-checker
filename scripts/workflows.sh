#!/usr/bin/env bash
set -euo pipefail
if [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 24 ]] && [[ -x "$HOME/.nvm/versions/node/v24.22.3/bin/node" ]]; then
 export PATH="$HOME/.nvm/versions/node/v24.22.3/bin:$PATH"
fi
node -e 'if(+process.versions.node.split(".")[0] < 24) throw new Error("Use Node 24 for the optional n8n exercise.")'
if [[ "${1:-}" == "--install" ]]; then
 mkdir -p .local/automation
 cd .local/automation
 printf '%s\n' '{"private":true,"dependencies":{"n8n":"2.49.9"}}' >package.json
 npm install --legacy-peer-deps --no-audit --no-fund --ignore-scripts --before=2026-12-14T00:00:00Z
 prefix="$(npm prefix -g)"
 cd node_modules/sqlite3
 node "$prefix/lib/node_modules/npm/node_modules/node-gyp/bin/node-gyp.js" rebuild --nodedir="$prefix"
 exit
fi
if [[ ! -x .local/automation/node_modules/.bin/n8n ]]; then
 echo 'Run pnpm workflows --install to install the optional n8n CLI.' >&2; exit 1
fi
exec node --import tsx scripts/workflows.ts "$@"
