#!/bin/bash
# Version 2.1.0 the way somebody has it, with records, and then the new version through install.sh.
# Only for a Mac that may be thrown away, such as GitHub's: it installs and removes apps and writes records.
# tests/upgrade.sh [folder with Correchu-<version>-arm64.zip and SHA256SUMS]   Without a folder it takes what is published.
set -euo pipefail
[ "${CI:-}" = true ] || { echo 'Run this only on a Mac that may be thrown away.' >&2; exit 1; }
cd "$(dirname "$0")/.."
files=${1:-}; work=$(cd "$(mktemp -d)" && pwd -P); look=${RUNNER_TEMP:-$work}/look; support="$HOME/Library/Application Support"; from="$support/Juchu"; to="$support/Correchu"
fail() {
  echo "FAILED: $*" >&2; cat "$work/server.log" >&2 2>/dev/null || :
  ls -ld /Applications/*chu.app "$from" "$to" >&2 || :; ps -axo pid,ppid,stat,etime,command | grep -E '[J]uchu|[C]orrechu' >&2 || :
  mkdir -p "$look"; screencapture -x "$look/screen.png" || :; for p in $(pgrep -x Juchu; pgrep -x Correchu); do sample "$p" 2 -file "$look/$p.txt" > /dev/null || :; done
  exit 1
}
[ ! -e "$from" ] && [ ! -e "$to" ] || fail 'there are records already'

# Opens an app like a double click, waits until it works in its folder, and ends it.
runs() {
  open "/Applications/$1.app"
  for _ in $(seq 60); do [ -e "$2/.writer.lock" ] && [ -d "$2/Shell/Local Storage" ] && break; sleep 1; done
  [ -e "$2/.writer.lock" ] || fail "$1 did not start in $2"
  sleep 5; pgrep -x "$1" > /dev/null || fail "$1 ended by itself"
  pkill -TERM -x "$1"
  for i in $(seq 20); do
    pgrep -x "$1" > /dev/null || { echo "$1 started and ended"; return 0; }
    [ "$i$1" = 10Juchu ] && pkill -TERM -x Juchu # 2.1.0 sometimes stayed without a window until it was told again
    sleep 1
  done
  fail "$1 does not end"
}
# Everything a person would miss. What the browser inside the app keeps for itself is left out.
list() { (cd "$1" && find . -type f ! -path './Shell/*' ! -name '.writer.lock' ! -name config.json -print0 | sort -z | xargs -0 shasum -a 256); }

old=https://github.com/HanbeenMoon/correchu/releases/download/v2.1.0
curl -fsSL "$old/juchu-mac-arm64.zip" -o "$work/juchu-mac-arm64.zip"; curl -fsSL "$old/SHA256SUMS" -o "$work/SHA256SUMS"
(cd "$work" && grep ' juchu-mac-arm64.zip$' SHA256SUMS | shasum -a 256 -c -)
ditto -x -k "$work/juchu-mac-arm64.zip" /Applications
runs Juchu "$from"

mkdir "$work/old"; git archive v2.1.0 | tar -x -C "$work/old"; ln -s "$PWD/node_modules" "$work/old/node_modules"
node "$work/old/server/server.mjs" --data "$from" --port 8431 --no-phone > "$work/server.log" 2>&1 & server=$!
node --input-type=module - <<'JS' || fail 'the records could not be written'
const base = 'http://127.0.0.1:8431', headers = { 'X-App': '1', 'Content-Type': 'application/json' };
for (let i = 0; i < 100 && !await fetch(base + '/api/config').then(r => r.ok, () => false); i++) await new Promise(r => setTimeout(r, 100));
const put = async (path, body) => { const r = await fetch(base + path, { method: 'PUT', headers, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); };
await put('/api/config', { welcomed: true, heightCm: 171, look: 'dark', length: 20 });
for (const day of ['01', '02', '03']) {
  const id = `visit-${day}`, date = `2026-02-${day}`, at = Date.parse(`${date}T08:00:00Z`);
  await put(`/api/sessions/${id}`, { schema: 1, id, kind: 'daily', protocol: 'glance', date, startedAt: at, endedAt: at + 600000, tz: 'UTC', app: { version: '2.1.0' }, env: { place: '' }, scores: { pre: { pain: 2, places: [] }, post: { pain: 1, places: [] } }, captures: [], exercises: [], events: [], notes: '', summary: { metrics: { pre: {}, post: {}, single: {} }, repeats: {}, scores: {}, exercises: [], flags: [], durationMin: 10 } });
}
JS
kill "$server"; wait "$server" 2>/dev/null || :
list "$from" > "$work/before"; grep -c 'visit-0' "$work/before" | grep -qx '[3-9]' || fail 'the records were not written'
echo "version 2.1.0 left $(wc -l < "$work/before" | tr -d ' ') files"

if [ -n "$files" ]; then # not published yet: a curl that hands out these files
  mkdir "$work/bin"; printf '#!/bin/bash\nfor a; do case $a in https://*) url=$a;; esac; done\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done\ncp "%s/${url##*/}" "$out"\n' "$(cd "$files" && pwd)" > "$work/bin/curl"; chmod +x "$work/bin/curl"
  PATH="$work/bin:$PATH"
fi
curl -fsSL https://github.com/HanbeenMoon/correchu/releases/latest/download/SHA256SUMS -o "$work/new"
version=$(sed -n 's/.* Correchu-\(.*\)-arm64\.zip$/\1/p' "$work/new"); [ -n "$version" ] || fail 'no version to install'
LC_ALL=ko_KR.UTF-8 sh install.sh
[ ! -e /Applications/Juchu.app ] || fail 'the app under its old name is still there'
[ "$(plutil -extract CFBundleShortVersionString raw /Applications/Correchu.app/Contents/Info.plist)" = "$version" ] || fail "it is not version $version"
[ -d "$from" ] && [ ! -L "$from" ] || fail 'the installer touched the records'

runs Correchu "$to"
[ "$(readlink "$from")" = "$to" ] || fail 'the old name does not lead to the records'
list "$to" > "$work/after"; diff "$work/before" "$work/after" || fail 'records changed'
node -e 'const c = JSON.parse(require("fs").readFileSync(process.argv[1])); if (c.heightCm !== 171 || c.look !== "dark") process.exit(1)' "$to/config.json" || fail 'the settings are gone'
runs Correchu "$to"
LC_ALL=en_US.UTF-8 sh install.sh # over itself
/Applications/Correchu.app/Contents/MacOS/Correchu --self-test
echo "Version 2.1.0 became $version, and the records are the same."
