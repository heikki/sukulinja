#!/usr/bin/env bash
#
# Lets the "Installation complete" panel of the self-extractor close itself.
#
# An --env=stable build is a SELF-EXTRACTOR. The real app bundle is compressed
# in Contents/Resources/<hash>.tar.zst. The first launch unpacks it over the
# bundle. Then the extractor shows a modeless "Installation complete" panel and
# launches the app without a wait. So the panel stays behind the app window,
# with a Close button that nobody asked for. ELECTROBUN_INSTALLER_UI_AUTOCLOSE
# closes it. LSEnvironment on the stub gives the variable to a launch from
# Finder.
#
# Only the plist of the outer stub needs it. That plist applies to the one
# launch that extracts. The extraction then replaces it with the copy from the
# payload. So the variable is not there when the app runs normally.
#
# A change to a sealed resource needs a new signature of the outer bundle. Else
# the signature does not match, and macOS does not launch it. For this reason,
# this script runs before the copy to /Applications, not after.
#
# Idempotent: a second run is safe.
set -euo pipefail

APP="build/stable-macos-arm64/Sukulinja.app"
ENT="build/stable-macos-arm64/entitlements.plist"
IDENTITY="${ELECTROBUN_DEVELOPER_ID:-Sukulinja Signing}"

if [[ ! -d "$APP" ]]; then
  echo "finalize-stable: $APP not found — run build:app first" >&2
  exit 1
fi
if [[ ! -f "$ENT" ]]; then
  echo "finalize-stable: $ENT not found — expected Electrobun's entitlements" >&2
  exit 1
fi

/usr/bin/plutil -replace LSEnvironment -json \
  '{"ELECTROBUN_INSTALLER_UI_AUTOCLOSE": "1"}' "$APP/Contents/Info.plist"

codesign --force --sign "$IDENTITY" --entitlements "$ENT" --options runtime "$APP"

# Checks that the key is still there, and that the signature is the intended
# signature. The script reads the signature into a variable, and does not use a
# pipe. `grep -q` exits at the first match. The SIGPIPE to codesign would then
# fail the pipeline under `set -o pipefail`.
/usr/libexec/PlistBuddy -c "Print :LSEnvironment:ELECTROBUN_INSTALLER_UI_AUTOCLOSE" \
  "$APP/Contents/Info.plist" >/dev/null
SIG="$(codesign -dvv "$APP" 2>&1)"
grep -qF "Authority=$IDENTITY" <<<"$SIG"

echo "finalize-stable: installer autoclose set on the self-extractor stub, re-signed"
