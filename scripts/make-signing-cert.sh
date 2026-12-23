#!/bin/sh
set -eu
: "${SIGN_P12_PASSWORD:?Set SIGN_P12_PASSWORD}"
[ "$#" -eq 1 ] || { printf 'Usage: %s output.p12\n' "$0" >&2; exit 2; }
umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM
openssl req -x509 -newkey rsa:3072 -sha256 -days 7300 -nodes \
  -subj '/CN=Juchu Code Signing/' -addext 'basicConstraints=critical,CA:FALSE' \
  -addext 'keyUsage=critical,digitalSignature' -addext 'extendedKeyUsage=critical,codeSigning' \
  -keyout "$work/key.pem" -out "$work/cert.pem" 2>"$work/openssl.log" ||
  { printf 'Certificate generation failed.\n' >&2; exit 1; }
# The keychain of a Mac reads only the older container format.
openssl pkcs12 -export -inkey "$work/key.pem" -in "$work/cert.pem" -name 'Juchu Code Signing' \
  -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES -macalg sha1 \
  -out "$work/certificate.p12" -passout env:SIGN_P12_PASSWORD
# A previous signing identity must never be overwritten.
(set -C; cat "$work/certificate.p12" > "$1")
