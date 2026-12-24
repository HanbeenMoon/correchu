# 개인정보 · Privacy

[English](#english)

## 한국어

코렉추에는 계정, 광고, 사용 통계 수집, 업로드 기능이 없어요. 만든 사람은 내 기록을 받지 않아요.

### 어디에 무엇이 남나요

맥의 `~/Library/Application Support/Correchu` 폴더에 남아요. 폴더와 기록 파일은 내 계정만 읽을 수 있게 만들지만, 따로 암호화하지는 않아요. 백업(예: Time Machine)에는 함께 담길 수 있어요.

| 이름 | 내용 |
| --- | --- |
| `config.json` | 설정과 내가 고른 답. 별명, 장소 이름, 키, 돌볼 곳, 가진 도구, 되찾고 싶은 동작, 첫 화면에서 고른 몸 상태(저림, 임신 등), 불편하다고 고른 곳, 뺀 동작, 유튜브를 허락했는지 |
| `book.json` | 내가 넣은 운동(이름, 메모, 영상 주소, 배운 세기), 루틴, 달력의 일정과 표시 |
| `moves/` | 내가 넣은 영상 파일의 복사본과 그 영상에서 뽑은 사진 한 장 |
| `sessions/`, `reactions/` | 운동 기록, 잰 값, 몸 느낌 점수와 메모, 다음 날 답 |
| `series/` | 움직임의 시간별 수치 |
| `video/` | 영상. **영상 저장**을 켰을 때만 (처음에는 꺼짐) |
| `health.json` | 아이폰 건강 앱에서 내보낸 파일을 가져왔을 때의 요약 |
| `deleted.json` | 지운 기록이 다시 저장되지 않게 하는 번호와 시각 |
| `phone/` | 폰 연결용 인증서와 키, 연결한 폰의 이름과 마지막 접속 시각, 열쇠의 해시값, 최근에 지운 폰의 열쇠 해시값 |
| `models/` | 내려받은 모델 |
| `update.json` | 새 버전을 마지막으로 확인한 때 |
| `window.json`, `Shell/` | 창 크기, 그리고 앱 속 브라우저(Electron)가 스스로 쓰는 파일 |

폰에는 연결 정보가 브라우저 저장소와 홈 화면 주소에 남아요. 폰 화면의 파일도 오프라인에서 쓰려고 저장해요.

폰에는 **수첩**도 남아요. 루틴과 운동 목록, 최근 100일의 운동한 날과 한 동작, 오늘부터 사흘의 추천 운동, 앱이 고를 수 있는 동작 목록, 별명이에요. 맥이 보내는 수첩에는 잰 값, 아픈 곳, 몸에 대한 답이 없어요. 가볍게 하거나 쉬는 게 나은 날, 먼저 의사에게 물어봐야 하는 때라는 것만 전하고 왜 그런지는 보내지 않아요. 폰에서 직접 한 운동은 그때 답한 아픈 정도(0에서 10)도 폰에 남고, 맥을 만나면 건너가요. 맥 없이 쓰면 폰에만 있어요. 하다 만 운동과 고치다 만 루틴은 끝낼 때까지 폰에 남아요.

### 컴퓨터 밖으로 나가는 것

- **모델 내려받기**: 받기를 눌렀을 때만 시작하고, Hugging Face와 GitHub에서 받아요. 창을 닫아도 계속 받아요. 앱을 끝내면(⌘Q) 다음에 켤 때 이어서 받아요. 멈춰 두려면 **잠깐 멈춤**을 누르세요.
- **새 버전 확인**: 처음에는 꺼져 있어요. 켜면 앱을 열 때 하루 한 번까지, 또는 **지금 확인**을 눌렀을 때 GitHub에 최신 버전 번호를 물어요. 내 기록은 보내지 않아요.
- **유튜브 영상**: 처음 틀기 전에 물어봐요. 허락하면 앱이 `youtube-nocookie.com`의 재생기를 화면에 넣어요. 유튜브는 내 인터넷 주소와 본 영상을 알게 되고, 유튜브의 방침이 적용돼요. 내 기록은 보내지 않아요. 영상은 내려받지 않아요. 맥 앱은 재생기가 있는 동안만 바깥 연결을 열고, 닫으면 캐시를 지워요. 설정 > 개인정보 > **유튜브 영상 틀기**를 끄면 다음에 다시 물어봐요.
- **폰 화면**: 폰이 GitHub Pages에서 받아 와요. 그 뒤에는 저장해 둔 파일로 열리고, 인터넷이 있으면 브라우저가 새 버전이 있는지 다시 확인할 수 있어요. QR 코드의 연결 정보(주소의 `#` 뒤)는 서버로 전송되지 않아요.
- **폰 연결**: 같은 네트워크에서 폰과 맥이 직접 주고받아요. 중계 서버는 없어요. 한 번 연결한 폰이 있으면 앱을 열 때 연결이 저절로 켜져요.
- **공유 카드**: 카드 그림은 기기 안에서 만들고, **저장**, **복사**, **공유**를 눌렀을 때만 밖으로 나가요. 켠 항목만 그림에 들어가요. 별명, 장소 이름, 날짜, 루틴과 동작 이름, 잰 값은 카드를 만들 때마다 꺼진 채로 시작해요. 켜고 끄는 것과 상관없이 늘 나오는 것도 있어요. 운동 카드에는 그날 한 동작 하나를 하는 3D 사람이, 달력 카드에는 그달과 운동한 날, 그날 한 동작을 하는 3D 사람이 나와요. 운동하거나 잰 날에 바로 만든 카드에는 제목에 ‘오늘’이라고 쓰여요. 아픈 정도, 몸 느낌, 메모, 돌볼 곳, 건강 요약은 넣을 수 없어요. 복사하면 그림이 클립보드에 남아요. 맥에서 **공유**를 누르면 그림을 임시 폴더에 잠시 두고, 다음에 공유할 때나 앱을 끝낼 때 지워요. 올린 뒤에는 올린 곳의 방침이 적용돼요.
- **링크**: 영상, 논문, 소스, 내가 넣은 운동의 원본 링크를 누르면 내 브라우저에서 그 사이트가 열려요. 그 사이트의 방침이 적용돼요.
- **설치**: GitHub에서 앱을 받아요.

위의 접속에서는 상대 서버(GitHub, Hugging Face, YouTube)가 내 IP 주소를 볼 수 있어요.

### 데모와 샘플 화면

폰의 10초 데모와 맥의 **샘플로 둘러보기**는 지어낸 기록만 써요. 내 기록을 읽지 않고, 카메라와 폰 연결을 쓰지 않아요. 폰 데모는 브라우저 저장소에 아무것도 쓰지 않아요. 맥의 샘플 창은 내 기록과 따로 떨어진 임시 폴더를 쓰고, 창을 닫으면 그 폴더를 지워요.

### 카메라와 소리

- 카메라 화면은 기기 안에서 관절 위치를 읽는 데 써요. 영상 저장을 켜지 않으면 영상은 남기지 않아요.
- 관절 위치의 시간별 값(몸 좌표)은 다시 계산할 수 있게 남겨요. 설정 > 개인정보 > 몸 좌표 저장에서 끌 수 있어요.
- 등·얼굴 사진 기능의 사진은 저장하지 않고, 찍은 점의 위치와 값만 남겨요.
- 폰 카메라 모드에서는 영상이 아니라 관절 위치만 맥으로 가요.
- 말로 알려 주는 소리는 앱에 든 녹음이나 맥에 설치된 목소리로 나요. 글을 밖으로 보내서 소리를 만들지 않아요.
- 마이크는 쓰지 않아요. 권한을 묻지도 않아요.
- 물어보기에 적은 말은 저장하지 않고, 창을 닫으면 사라져요.

### 지우기

- 기록과 내 답: 설정 > 개인정보 > 모든 기록 > 지우기. 운동 기록, 영상, 건강 요약과 함께 키, 돌볼 곳, 가진 도구, 첫 화면에서 고른 몸 상태 같은 **나에 대한 답**도 지워지고 처음 화면으로 돌아가요. 남는 것은 화면·소리·카메라·언어 같은 컴퓨터 설정, 폰 연결 정보, 받은 모델, `update.json`, `window.json`, `Shell/`이에요.
- 운동 영상(내 모습)만: 설정 > 개인정보 > 저장한 영상 > 영상 지우기.
- 내가 넣은 영상만: 설정 > 개인정보 > 내가 넣은 영상 > 영상 지우기. 운동은 남고, 원래 파일은 건드리지 않아요.
- 모두: 앱을 끄고 앱과 위 폴더를 지우세요. 백업과 내보낸 파일은 따로 지워야 해요.
- 폰: 맥에서 모든 기록을 지우면 연결한 폰의 수첩도 지워요. 폰이 떨어져 있으면 다음에 이어질 때 지워지고, 그 뒤에 폰에서 한 것만 남아요. 연결을 끊으려면 맥의 폰 화면 > **연결했던 폰**(지금 연결돼 있으면 **내 폰이 아니에요**)에서 지우고, 폰에서 홈 화면 아이콘과 이 사이트의 데이터를 지우세요.

## English

Correchu has no account, ads, analytics or upload. The maker does not receive your records.

### What is kept, and where

In `~/Library/Application Support/Correchu` on your Mac. The folder and record files are readable only by your user account, but they are not encrypted by the app. Backups such as Time Machine may include them.

| Name | Contents |
| --- | --- |
| `config.json` | settings and your answers about yourself: nickname, names of places, height, areas to look after, equipment, goals, what you ticked on the first start (numbness, pregnancy and so on), body parts you marked as uncomfortable, movements you took out, whether you allowed YouTube |
| `book.json` | moves you added (name, note, video address, what was learned for counting), routines, plans and ticks on the calendar |
| `moves/` | a copy of each video file you added, and one picture taken from it |
| `sessions/`, `reactions/` | session records, measurements, how-you-feel scores and notes, next-day answers |
| `series/` | movement values over time |
| `video/` | video, only if you turn **save video** on (off at first) |
| `health.json` | a summary, if you imported an export from the iPhone Health app |
| `deleted.json` | ids and times that stop deleted records from being saved again |
| `phone/` | certificate and key for the phone link; names, last-seen times and key hashes of paired phones; key hashes of the last phones you deleted |
| `models/` | downloaded models |
| `update.json` | when the last check for a new version was made |
| `window.json`, `Shell/` | window size, and the files the browser inside the app (Electron) keeps for itself |

The phone keeps the pairing in browser storage and in its home-screen address, and caches the phone page for offline use.

The phone also keeps a **notebook**: your routines and list of moves, the days of the last 100 with the moves done, the suggested moves for today and the next two days, the moves the app may choose from, and your nickname. What the Mac sends holds no measurements, no sore places and no answers about your body. It says only that a day should be an easy one or one of rest, or that you should ask a doctor first, never why. A visit done on the phone also keeps the pain number you gave (0 to 10) on the phone and hands it to the Mac when they meet. Used without a Mac, it stays on the phone only. A visit you broke off and a routine you were still editing stay on the phone until you finish them.

### What leaves the computer

- **Model downloads**: start only when you press download, from Hugging Face and GitHub. Closing the window does not stop one. If you quit the app (⌘Q), it goes on the next time you open it. Press **Pause** to stop it.
- **Update check**: off at first. The app asks GitHub for the latest version number at most once a day at start if you switch this on, and when you press **Check now**. No records are sent.
- **YouTube videos**: the app asks before the first one. If you allow it, YouTube's player from `youtube-nocookie.com` is put on the screen. YouTube learns your internet address and what you watch, under its own policies. No records are sent, and no video is downloaded. The Mac app opens the way out only while a player is on screen and clears its cache afterwards. Switch **Play YouTube videos** off under Settings > Privacy to be asked again.
- **Phone page**: your phone fetches it from GitHub Pages. After that it opens from the cache; when there is internet, the browser may check for a newer version. The pairing data in the QR code (after `#` in the address) is not sent to the server.
- **Phone link**: phone and Mac talk directly on the same network. There is no relay server. Once a phone has been linked, the link comes on by itself when the app starts.
- **Cards to share**: the picture is made on the device and leaves it only when you press **Save**, **Copy** or **Share**. Only what you switched on is in it. Nickname, name of the place, date, names of routines and moves, and measured values are off at the start of every card. Some things are there whatever you switch: an exercise card shows a 3D figure doing one of the moves of that day, and the calendar card shows the month, the days on which you did something, and a figure doing a move from each of them. A card made on the day itself says “today” in its title. Pain, how you felt, notes, areas to look after and the health summary can't be put on one. **Copy** leaves the picture on the clipboard. **Share** on the Mac puts it into a temporary folder, which is deleted the next time you share or when the app quits. Once posted, the policies of the place you posted it to apply.
- **Links**: video, study and source links, and the originals of moves you added, open in your browser, under those sites' policies.
- **Installing**: the app comes from GitHub.

For these connections the other server (GitHub, Hugging Face, YouTube) can see your IP address.

### The demo and the sample window

The 10-second demo on the phone and **Look around with samples** on the Mac use made-up records only. They don't read yours, and use neither the camera nor the phone link. The phone demo writes nothing to the browser's storage. The Mac's sample window works in a temporary folder apart from your records and deletes it when you close the window.

### Camera and sound

- Camera pictures are used on the device to find joint positions. No video is kept unless you turn saving on.
- Joint positions over time (body points) are kept so that values can be worked out again. You can switch that off under Settings > Privacy > Keep body points.
- The back and face photo features do not save the picture, only the points and values.
- In phone camera mode, joint positions go to the Mac, not video.
- Spoken cues are recordings inside the app or voices installed on the Mac. No text is sent away to be turned into speech.
- The app never uses the microphone and never asks for it.
- What you type in the ask sheet is not saved and is gone when you close it.

### Deleting

- Records and your answers: Settings > Privacy > All records > Delete. Sessions, video and the health summary go, and so do your answers about yourself (height, areas, equipment, what you ticked on the first start); the app starts over. What stays: settings about the computer (screen, sound, camera, language), phone pairings, downloaded models, `update.json`, `window.json` and `Shell/`.
- Videos of yourself only: Settings > Privacy > Saved video > Delete videos.
- Videos you added only: Settings > Privacy > Videos you added > Delete videos. The moves stay, and your original files are not touched.
- Everything: quit the app, then delete the app and the folder above. Delete backups and exported files separately.
- Phone: deleting all records on the Mac also clears the notebook of a linked phone, at the latest when the two meet again; only what you did on the phone after that stays. To unlink it, on the Mac's phone screen open **Phones you've linked** (if it is connected now: **Not my phone**) and delete it, and remove the home-screen icon and site data on the phone.
