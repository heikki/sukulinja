#!/bin/sh
# The SessionStart hook of Claude Code. A cloud session starts from a fresh
# clone with nothing installed. This hook installs the dependencies. Then it
# runs the postinstall (the pre-push hook and the Electrobun SDK). The
# postinstall needs the Hutch downloads to go through hutch-proxy.ts there.
[ "$CLAUDE_CODE_REMOTE" = true ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 0
[ -d node_modules ] || bun install --frozen-lockfile --ignore-scripts >&2 || exit 0
[ -d .hutch/devkit ] && exit 0
bun scripts/hutch-proxy.ts 18080 &
proxy=$!
sleep 1
HTTPS_PROXY=http://127.0.0.1:18080 HTTP_PROXY=http://127.0.0.1:18080 \
  https_proxy=http://127.0.0.1:18080 http_proxy=http://127.0.0.1:18080 \
  bun run postinstall >&2 || true
kill $proxy
exit 0
