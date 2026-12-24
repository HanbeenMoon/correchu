# 무엇을 지키고, 무엇은 못 지키나요 · Threat model

[English](#english)

## 한국어 요약

코렉추는 혼자 있는 방에서 카메라를 켜는 앱이에요. 그래서 **카메라 화면, 몸을 잰 값, 메모가 내 기기 밖으로 나가지 않게 하는 것**이 첫째예요.

- **인터넷**: 계정도 업로드도 없어요. 앱 화면은 앱 자신하고만 통신할 수 있어요. 직접 누른 모델 내려받기와 링크, 켜 둔 새 버전 확인만 밖으로 나가요.
- **내가 여는 웹사이트**: 맥 앱은 웹 주소나 HTTP 포트를 열지 않아서, 웹사이트가 부를 곳이 없어요.
- **같은 와이파이의 다른 사람**: 폰 연결이 켜진 동안에만 포트 하나가 열려요. 한 번 연결한 폰이 있으면 앱을 열 때 저절로 켜져요. QR을 본 적 없는 기기에는 답하지 않아요. QR의 비밀번호는 한 번만, 5분 동안만 쓸 수 있고, 주고받는 내용은 암호화돼요.
- **가려진 창**: 운동 중에 창이 가려지면 바로 멈추고, 3초가 지나면 카메라를 놓아요. 등·얼굴 사진도 3초 뒤에 그만둬요.
- **모델과 앱 파일**: 모델은 크기와 해시가 목록과 같을 때만 써요. 앱은 공개된 코드에서 자동으로 만들고, 만든 기록을 확인할 수 있어요.

**지키지 못하는 것**

- 내 맥 계정으로 들어온 사람이나 악성 프로그램. 기록은 따로 암호화하지 않으니 FileVault를 켜고 화면을 잠가 주세요.
- 다른 사람이 보낸 폰 페이지 링크나 QR. 내 폰이 그 사람의 컴퓨터에 연결되고, 폰 카메라를 켜면 관절 위치가 그쪽으로 갈 수 있어요. 폰이 아는 맥과 다르거나 같은 네트워크 밖의 주소면 폰이 먼저 물어보지만, 모두를 막지는 못해요. **내 맥 화면에 뜬 QR만 찍으세요.**
- 새 QR을 5분 안에 찍어 간, 같은 와이파이의 사람. 맥에 모르는 폰이 보이면 "내 폰이 아니에요"를 누르세요.
- 같은 와이파이에서 폰 연결을 끊거나 방해하는 일. 내용은 볼 수 없어요.
- 내보낸 파일과 백업. 내가 옮긴 곳에서는 내가 지켜야 해요.
- 폰 화면과 같은 주소(`hanbeenmoon.github.io`)의 다른 페이지. 그 페이지들은 폰에 남은 연결 열쇠를 읽을 수 있어요. 그 주소에는 이 GitHub 계정만 올릴 수 있어요.

**폰을 잃어버렸다면** 맥의 폰 화면에서 **연결했던 폰**을 열고 지우세요.

카메라가 켜져 있으면 macOS가 메뉴 막대에 초록 점을 보여 줘요. 운동을 마치면 점이 꺼졌는지 보세요.
코렉추는 의료기기가 아니에요. 모델의 답은 정해진 규칙으로 거르지만 틀릴 수 있어요. 아프거나 어지러우면 앱의 말과 관계없이 멈추세요.

## English

Correchu turns on a camera in a room where somebody is alone. The first goal is that **camera pictures, body measurements and notes stay on that person's own devices**.

### Protected, from whom, and how

| Who | What stops them |
| --- | --- |
| A company, or us | There is no account, no statistics and no upload. The page rules (`connect-src 'self'`) refuse other addresses, and the app cancels any page request that is not to itself. Video is saved only if you turn it on. |
| A website you visit | The Mac app opens no HTTP port. Its screens live under `app://`, which a browser cannot reach. The development server checks the host name, the origin and a custom header. |
| Somebody on the same Wi-Fi | One UDP port is open only while the phone link is on, and it answers no device that does not know a QR code of this Mac. The phone checks the Mac's certificate against the code, and traffic is encrypted (DTLS). The secret in a code works once, for five minutes. The Mac keeps only a hash of each phone's key. |
| Somebody looking at the room through a hidden window | A covered, minimised or locked window pauses a session at once and lets go of the camera after 3 seconds. A back or face photo ends after 3 seconds too, and the page that finds the place for the camera goes back one step. |
| A forged model file | The address, size and SHA-256 are fixed in `models/manifest.json`. A file gets its final name, and runs, only after the check. The model program listens on a private socket file, not on the network. |
| A crafted import, file name or answer | Imports keep numbers and dates only. Record names allow letters, digits, `-` and `_`. Text is shown as text, and the page rules forbid inline scripts. |
| A stranger's pull request | It is built without secrets and with read-only rights. Actions are pinned to a commit and packages by the lock file. |

### The phone link, step by step

- It opens when you open the phone screen. It stays on until you quit or turn it off on the phone screen (**Turn this off**, or **Disconnect** while a phone is connected).
- When a phone is already known, it also comes on by itself at start, without a code: only known phones get in.
- A link opened on the phone is asked about first when it names another Mac than the one the phone knows, or an address outside the local network. A first link to an address on the local network, and a code scanned inside the phone page, connect without asking.
- A connected phone can send joint positions, tilt, and the buttons next, pause, redo, skip, pain and stop. It receives what the current screen says. It cannot read your records.
- A lost phone keeps its key. On the Mac's phone screen open **Phones you've linked** and delete it; **Not my phone** does the same for the one connected.

### The phone page shares its web origin

The page is at `hanbeenmoon.github.io/correchu/phone/`. To a browser every page on `hanbeenmoon.github.io` is one origin: any other page published there by the same GitHub account could read the pairing the phone keeps, or replace the cached copy of this page. The paths in the storage and cache names only avoid accidents; they are not a wall. What protects you: only that account can publish there; the key works only on the same network as your Mac, and only until you forget the phone; the page refuses to be framed; and it allows scripts and connections from its own origin only.

### What "delete everything" removes

**Settings > Privacy > All records > Delete** removes sessions, curves, video, next-day answers, the health summary and your answers about yourself in the settings. It keeps settings about the computer, phone pairings (`phone/`), downloaded models, `update.json`, `window.json` and `Shell/`, where the browser inside the app keeps its own files. It does not reach exported files or backups, and it is not a secure wipe of the disk. To remove the rest, quit the app and delete the data folder.

### How a release is made

A tag `v*` starts [the release workflow](../.github/workflows/release.yml). Tests run first; the build job asks for the `release` environment, which is meant to wait for a person, and signs with a self-signed certificate kept as a secret. A separate job records build provenance and creates a draft release, which a person publishes. `install.sh` accepts only an app signed with that certificate. The phone page is published on every push to `main`, without that step. See [release.md](release.md).

### Not protected

- **Your own Mac account.** Malware, or a person using your unlocked Mac, can read the records. They are not encrypted by the app; use FileVault and a screen lock. Backups contain them too.
- **A phone link or QR code from somebody else.** It connects your phone to *their* computer. If you then start the phone's camera, joint positions (not pictures) go there. Scan only the code on your own Mac.
- **A fresh code photographed within five minutes** by somebody on the same Wi-Fi. A phone you do not know then appears on the Mac; choose **Not my phone**.
- **Disturbance.** Somebody on the same Wi-Fi, above all one who once saw a code, can interrupt the phone link. They cannot read it.
- **GitHub and this project's GitHub account.** The app, `install.sh` and the phone page come from there. Whoever controls the account controls future versions. The app is not notarised by Apple.
- **The development server** (`npm run dev`) has no sign-in: every program and user on that computer can read it.
- **Files you export.** They hold your records and settings in plain text.
- **A wrong answer.** Fixed rules, not the model, decide when to stop, and answers are filtered, but no filter is complete. Correchu is not a medical device. If something hurts or you feel dizzy, stop, whatever the app says.

### Check it yourself

- **No listening port:** `lsof -nP -a -c Correchu -iTCP -sTCP:LISTEN` prints nothing. `lsof -nP -a -c Correchu -iUDP:47820` shows something only while the phone link is on.
- **No connection needed:** turn Wi-Fi off. Exercises, camera and records keep working.
- **Camera:** the green dot in the macOS menu bar shows when any app uses it. Check that it goes out when you finish.
- **Your files:** Settings > Privacy > Open folder shows everything that is kept.
- **Your download:** `gh attestation verify correchu-mac-arm64.dmg --repo HanbeenMoon/correchu`
- **The attacks we try on ourselves:** `node --test tests/security.test.mjs`.

Found a hole? Please report it privately; see [SECURITY.md](../SECURITY.md).
