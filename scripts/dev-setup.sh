#!/bin/sh
# Writes this checkout's gitignored .env.local so each worktree keeps its own Caw state,
# and its web Channel takes a free port instead of the default one an installed Caw uses.
# Idempotent: rerunning replaces the managed keys and keeps any others.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
env_file="$root/.env.local"
caw_home="$root/.caw-dev"

mkdir -p "$caw_home"
touch "$env_file"

kept=$(grep -v -e '^CAW_HOME=' -e '^CAW_WEB_PORT=' "$env_file" || true)
{
  if [ -n "$kept" ]; then
    printf '%s\n' "$kept"
  fi
  printf 'CAW_HOME=%s\n' "$caw_home"
  printf 'CAW_WEB_PORT=0\n'
} > "$env_file"

printf 'CAW_HOME=%s\nCAW_WEB_PORT=0\n' "$caw_home"
