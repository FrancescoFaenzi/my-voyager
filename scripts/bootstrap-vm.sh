#!/usr/bin/env bash
set -euo pipefail

# Idempotent VM bootstrap script for Antigravity / clean local environments.
# Ensures full Git history (needed by Vite catalog revision metadata), Bun PATH,
# dependencies, and baseline verification work cleanly on a fresh ephemeral VM.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${REPO_ROOT}"

export PATH="/usr/local/bun/bin:/opt/antigravity/bin:/opt/nvm/current/bin:${PATH}"

if ! command -v bun >/dev/null 2>&1; then
  echo "[bootstrap-vm] Installing bun..."
  curl -fsSL https://bun.sh/install | bash
  export PATH="${HOME}/.bun/bin:${PATH}"
fi

# Clean any stale early-return guard in ~/.bashrc so non-interactive subshells pick up PATH
if [ -f "${HOME}/.bashrc" ]; then
  sed -i '/case \$- in/,/esac/d' "${HOME}/.bashrc" 2>/dev/null || true
  grep -qxF 'export PATH="/usr/local/bun/bin:/opt/antigravity/bin:$HOME/.bun/bin:$PATH"' "${HOME}/.bashrc" || \
    echo 'export PATH="/usr/local/bun/bin:/opt/antigravity/bin:$HOME/.bun/bin:$PATH"' >> "${HOME}/.bashrc"
fi

# vite.config.base.ts resolves catalog revision via git history; shallow clones fail builds.
if [ "$(git rev-parse --is-shallow-repository 2>/dev/null || echo false)" = "true" ]; then
  echo "[bootstrap-vm] Unshallowing git repository..."
  git fetch --unshallow --tags --prune-tags --quiet || git fetch --unshallow --quiet
else
  git fetch --tags --prune-tags --quiet || true
fi

if [ -f "${REPO_ROOT}/bun.lock" ]; then
  bun install --frozen-lockfile
else
  bun install
fi

bun run typecheck
echo "[bootstrap-vm] Ready: $(git rev-parse --short HEAD) ($(git branch --show-current))"
