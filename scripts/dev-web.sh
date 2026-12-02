#!/bin/sh
# Starts the web client against this checkout's running Caw daemon.
#   dev-web.sh dev       Vite dev server
#   dev-web.sh preview   the production build (run `bun run build:web` first)
# Vite proxies /api to the web Channel and adds the bearer token, so the browser never holds it.
# Vite picks a free port and prints the URL.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
mode=${1:-dev}

[ -f "$root/.env.local" ] || sh "$root/scripts/dev-setup.sh" >/dev/null
CAW_HOME=$(sed -n 's/^CAW_HOME=//p' "$root/.env.local")
export CAW_HOME

if ! channel=$(bun "$root/packages/cli/src/main.ts" web 2>&1); then
  printf 'Could not read the web Channel from the Caw daemon in %s:\n%s\n' "$CAW_HOME" "$channel" >&2
  printf 'Start the daemon with `bun packages/cli/src/main.ts start` and enable the web plugin with `bun packages/cli/src/main.ts plugin enable web`.\n' >&2
  exit 1
fi

CAW_WEB_URL=$(printf '%s\n' "$channel" | sed -n 's/^url  *//p')
CAW_WEB_TOKEN=$(printf '%s\n' "$channel" | sed -n 's/^token  *//p')

if [ -z "$CAW_WEB_URL" ] || [ -z "$CAW_WEB_TOKEN" ]; then
  printf 'Unexpected output from `caw web`:\n%s\n' "$channel" >&2
  exit 1
fi

export CAW_WEB_URL CAW_WEB_TOKEN
cd "$root/packages/web"
exec ./node_modules/.bin/vite "$mode"
