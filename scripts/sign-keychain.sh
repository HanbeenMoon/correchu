#!/bin/bash
# Runs a command with our signing certificate at hand: scripts/sign-keychain.sh certificate.p12 command [args...]
# codesign only looks into the keychains of the user's search list. A keychain made for this one build is in that list while the
# command runs and is taken out and deleted at the end. No setting that says what this computer trusts is changed.
set -euo pipefail
: "${SIGN_P12_PASSWORD:?Set SIGN_P12_PASSWORD}"
[ "$#" -ge 2 ] || { printf 'Usage: %s certificate.p12 command [args...]\n' "$0" >&2; exit 2; }
certificate=$1
shift
umask 077
work=$(mktemp -d)
SIGN_KEYCHAIN=$work/build.keychain-db
password=$(openssl rand -hex 24)
listed=()
while IFS= read -r line; do
  line=${line#*\"}
  listed+=("${line%\"*}")
done < <(security list-keychains -d user)
cleanup() {
  security list-keychains -d user -s ${listed[@]+"${listed[@]}"} ||
    printf 'Could not take the build keychain out of the search list.\n' >&2
  security delete-keychain "$SIGN_KEYCHAIN" >/dev/null 2>&1 || :
  rmdir "$work" 2>/dev/null || :
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
security create-keychain -p "$password" "$SIGN_KEYCHAIN"
security unlock-keychain -p "$password" "$SIGN_KEYCHAIN"
security set-keychain-settings -lut 3600 "$SIGN_KEYCHAIN"
security import "$certificate" -k "$SIGN_KEYCHAIN" -f pkcs12 -P "$SIGN_P12_PASSWORD" -T /usr/bin/codesign >/dev/null
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$SIGN_KEYCHAIN" >/dev/null
security list-keychains -d user -s ${listed[@]+"${listed[@]}"} "$SIGN_KEYCHAIN"
# The certificate is our own, so the system calls it untrusted. codesign takes it by its fingerprint all the same.
SIGN_IDENTITY=$(security find-identity -p codesigning "$SIGN_KEYCHAIN" |
  awk 'length($2) == 40 && $2 ~ /^[0-9A-F]+$/ && !seen { print $2; seen = 1 }')
[ -n "$SIGN_IDENTITY" ] || { printf 'There is no code-signing certificate in %s.\n' "$certificate" >&2; exit 1; }
export SIGN_KEYCHAIN SIGN_IDENTITY
unset SIGN_P12_PASSWORD
"$@"
