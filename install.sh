#!/bin/sh
set -eu

case ${LC_ALL:-${LC_MESSAGES:-${LANG:-}}} in
  ko*) korean=1 ;;
  *) korean=0 ;;
esac
say() { if [ "$korean" = 1 ]; then printf '%s\n' "$1"; else printf '%s\n' "$2"; fi; }
die() { say "$1" "$2" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] && [ "$(sysctl -n hw.optional.arm64 2>/dev/null || :)" = 1 ] ||
  die 'Apple Silicon 맥에서 실행해 주세요.' 'Run this on an Apple silicon Mac.'
version=$(sw_vers -productVersion)
[ "${version%%.*}" -ge 13 ] || die 'macOS 13 이상이 필요해요.' 'macOS 13 or later is required.'

name='Correchu'
bundle='io.github.hanbeenmoon.juchu'
# The certificate every release is signed with. A file somebody else put into a release does not carry it.
certificate='DD048C6583D2D89168A8D0102EB606B9104374FC'
release='https://github.com/HanbeenMoon/correchu/releases/latest/download'
zip='correchu-mac-arm64.zip'
directory=/Applications
if [ ! -w "$directory" ]; then
  directory=$HOME/Applications
  mkdir -p "$directory"
  [ ! -e "/Applications/$name.app" ] ||
    die '/Applications에 이미 Correchu가 있어요. 관리자 계정으로 실행해 주세요.' 'Correchu is already in /Applications. Run this from an administrator account.'
fi
pgrep -x "$name" >/dev/null 2>&1 && die 'Correchu를 끄고 다시 실행해 주세요.' 'Quit Correchu, then run this again.'
dest=$directory/$name.app
work=$(mktemp -d "${TMPDIR:-/tmp}/correchu-install.XXXXXX")
staged=''
cleanup() {
  if [ -n "$staged" ]; then
    if [ -d "$staged/previous.app" ] && [ ! -e "$dest" ]; then mv "$staged/previous.app" "$dest"; fi
    rm -rf "$staged"
  fi
  rm -rf "$work"
}
trap cleanup 0
trap 'exit 1' HUP INT TERM

say '앱을 내려받고 있어요.' 'Downloading the app.'
curl -fsSL --proto '=https' --proto-redir '=https' "$release/$zip" -o "$work/$zip"
curl -fsSL --proto '=https' --proto-redir '=https' "$release/SHA256SUMS" -o "$work/SHA256SUMS"
awk -v file="$zip" 'NF==2 && $2==file && length($1)==64 && $1 ~ /^[0-9a-f]+$/ { print; count++ } END { if(count!=1) exit 1 }' "$work/SHA256SUMS" > "$work/check" &&
  (cd "$work" && shasum -a 256 -c check >/dev/null) ||
  die '내려받은 파일을 확인하지 못했어요.' 'The downloaded archive failed verification.'
staged=$(mktemp -d "$directory/.correchu-install.XXXXXX")
ditto -x -k "$work/$zip" "$staged"
incoming=$staged/$name.app
[ "$(plutil -extract CFBundleIdentifier raw "$incoming/Contents/Info.plist")" = "$bundle" ] &&
  codesign --verify --deep --strict -R "=identifier \"$bundle\" and certificate leaf = H\"$certificate\"" "$incoming" ||
  die '앱의 서명을 확인하지 못했어요.' 'The app signature could not be verified.'

if [ -e "$dest" ] || [ -L "$dest" ]; then
  [ ! -L "$dest" ] && [ "$(plutil -extract CFBundleIdentifier raw "$dest/Contents/Info.plist")" = "$bundle" ] ||
    die '같은 이름의 다른 앱이 있어요.' 'A different app already uses that name.'
  mv "$dest" "$staged/previous.app"
fi
mv "$incoming" "$dest"
say "설치했어요. 지우려면 ${dest}을 휴지통으로 옮겨 주세요." "Installed. To remove it, move $dest to the Trash."
