#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="${HOME}/.gemini/config/plugins/ai-trust-bottle"

mkdir -p "${TARGET_DIR}"
rm -rf "${TARGET_DIR}/assets" "${TARGET_DIR}/sidecars" "${TARGET_DIR}/skills"
cp "${REPO_DIR}/plugin.json" "${TARGET_DIR}/plugin.json"
cp -R "${REPO_DIR}/assets" "${TARGET_DIR}/assets"
cp -R "${REPO_DIR}/sidecars" "${TARGET_DIR}/sidecars"
cp -R "${REPO_DIR}/skills" "${TARGET_DIR}/skills"

echo "Installed AI Trust Bottle to ${TARGET_DIR}"
echo "Enable 'AI Trust Bottle' in Antigravity Customizations (or restart Antigravity) to activate."
