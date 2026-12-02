#!/usr/bin/env bash
# Post-create setup for the Sabiobra dev container (PROJECT.md §14.1).
set -euo pipefail

# Shared agent skills for GitHub Copilot.
mkdir -p "$HOME/.copilot"
if [ -d "$PWD/skills" ]; then
  ln -sfn "$PWD/skills" "$HOME/.copilot/skills"
fi

# The workspace is created in M0; skip dependency setup until it exists.
if [ ! -f pnpm-lock.yaml ]; then
  echo "post-create: no pnpm-lock.yaml yet, skipping dependency install"
  exit 0
fi

pnpm install --frozen-lockfile

# Chromium and its system libraries for Playwright E2E, once Playwright is a dependency.
if pnpm exec playwright --version >/dev/null 2>&1; then
  pnpm exec playwright install --with-deps chromium
fi
