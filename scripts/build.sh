#!/bin/sh
# Compiles the `caw` CLI into dist/caw, with the web client's build inside it.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
stage="$root/dist/web-client"

bun run --cwd "$root" build:web

# `--asset` embeds a folder at the path it is given, relative to the working directory, under
# the binary's virtual /$bunfs/root. The web Plugin reads the client from web-client/ there.
rm -rf "$stage"
mkdir -p "$root/dist"
cp -R "$root/packages/web/dist" "$stage"
(cd "$root/dist" && bun build --compile --minify --sourcemap "$root/packages/cli/src/main.ts" --asset web-client --outfile "$root/dist/caw")
rm -rf "$stage"
