#!/bin/sh
# Drives this checkout's Caw daemon for verification. Run from anywhere.
#   caw-verify.sh setup               dev:setup, build the web client, non-interactive install (web, Claude sonnet, no service)
#   caw-verify.sh launch              build the web client, start the daemon if it is down, wait until every plugin runs
#   caw-verify.sh doctor              read-only health check of this checkout's daemon
#   caw-verify.sh url [agent-id]      the web app's address, or the chat page of an agent ("main" for the main agent)
#   caw-verify.sh caw <args...>       run the caw CLI against this checkout's CAW_HOME
#   caw-verify.sh api <path>          GET /api<path> from the web Channel with its token, such as /main or /pages
#   caw-verify.sh messages [agent-id] [limit]   an agent's last messages: "<seq>\t<role>\t<text>" (default: main, 10)
#   caw-verify.sh stop                stop this checkout's daemon through its own socket, never another home's
# Every command uses CAW_HOME from .env.local. The web token never leaves this script.
set -eu

root=$(cd "$(dirname "$0")/../../../.." && pwd)

[ -f "$root/.env.local" ] || sh "$root/scripts/dev-setup.sh" >/dev/null
CAW_HOME=$(sed -n 's/^CAW_HOME=//p' "$root/.env.local")
export CAW_HOME

caw() { bun "$root/packages/cli/src/main.ts" "$@"; }

build_web() { bun run --cwd "$root/packages/web" build >"$CAW_HOME/build-web.out" 2>&1 || {
  tail -20 "$CAW_HOME/build-web.out" >&2
  exit 1
}; }

web_field() { caw web | sed -n "s/^$1  *//p"; }

api() {
  url=$(web_field url)
  curl -sf -H "Authorization: Bearer $(web_field token)" "$url/api$1"
}

main_agent() { api /main | python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])'; }

# Plugins that are enabled but not running, from `caw status`.
not_running() {
  caw status 2>/dev/null | awk '/^Plugins:/ { p = 1; next } p && NF == 2 && $2 != "running" && $2 != "disabled"'
}

case "${1:-}" in
  setup)
    sh "$root/scripts/dev-setup.sh" >/dev/null
    build_web
    caw install --yes --channel web --harness claude --model sonnet --no-service
    ;;
  launch)
    build_web
    if ! caw status >/dev/null 2>&1; then
      nohup sh -c "CAW_HOME='$CAW_HOME' exec bun '$root/packages/cli/src/main.ts' start" \
        >"$CAW_HOME/start.out" 2>&1 &
    fi
    i=0
    until caw status >/dev/null 2>&1 && [ -z "$(not_running)" ]; do
      i=$((i + 1))
      if [ "$i" -gt 30 ]; then echo "Not ready after 30s. Tail of start.out:" >&2; tail -20 "$CAW_HOME/start.out" >&2; exit 1; fi
      sleep 1
    done
    caw status
    echo "app: $(web_field app)"
    ;;
  doctor)
    echo "CAW_HOME=$CAW_HOME"
    caw status || exit 1
    [ -z "$(not_running)" ] && echo "plugins: every enabled plugin is running" || { echo "plugins NOT running:"; not_running; }
    caw status | grep -Eq '^ +executor +disabled' && echo "executor: disabled" || echo "executor: NOT disabled"
    caw profile list
    echo "app: $(web_field app)"
    echo "main agent chat: $(web_field app)/agents/$(main_agent)"
    ;;
  url)
    case "${2:-}" in
      "") web_field app ;;
      main) echo "$(web_field app)/agents/$(main_agent)" ;;
      *) echo "$(web_field app)/agents/$2" ;;
    esac
    ;;
  caw)
    shift
    caw "$@"
    ;;
  api)
    [ -n "${2:-}" ] || { echo "usage: api <path>" >&2; exit 2; }
    api "$2"
    echo
    ;;
  messages)
    agent=${2:-main}
    [ "$agent" != main ] || agent=$(main_agent)
    api "/agents/$agent/messages?limit=10000" | python3 -c '
import json, sys
for m in json.load(sys.stdin)[-int(sys.argv[1]):]:
    print(str(m["seq"]) + "\t" + m["role"] + "\t" + m["text"].replace("\n", " / "))' "${3:-10}"
    ;;
  stop)
    caw stop || true
    ;;
  *)
    sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
