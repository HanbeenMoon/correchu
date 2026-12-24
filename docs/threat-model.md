# 무엇을 지키고, 무엇은 못 지키나요 · Threat model

[English](#english)

## 한국어 요약

코렉추는 혼자 있는 방에서 카메라를 켜는 앱이에요. 그래서 **카메라 화면, 몸을 잰 값, 메모가 내 기기 밖으로 나가지 않게 하는 것**이 첫째예요.

- **인터넷**: 계정도 업로드도 없어요. 앱 화면은 앱 자신하고만 통신할 수 있어요. 직접 누른 모델 내려받기와 링크, 허락한 유튜브 영상, 켜 둔 새 버전 확인만 밖으로 나가요.
- **내가 여는 웹사이트**: 맥 앱은 웹 주소나 HTTP 포트를 열지 않아서, 웹사이트가 부를 곳이 없어요.
- **같은 와이파이의 다른 사람**: 폰 연결이 켜진 동안에만 포트 하나가 열려요. 한 번 연결한 폰이 있으면 앱을 열 때 저절로 켜져요. QR을 본 적 없는 기기에는 답하지 않아요. QR의 비밀번호는 한 번만, 5분 동안만 쓸 수 있고, 주고받는 내용은 암호화돼요.
- **가려진 창**: 운동 중에 창이 가려지면 바로 멈추고, 3초가 지나면 카메라를 놓아요. 등·얼굴 사진도 3초 뒤에 그만둬요.
- **유튜브**: 내가 허락하고 영상을 띄운 동안에만 `youtube-nocookie.com`의 재생기가 별도 프레임에서 돌아요. 그때 유튜브는 내 인터넷 주소와 본 영상을 알게 돼요. 그 프레임은 앱 화면과 기록을 읽을 수 없어요.
- **내가 넣은 영상**: 파일은 기록 폴더에 복사해 둬요. 다른 기록처럼 암호화하지 않아요.
- **공유 카드**: 내가 켠 항목만 그림에 들어가고, 저장·복사·공유를 눌러야 밖으로 나가요. 운동 카드에는 그날 한 동작 하나를 하는 3D 사람이, 달력 카드에는 그달에 운동한 날이 늘 나와요. 그날 바로 만든 카드에는 ‘오늘’이라고 쓰여요. 한번 올린 그림은 다른 사람이 퍼 갈 수 있으니 별명과 장소는 필요할 때만 켜세요.
- **폰의 수첩**: 루틴, 운동 목록, 최근 운동한 날이 폰 브라우저에 남아요. 폰이 잠겨 있지 않으면 볼 수 있어요.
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
| A company, or us | There is no account, no statistics and no upload. The page rules (`connect-src 'self'`) refuse other addresses, and the app cancels any page request that is not to itself, apart from YouTube's player (below). Video of you is saved only if you turn it on. |
| A website you visit | The Mac app opens no HTTP port. Its screens live under `app://`, which a browser cannot reach. The development server checks the host name, the origin and a custom header. |
| Somebody on the same Wi-Fi | One UDP port is open only while the phone link is on, and it answers no device that does not know a QR code of this Mac. The phone checks the Mac's certificate against the code, and traffic is encrypted (DTLS). The secret in a code works once, for five minutes. The Mac keeps only a hash of each phone's key. |
| Somebody looking at the room through a hidden window | A covered, minimised or locked window pauses a session at once and lets go of the camera after 3 seconds. A back or face photo ends after 3 seconds too, and the page that finds the place for the camera goes back one step. |
| A forged model file | The address, size and SHA-256 are fixed in `models/manifest.json`. A file gets its final name, and runs, only after the check. The model program listens on a private socket file, not on the network. |
| A crafted import, file name or answer | Imports keep numbers and dates only. Record names allow letters, digits, `-` and `_`. Text is shown as text, and the page rules forbid inline scripts. |
| A stranger's pull request | It is built without secrets and with read-only rights. Actions are pinned to a commit and packages by the lock file. |

### YouTube's player

It is the one part of the internet the window can show, and only after you have allowed it (`config.youtube`).

- The page rules name one frame source, `https://www.youtube-nocookie.com`. The app lets only `/embed/<video id>` into that frame (`app/player.mjs`, `isPlayer` in `shared/source.mjs`), and the window itself never leaves the app.
- While a player is on screen the app uses the system's proxy settings, so the player and what it loads can reach the internet. When the player goes, the app points its network at a dead address again, closes the connections and clears the cache.
- The frame is sandboxed and, where the browser supports it, loaded without cookies (`credentialless`). The app talks to it with messages and runs none of YouTube's scripts in its own page.
- YouTube learns your IP address, the video and the name of the app. The app sends it no records.
- **Not protected:** YouTube's player is somebody else's code. It can track what is watched in it as YouTube's policies say.

### Videos you add

A file is copied to `moves/` in the data folder, under the name of its movement; only video types are accepted, up to 2 GB, and one JPEG picture up to 1 MB. It is not encrypted and not sent to the phone. The copy goes when the movement or its video is deleted; a copy that belongs to no movement is removed at the next start. A link stores only the address.

### Cards to share

What stands on a card is decided in one place (`cardOf` in `shared/card.mjs`): the drawing gets what the person has switched on and nothing else, so nothing else can slip into the picture or its description. What could tell who, where or when, and every measured value, is off each time a card is opened. What stands on a card whatever is switched: on an exercise card, a figure doing one of the movements of that visit; on the calendar card, the month and the days on which something was done, with a figure of a movement from each day; and the word "today" in the title of a card made on the day itself. A picture posted at once therefore says that its maker exercised today, and one thing they did. The file is named `correchu-card.png`, without a date. For **Copy**, the app's own window may write to the clipboard; no other page may. For **Share** on the Mac, the page hands over the bytes of a picture, never a path, and the app writes them to a temporary folder readable by you only. What happens to a picture after that is out of the app's hands.

### The demo

`demo/` has the same origin as the phone page, so it could read the notebook there. It does not: which of the two starts is decided by the page itself before anything is loaded, and the demo's records, drafts and settings are objects in memory. The Mac's sample window is a process of its own with its own temporary folder, without the phone link, models, update check and camera. It ends with the app that opened it, so that nobody comes back to samples and takes them for their own records.

### The notebook on the phone

The phone keeps your book (routines, moves, calendar), the days of the last 100 with the moves done, the suggested moves for the next days, the moves the app may choose from and your nickname, so that it works without the Mac. What the Mac sends holds no measurements, pain or answers about the body, and nothing the camera has learned from a body. It does say that a day should be an easy one or one of rest, or that a doctor should be asked first, but not why. A visit done on the phone keeps its pain numbers on the phone. The notebook is in the browser's storage of the phone page, unencrypted: anyone who can open your unlocked phone can read it, and so can other pages of the same origin (below). Deleting all records on the Mac tells a linked phone to clear it, at the latest when the two meet again.

### The phone link, step by step

- It opens when you open the phone screen. It stays on until you quit or turn it off on the phone screen (**Turn this off**, or **Disconnect** while a phone is connected).
- When a phone is already known, it also comes on by itself at start, without a code: only known phones get in.
- The phone asks before it follows a link to another Mac than the one it knows, or to an address outside the local network. When it holds something of its own (visits, routines, moves), it asks before it connects to any Mac it does not know, whether by a link or by a code scanned inside the phone page, and says which computer it is and what would go there. An empty phone connects to an address on the local network without asking.
- A connected phone can send joint positions, tilt, the buttons next, pause, redo, skip, pain and stop, changes to your routines, moves and calendar, and visits done on it. These are checked field by field before they are written. A visit from the phone never replaces one recorded on the Mac, and an older change from the phone never undoes a later change or a deletion on the Mac. It receives what the current screen says and the notebook above. It cannot read your measurements or your answers about yourself.
- A lost phone keeps its key. On the Mac's phone screen open **Phones you've linked** and delete it; **Not my phone** does the same for the one connected. The phone then clears its notebook, or as soon as it finds the Mac again.

### The phone page shares its web origin

The page is at `hanbeenmoon.github.io/correchu/phone/`. To a browser every page on `hanbeenmoon.github.io` is one origin: any other page published there by the same GitHub account could read the pairing the phone keeps, or replace the cached copy of this page. The paths in the storage and cache names only avoid accidents; they are not a wall. What protects you: only that account can publish there; the key works only on the same network as your Mac, and only until you forget the phone; the page refuses to be framed; and it allows scripts and connections from its own origin only.

### What "delete everything" removes

**Settings > Privacy > All records > Delete** removes sessions, curves, video, the videos and moves you added, routines and the calendar, next-day answers, the health summary and your answers about yourself in the settings. It keeps settings about the computer, phone pairings (`phone/`), downloaded models, `update.json`, `window.json` and `Shell/`, where the browser inside the app keeps its own files. It does not reach exported files or backups, and it is not a secure wipe of the disk. To remove the rest, quit the app and delete the data folder.

### How a release is made

A tag `v*` starts [the release workflow](../.github/workflows/release.yml). Tests run first; the build job asks for the `release` environment, which is meant to wait for a person, and signs with a self-signed certificate kept as a secret. A separate job records build provenance and creates a draft release, which a person publishes. `install.sh` accepts only an app signed with that certificate. The phone page is published on every push to `main`, without that step. See [release.md](release.md).

### Not protected

- **Your own Mac account.** Malware, or a person using your unlocked Mac, can read the records. They are not encrypted by the app; use FileVault and a screen lock. Backups contain them too.
- **A phone link or QR code from somebody else.** It connects your phone to *their* computer. If you then start the phone's camera, joint positions (not pictures) go there, and so do the visits you do on the phone afterwards, with their pain numbers. Scan only the code on your own Mac.
- **A fresh code photographed within five minutes** by somebody on the same Wi-Fi. A phone you do not know then appears on the Mac; choose **Not my phone**.
- **Disturbance.** Somebody on the same Wi-Fi, above all one who once saw a code, can interrupt the phone link. They cannot read it.
- **GitHub and this project's GitHub account.** The app, `install.sh` and the phone page come from there. Whoever controls the account controls future versions. The app is not notarised by Apple.
- **The development server** (`npm run dev`) has no sign-in: every program and user on that computer can read it.
- **Files you export.** They hold your records and settings in plain text.
- **A wrong answer.** Fixed rules, not the model, decide when to stop, and answers are filtered, but no filter is complete. Correchu is not a medical device. If something hurts or you feel dizzy, stop, whatever the app says.

### Check it yourself

- **No listening port:** `lsof -nP -a -c Correchu -iTCP -sTCP:LISTEN` prints nothing. `lsof -nP -a -c Correchu -iUDP:47820` shows something only while the phone link is on.
- **No connection needed:** turn Wi-Fi off. Exercises, camera, records and your own video files keep working; YouTube videos do not.
- **Camera:** the green dot in the macOS menu bar shows when any app uses it. Check that it goes out when you finish.
- **Your files:** Settings > Privacy > Open folder shows everything that is kept.
- **Your download:** `gh attestation verify Correchu-3.1.0-arm64.dmg --repo HanbeenMoon/correchu`
- **The attacks we try on ourselves:** `node --test tests/security.test.mjs`.

Found a hole? Please report it privately; see [SECURITY.md](../SECURITY.md).
