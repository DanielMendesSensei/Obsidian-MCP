#!/usr/bin/env bash

set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
app_dir="$repo_root/apps/obsidian-mcp"

if [[ ! -d "$app_dir/node_modules" ]]; then
  echo "Missing dependencies in $app_dir/node_modules. Run 'npm run setup:mcp' first." >&2
  exit 1
fi

docker run --rm \
  -v "$repo_root:/workspace" \
  -w /workspace/apps/obsidian-mcp \
  node:20 \
  sh -lc "npm test && npm run test:coverage"
