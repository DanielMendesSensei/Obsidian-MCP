#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
RELEASE_DIR="${REPO_ROOT}/apps/obsidian-bridge-plugin/release"
TARGET_DIR="${1:-${OBSIDIAN_PLUGIN_DIR:-}}"

if [[ -z "${TARGET_DIR}" ]]; then
  echo "Usage: scripts/install-obsidian-bridge-plugin.sh <obsidian-plugin-dir>" >&2
  echo "Or set OBSIDIAN_PLUGIN_DIR in your local environment." >&2
  exit 1
fi

if [[ ! -d "${RELEASE_DIR}" ]]; then
  echo "Plugin release not found: ${RELEASE_DIR}" >&2
  echo "Run 'npm run build' in apps/obsidian-bridge-plugin first." >&2
  exit 1
fi

mkdir -p "${TARGET_DIR}"

if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete "${RELEASE_DIR}/" "${TARGET_DIR}/"
else
  find "${TARGET_DIR}" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
  cp -R "${RELEASE_DIR}/." "${TARGET_DIR}/"
fi

echo "Installed Vault Local Bridge plugin into ${TARGET_DIR}"
