# Security

## 폰을 잃어버렸다면

맥에서 코렉추 오른쪽 위의 폰 버튼 > **연결했던 폰** > 그 폰의 **지우기**. 지금 연결돼 있으면 **내 폰이 아니에요**를 눌러도 돼요. 지운 폰은 QR을 다시 찍어야 이어져요.

## If you lose your phone

On the Mac, press the phone button at the top right of Correchu, open **Phones you've linked** and delete it. If it is connected right now, **Not my phone** does the same. A deleted phone needs a new QR code to get in again.

## 신고 방법

보안 문제는 공개 이슈에 적지 말고 [GitHub 비공개 취약점 신고](https://github.com/HanbeenMoon/correchu/security/advisories/new)로 알려 주세요. 사진, 영상, 건강 정보, 비밀번호는 넣지 마세요. 한 사람이 돌보는 프로젝트라 답이 늦을 수 있어요.

## How to report

Please report security problems privately through [GitHub private vulnerability reporting](https://github.com/HanbeenMoon/correchu/security/advisories/new), not in a public issue. Include the version, the steps and what an attacker gains. Leave out photos, videos, health details and keys. One person looks after this project, so there is no promised response time.

## Supported versions

Only the latest release gets fixes.

## In scope

- the Mac app (`app/`, `server/`, `web/`, `shared/`) and the development server
- the phone page (`phone/`) and the phone link
- model downloading and the local model runner
- the install script, build scripts and release workflow

Problems in Electron, Chromium, MediaPipe, werift or llama.cpp themselves are best reported to those projects. Tell us too if this app is affected.

## Protections, in short

- The app serves its screens through its own `app://` scheme and opens no HTTP port. Page requests to other addresses are cancelled, and the content security policy allows connections only to the app itself.
- The window is sandboxed, cannot navigate away, and is granted only the camera, for the app's own pages. The microphone stays refused. The packaged app has Electron fuses set and the hardened runtime on.
- Requests that change data must come from the app's own origin and carry a custom header.
- Phone link: the QR code carries the fingerprint of the Mac's certificate and a single-use secret that lasts five minutes. The connection is encrypted (DTLS). The Mac stores only a hash of each phone's key. The UDP port is open only while the link is on; with a known phone, the link comes on by itself at start. A paired phone keeps its key (on an iPhone, also in its home-screen address), so keep it private and forget the phone on the Mac if you lose it.
- Model files are pinned by address, size and SHA-256.
- Records are not encrypted on disk; they rely on your macOS account and disk encryption.
- The app is signed without an Apple developer account and is not notarised.
- `npm run dev` starts a local HTTP server for development, without sign-in. Do not use it for everyday records on a shared computer.

The threats considered, and what is not protected, are in [docs/threat-model.md](docs/threat-model.md).
