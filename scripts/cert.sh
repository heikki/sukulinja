#!/usr/bin/env bash
#
# Manages the self-signed macOS code-signing certificate.
#
# Usage:
#   bun run cert --create            # create (no-op if it already exists)
#   bun run cert --create --force    # delete existing, then recreate
#   bun run cert --remove            # delete it
#
# A signature on a stable build gives the app a stable code identity. So macOS
# names it "Sukulinja", not "launcher" (the self-extractor stub). macOS also
# keeps the grants of the app across reinstalls. The certificate does NOT need
# trust. CSSMERR_TP_NOT_TRUSTED is fine.
#
# The default certificate name is "Sukulinja Signing". install:app gives this
# identity through ELECTROBUN_DEVELOPER_ID. An explicit name as a positional
# argument replaces it.
#
set -euo pipefail

ACTION=""
FORCE=0
ARG_NAME=""
for a in "$@"; do
  case "$a" in
    --create) ACTION="create" ;;
    --remove) ACTION="remove" ;;
    --force | --recreate) FORCE=1 ;;
    -*)
      echo "unknown option: $a" >&2
      exit 2
      ;;
    *) ARG_NAME="$a" ;;
  esac
done

if [[ -z "$ACTION" ]]; then
  echo "usage: bun run cert --create [--force] | --remove" >&2
  exit 2
fi

NAME="${ARG_NAME:-Sukulinja Signing}"

exists() { security find-identity -p codesigning | grep -qF "$NAME"; }

remove_cert() {
  security delete-identity -c "$NAME" >/dev/null 2>&1 || true
  echo "✓ Removed code-signing identity \"$NAME\" (if it existed)."
}

if [[ "$ACTION" == "remove" ]]; then
  remove_cert
  exit 0
fi

# ACTION == create
if exists; then
  if [[ "$FORCE" == 1 ]]; then
    remove_cert
  else
    echo "✓ Code-signing identity \"$NAME\" already exists — nothing to do."
    echo "  Recreate with: bun run cert --create --force"
    exit 0
  fi
fi

# The /usr/bin/openssl of macOS is LibreSSL, which has no `pkcs12 -legacy`. The
# export below hides stderr. Without this check, the script would stop with no
# message.
if ! openssl pkcs12 -help 2>&1 | grep -q -- '-legacy'; then
  echo "cert: $(command -v openssl) has no 'pkcs12 -legacy' — needs OpenSSL, not LibreSSL (brew install openssl)" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "Creating self-signed code-signing certificate \"$NAME\"…"

# A self-signed certificate for 10 years. All three extensions are necessary.
# Without keyUsage=digitalSignature, `codesign` does not recognize the identity.
# Then every signature fails with "no identity found". The codeSigning EKU alone
# is not sufficient.
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
  -subj "/CN=$NAME" \
  -addext "basicConstraints=critical,CA:false" \
  -addext "keyUsage=critical,digitalSignature" \
  -addext "extendedKeyUsage=critical,codeSigning" \
  -keyout "$TMP/k.key" -out "$TMP/k.crt" 2>/dev/null

# -legacy, -macalg sha1 and a non-empty password are REQUIRED. The defaults of
# OpenSSL 3 make a PKCS#12 that `security import` of macOS refuses. The p12 file
# has the name of the identity, with no extension. macOS labels the imported
# private key with the basename of the p12. The -name of openssl only labels the
# certificate. Without this name, the key shows in Keychain Access as "k.p12".
openssl pkcs12 -export -legacy -macalg sha1 -name "$NAME" \
  -inkey "$TMP/k.key" -in "$TMP/k.crt" -out "$TMP/$NAME" -passout pass:x 2>/dev/null

# -A lets any app use the private key without an interactive "Always Allow".
# This is REQUIRED, so the `codesign` that Electrobun starts can use it during
# `install:app`. Else every binary fails with "no identity found".
security import "$TMP/$NAME" -f pkcs12 \
  -k "$HOME/Library/Keychains/login.keychain-db" \
  -P x -A -T /usr/bin/codesign >/dev/null

# Uses the key one time, so a first-use keychain dialog shows here and not
# during the build.
cp /bin/echo "$TMP/warmup"
codesign --force --sign "$NAME" "$TMP/warmup" >/dev/null 2>&1 || true

echo "✓ Imported \"$NAME\" into the login keychain."
