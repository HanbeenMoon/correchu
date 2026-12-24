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
# Until version 2 the app was called Juchu. Same app to macOS: the same identifier and certificate.
old_name='Juchu'
directory=/Applications
if [ ! -w "$directory" ]; then
  directory=$HOME/Applications
  mkdir -p "$directory"
  [ ! -e "/Applications/$name.app" ] ||
    die '/Applications에 이미 Correchu가 있어요. 관리자 계정으로 실행해 주세요.' 'Correchu is already in /Applications. Run this from an administrator account.'
fi
pgrep -x "$name" >/dev/null 2>&1 && die 'Correchu를 끄고 다시 실행해 주세요.' 'Quit Correchu, then run this again.'
pgrep -x "$old_name" >/dev/null 2>&1 && die '예전 이름의 앱 Juchu(주추)를 끄고 다시 실행해 주세요.' 'Quit Juchu, the app under its old name, then run this again.'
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
curl -fsSL --proto '=https' --proto-redir '=https' "$release/SHA256SUMS" -o "$work/SHA256SUMS"
# The list of checksums says which version is the latest one.
awk 'NF==2 && $2 ~ /^Correchu-[0-9]+\.[0-9]+\.[0-9]+-arm64\.zip$/ && length($1)==64 && $1 ~ /^[0-9a-f]+$/ { print; count++ } END { if(count!=1) exit 1 }' "$work/SHA256SUMS" > "$work/check" ||
  die '내려받을 파일을 찾지 못했어요.' 'No download for this Mac was found.'
zip=$(awk '{ print $2 }' "$work/check")
curl -fsSL --proto '=https' --proto-redir '=https' "$release/$zip" -o "$work/$zip"
(cd "$work" && shasum -a 256 -c check >/dev/null) ||
  die '내려받은 파일을 확인하지 못했어요.' 'The downloaded archive failed verification.'
staged=$(mktemp -d "$directory/.correchu-install.XXXXXX")
ditto -x -k "$work/$zip" "$staged"
incoming=$staged/$name.app
ours() { [ "$(plutil -extract CFBundleIdentifier raw "$1/Contents/Info.plist" 2>/dev/null)" = "$bundle" ]; }
signed() { ours "$1" && codesign --verify --deep --strict -R "=identifier \"$bundle\" and certificate leaf = H\"$certificate\"" "$1"; }
signed "$incoming" ||
  die '앱의 서명을 확인하지 못했어요.' 'The app signature could not be verified.'

if [ -e "$dest" ] || [ -L "$dest" ]; then
  [ ! -L "$dest" ] && ours "$dest" ||
    die '같은 이름의 다른 앱이 있어요.' 'A different app already uses that name.'
  mv "$dest" "$staged/previous.app"
fi
mv "$incoming" "$dest"
if ! signed "$dest"; then
  rm -rf "$dest" # cleanup puts the one before it back
  die '설치한 앱을 확인하지 못했어요.' 'The installed app could not be verified.'
fi
# Only now does the app under its old name go. The records stay where they are: the new app takes them over when it starts.
for old in "$directory/$old_name.app" "/Applications/$old_name.app" "$HOME/Applications/$old_name.app"; do
  [ -d "$old" ] && [ ! -L "$old" ] && ours "$old" || continue
  if [ -w "${old%/*}" ] && rm -rf "$old" 2>/dev/null; then
    say "예전 이름의 앱을 지웠어요. 기록은 그대로예요: $old" "Removed the app under its old name. Your records stay: $old"
  else
    say "예전 이름의 앱이 남아 있어요. 휴지통으로 옮겨 주세요: $old" "The app under its old name is still there. Move it to the Trash: $old"
  fi
done
say "설치했어요. 지우려면 ${dest}을 휴지통으로 옮겨 주세요." "Installed. To remove it, move $dest to the Trash."
