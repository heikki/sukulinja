#!/usr/bin/env bash
#
# Puts the installed app back in its first-launch state, for a test of the demo
# seed.
#
# By default, it deletes the data that makes a launch a first launch: the
# datasets, the marker of the demo offer (src/server/datasets/demo.ts),
# state.json (the window frame) and the storage of the webview (the appearance
# cookie). It keeps the data that is hard or slow to get back: the Page pins and
# Record ranges of the data folder, the settings, and the Astia answers and
# Images. Conversions and Matches are in each dataset, so they go with it.
#
# --all deletes the folder of the app and the storage of the webview completely,
# also the pins and caches, after a question.
#
# The com.sukulinja.app folder of Electrobun stays. It holds the bookkeeping of
# the self-extractor, not app state.
#
# Usage: bun reset:install [--all]
set -euo pipefail
shopt -s nullglob

SUPPORT="$HOME/Library/Application Support/Sukulinja"
DATA="$SUPPORT/data"
WEBKIT="$HOME/Library/WebKit/com.sukulinja.app"

if pgrep -f "/Sukulinja.app/Contents/MacOS/" >/dev/null; then
  echo "reset-install: Sukulinja is running — quit it first" >&2
  exit 1
fi

case "${1:-}" in
  "") ;;
  --all)
    read -r -p "Delete $SUPPORT, Page pins and caches included? Type yes: " answer
    if [[ "$answer" != yes ]]; then
      echo "reset-install: nothing deleted"
      exit 1
    fi
    rm -rf "$SUPPORT" "$WEBKIT"
    echo "reset-install: deleted everything; next launch is a first launch"
    exit 0
    ;;
  *)
    echo "usage: bun reset:install [--all]" >&2
    exit 1
    ;;
esac

# A dataset is a folder with a slug as its name, which holds its database. An
# import that stopped in the middle leaves a .staging- folder.
for dir in "$DATA"/*/ "$DATA"/.staging-*/; do
  name=$(basename "$dir")
  if [[ "$name" == .staging-* ]] ||
    [[ "$name" =~ ^[a-z0-9][a-z0-9_-]*$ && -f "$dir/db.sqlite" ]]; then
    rm -rf "$dir"
    echo "reset-install: deleted dataset $name"
  fi
done
rm -f "$DATA/.demo-offered" "$SUPPORT/state.json"
rm -rf "$WEBKIT"

echo "reset-install: kept Page pins, settings and caches; next launch is a first launch"
