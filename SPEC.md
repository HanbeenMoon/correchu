# Correchu (코렉추): specification

## 한국어 요약

1. 코렉추(2 버전까지 주추)는 카메라로 내 움직임을 보며 운동을 따라 하고, 전후 모습을 스스로 비교해 보는 생활 운동·자세 습관 도우미예요.
2. 맥 앱(Electron)과 폰 웹 앱이 있어요. 의료기기가 아니고, 병이 있는지 판단하지 않아요.
3. 카메라 화면, 잰 값, 메모는 내 기기 밖으로 나가지 않아요. 계정도 업로드도 없어요. 유튜브 영상은 허락한 뒤에 유튜브의 재생기로 틀어요.
4. 글은 적게, 3D 인형이 보여 줘요. 운동 중 지적은 한 번에 하나만 해요.
5. 오늘 할 일은 쓸 시간, 돌볼 곳, 가진 도구, 통증과 지난번 반응으로 정하는 고정된 규칙이에요.
6. 화면 속 숫자는 카메라 추정치예요. 내 오차보다 작은 차이는 달라졌다고 하지 않아요.
7. 값을 좋다 나쁘다로 판정하지 않고, 효과를 약속하지 않아요.
8. 저림, 힘 빠짐, 날카로운 통증, 평소와 다른 숨참, 어지러움이 있으면 멈춰요.
9. 모델 내려받기는 선택이에요. 멈출지 같은 안전 판단은 모델이 아니라 고정 규칙이 정해요.
10. 영상(유튜브 주소, 파일)을 넣어 내 운동을 만들고, 루틴과 달력으로 정해 둘 수 있어요. 폰은 맥이 없어도 쓸 수 있어요.
11. 파일 형식과 서버 경로는 [docs/CONTRACTS.md](docs/CONTRACTS.md), 근거는 [RESEARCH.md](RESEARCH.md)에 있어요.

Version 3.1.0. Formats and routes: [docs/CONTRACTS.md](docs/CONTRACTS.md). Evidence: [RESEARCH.md](RESEARCH.md). Privacy: [PRIVACY.md](PRIVACY.md). Words and contributing: [CONTRIBUTING.md](CONTRIBUTING.md).
Tables between `table:` marks are generated from the code by `node docs/make-tables.mjs`; do not edit them by hand.

## 1. What it is, and is not

Intended use, word for word:

> 카메라로 내 움직임을 보며 운동을 따라 하고, 전후 모습을 스스로 비교해 보는 생활 운동·자세 습관 도우미입니다.
>
> A home exercise and posture-habit companion: it shows each move, talks you through it, and lets you compare your own before and after.

The notice that goes with it:

> 의료기기가 아니에요. 질병이 있는지 판단하거나 치료하지 않아요. 화면의 숫자는 카메라 추정치라 틀릴 수 있어요. 아프거나 저리거나 어지럽거나 숨이 차면 멈추세요. 진단받은 질환, 수술 이력, 임신이 있으면 먼저 의사와 상의하세요.
>
> Not a medical device. It can't tell whether you have a condition, and it doesn't treat one. Camera numbers are estimates and can be wrong. Stop if it hurts, goes numb, or you feel dizzy or short of breath. If you have a diagnosed condition, past surgery or are pregnant, ask a clinician first.

It is not a medical product. It measures the outside of a body and its movement, not bones or organs. It gives no verdict on a value, no score against a norm, and no programme for one side of the body.

**For** an adult who exercises alone at home: chooses at the desk, then moves 2 to 3 m away from the Mac.

## 2. Principles

- Records, pictures and measurements are not sent anywhere. The app reaches the internet only for things the person starts or switches on: a model download, an external link, a YouTube video (asked once), the update check (off at first).
- Nothing is made for one particular person. Names (a nickname, places) are settings and empty at first. The phone fetches its page from GitHub Pages.
- Little text. About 40 visible words a screen at most. Background sits behind a small "왜?".
- The figure shows it: how to do a movement, the usual mistake, where to stand.
- One change at a time: one cue, one reason for the day's plan, one likely cause when something fails.
- No promise of an effect.
- Never judge a value. A number is shown against the person's own earlier numbers, next to its error.

## 3. Screens and flow

| Route | Screen |
| --- | --- |
| `#/start` | First start: hello, promise, safety, doctor (only after a warning sign), care, gear, length, height, place, camera, ready (with an optional nickname) |
| `#/` | Today: the figure does today's movements, a dial for minutes, one start button; asks how last time went, and whether to take out a movement the answers speak against ("…는 빼 둘까요?") |
| `#/plan` | Calendar: week and month, routines and repeating days (section 9) |
| `#/moves` | Own movements first, then the app's as a wall of figures, filtered by pointing at a body; one movement with its figure or video |
| `#/mine/new`, `#/mine/:id` | Put a video in and get a movement; change it (section 8) |
| `#/run` | A visit, full screen: where it feels bad, look at how you stand, movements, same look again, how it feels now |
| `#/result/:id` | Before against after with the measurement error, and what to change next time |
| `#/body`, `#/numbers` | Own posture shown by the figure; every number for those who want them |
| `#/photo`, `#/health` | Weekly back and face photos (points placed by hand, picture kept in memory only); iPhone Health export |
| `#/phone`, `#/settings` | Link a phone and forget one; settings in five groups (me, device, models, privacy, about); places and the nickname are among them |
| Ask sheet | Opened over any screen with the bar, by its button or `/`: section 12 |

`only=measure` or `only=<movement id>` in the `#/run` address runs a part of a visit, `routine=<id>` a routine, `plan=<key>` a day of the calendar. Next, pause, skip, redo, stop and pain come from keys, buttons or the phone, through one place (`web/js/control.js`); both hands raised over the head also means next while the app is waiting. A covered, minimised or locked window pauses a session and, after 3 seconds, lets go of the camera. The phone is an app of its own as well (section 10).

## 4. How the plan is made

`shared/plan.mjs`, fixed rules, no model. Inputs: the date, past session summaries, the next-day answer, today's pain, minutes (10, 15, 20, 30; default 20), how much to measure (`glance`, `short`, `daily`), care areas (`neck`, `back`, `hip`, `core`, `breath`), gear, level (1 or 2), exercises switched off.

- Load: **stop** with a warning sign today, or numbness or lost strength since last time. **Rest** with pain 7 or more. **Light** (gentle movements, fewer sets) when last time left the person worse, pain is 5 or more, or a warning sign was reported last time.
- A normal day: one breathing opener, standing tall, 3 to 9 main movements, one closer on the mat, fitted to the time left after measuring. The focus group is the one that waited longest, a cared-for group counting double; a group that was never done counts as having waited since shortly before the first day. Yesterday's movements come last.
- The ledger (`shared/ledger.mjs`) counts what followed each exercise. After holds or pain the movement gets one set fewer by itself. When the answers speak against it more strongly, 오늘 asks whether to take it out; it goes only on a yes, and a no holds until the movement is done again.
- The level is the person's setting; the app does not raise it by itself. After six easy visits in a row 오늘 asks, if the next level brings a new movement. 내 몸 offers a full measurement after seven days.
- The result carries one sentence of reason. The score thresholds are cautious working rules, not proven limits.

## 5. Measuring

MediaPipe pose and face landmarks on this machine. `shared/features.mjs` turns a frame into numbers, the same for measurement and live coaching. `shared/measure.mjs` turns a recording into values `{v, sd, n, q}`, where `q` is `ok`, `low` (shown, marked) or `bad` (not used).

- **Sign rule:** plus means towards the person's own right (tilt: right side lower; rotation: turned right; back in a forward bend: right side higher; side view: forward). Cameras are not mirrored before the model.
- Lengths in cm are estimates scaled from the person's height.
- Front and back views are averaged, which cancels the camera's roll. The picture and its mirror image are averaged, which removes much of the model's left-right bias (`config.average`).
- **Tiers:** A may be used to judge change over days, once larger than the error; B only against the same step on another day; C (depth or mesh estimates) is a direction hint and never judged.
- **Own error:** from repeats within a day and from differences between neighbouring days, as `1.96 × √2 × SEM` with a floor of a third of the provisional value. Until there are enough repeats the provisional value below is used.
- A difference smaller than the error reads as "within". A change counts as steady after three days in a row on the same side of the baseline (the first three baseline days, else the first day).
- **How sure:** low. In a synthetic test (rendered bodies, good light) the pose model saw only about 0.7 to 0.8 of a real shoulder tilt, with 0.3 to 0.5 degrees of noise a photo ([RESEARCH.md](RESEARCH.md#what-the-camera-can-see)). Real rooms are worse.

<!-- table:protocols (docs/make-tables.mjs) -->
| Protocol | Minutes | Before | After |
| --- | --- | --- | --- |
| `glance` | 0.5 | static_front | static_front |
| `look` | 0.8 | static_front, static_right, static_back | – |
| `daily` | 9.6 | static_back, static_front, static_right, squat, single_r, single_l, bend_side, neck_turn, trunk_turn, breath, breath_deep, jaw_closed, jaw_open | static_back, static_front, squat, neck_turn, trunk_turn, breath, breath_deep |
| `short` | 5 | static_back, static_front, squat, neck_turn, trunk_turn, breath_deep, jaw_closed | static_back, static_front, squat, neck_turn |
| `baseline` | 10.4 | static_back ×3, static_front ×3, static_right, static_left, squat ×2, single_r, single_l, bend_side, neck_turn ×2, trunk_turn, breath, breath_deep, jaw_closed ×2, jaw_open | static_back, static_front, neck_turn |
| `weekly` | 6.2 | static_back, static_front, static_right, static_left, squat, single_r, single_l, bend_side, bend_phone, bend_phone_low, neck_turn, trunk_turn, breath, breath_deep, jaw_closed, jaw_open | – |
| `strength` | 3.1 | heel_r, heel_l | – |
| `quick` | 0.5 | static_back, static_front | – |
<!-- /table:protocols -->

<!-- table:metrics (docs/make-tables.mjs) -->
| Group | Tier | Metric (provisional smallest change) |
| --- | --- | --- |
| 서기 | B | `head_tilt` 3°, `pelvis_tilt` 3°, `head_shift` 2cm, `arm_gap` 3cm, `knee_dev_r` 6°, `knee_dev_l` 6°, `stance_width` 3cm |
| 서기 | A | `shoulder_tilt` 2.5°, `trunk_lean` 2°, `trunk_shift` 2cm, `pelvis_shift` 2.5cm |
| 서기 | C | `twist` 10°, `shoulder_yaw` 10°, `pelvis_yaw` 10°, `foot_out_r` 10°, `foot_out_l` 10° |
| 점검 | C | `camera_roll` 1° |
| 옆모습 | B | `head_forward` 5°, `trunk_forward` 3°, `pelvis_forward` 3cm, `head_forward_2` 5°, `trunk_forward_2` 3°, `pelvis_forward_2` 3cm |
| 스쿼트 | B | `sq_reps` 1회, `sq_depth` 10%, `sq_up_time` 0.5초, `sq_shift_down` 2.5cm, `sq_tilt_up` 4°, `sq_lean_up` 4°, `sq_knee_r` 8°, `sq_knee_l` 8° |
| 스쿼트 | A | `sq_shift_up` 2.5cm, `sq_yaw_up_imu` 5° |
| 스쿼트 | C | `sq_yaw_up` 10° |
| 돌리기 | A | `neck_yaw_r` 8°, `neck_yaw_l` 8°, `neck_yaw_diff` 8°, `turn_shift_r` 2.5cm, `turn_shift_l` 2.5cm, `trunk_yaw_r_imu` 10°, `trunk_yaw_l_imu` 10° |
| 돌리기 | C | `trunk_yaw_r` 12°, `trunk_yaw_l` 12° |
| 한발 서기 | B | `sl_r_time` 5초, `sl_l_time` 5초, `sl_r_sway` 1cm/초, `sl_l_sway` 1cm/초, `sl_r_drop` 4°, `sl_l_drop` 4°, `sl_r_lean` 4°, `sl_l_lean` 4° |
| 뒤꿈치 들기 | B | `hr_r_reps` 7회, `hr_l_reps` 7회, `hr_diff` 9회, `hr_r_height` 2.5cm, `hr_l_height` 2.5cm |
| 숙이기 | B | `bend_angle` 10° |
| 숙이기 | A | `atr_upper` 5°, `atr_low` 5° |
| 호흡 | A | `br_rate` 4회/분 |
| 호흡 | B | `br_shoulder` 0.4cm, `br_chest` 0.4cm, `br_lr` 20%, `bd_chest` 0.8cm, `bd_shoulder` 0.8cm, `bd_lr` 20% |
| 턱 | B | `jaw_dev` 2mm, `jaw_angle` 2°, `mouth_tilt` 2°, `jaw_open` 5mm, `jaw_open_dev` 2.5mm, `jaw_open_path` 2.5mm |
| 등 사진 | A | `bp_shoulder` 2.5°, `bp_axilla` 2.5°, `bp_waist` 2.5°, `bp_waist_angle` 3.6°, `bp_c7_shift` 1.5cm |
| 등 사진 | B | `bp_potsi` 10점 |
| 얼굴 사진 | A | `fp_jaw` 2mm, `fp_mouth` 2.5° |
| 직접 적은 값 | B | `weight` 2kg, `load_diff` 9%, `chest_expand` 1.7cm, `sleep_h` 1시간, `steps_prev` 2000걸음, `gait_asym` 5% |
<!-- /table:metrics -->

## 6. Coaching, and when it stops

`shared/coach-rules.mjs` is a state machine without audio or screen. At the start of an exercise it takes the person's own start position. A cue needs a deviation that is larger than the band, has lasted its dwell time, and follows no recent cue. Bad tracking never produces one. The band is never narrower than the rule's least band or the person's quiet wobble, and widens to how far the person usually strays, so that a long habit is not stopped every time. If words do not help, the movement is held. The person picks `repeat` (default), `first` or `off`, and how often cues are spoken. When a movement has had too many cues, the result screen offers to widen its band.

<!-- table:rules (docs/make-tables.mjs) -->
| Rule | Watches | Least band | Dwell | Judged | Said above (+) | Said below (−) |
| --- | --- | --- | --- | --- | --- | --- |
| `pelvis_shift` | `pelvis_shift` | ±2cm | 0.7 s | always | 골반을 왼쪽으로 | 골반을 오른쪽으로 |
| `trunk_shift` | `trunk_shift` | ±2cm | 0.7 s | always | 가슴을 왼쪽으로 | 가슴을 오른쪽으로 |
| `seat_shift` | `hip_x` | ±2.5cm | 0.7 s | always | 왼쪽 엉덩이도 눌러요 | 오른쪽 엉덩이도 눌러요 |
| `trunk_lean` | `trunk_lean` | ±3° | 0.7 s | always | 몸을 왼쪽으로 세워요 | 몸을 오른쪽으로 세워요 |
| `shoulder_x` | `shoulder_x` | ±2.5cm | 0.6 s | always | 몸은 가운데 두세요 | 몸은 가운데 두세요 |
| `shoulder_stay` | `shoulder_x` | ±4cm | 0.9 s | always | 어깨는 두고 골반만 | 어깨는 두고 골반만 |
| `pelvis_yaw_up` | `pelvis_yaw` | ±6° | 0.25 s | rising | 골반은 앞을 보게 | 골반은 앞을 보게 |
| `pelvis_shift_up` | `pelvis_shift` | ±2.5cm | 0.25 s | rising | 왼발도 같이 밀어요 | 오른발도 같이 밀어요 |
| `pelvis_shift_down` | `pelvis_shift` | ±2.5cm | 0.3 s | sitting down | 왼발에도 실어 주세요 | 오른발에도 실어 주세요 |
| `knee_r` | `knee_dev_r` | ±7° | 0.3 s | moving | 오른 무릎을 바깥으로 | – |
| `knee_l` | `knee_dev_l` | ±7° | 0.3 s | moving | 왼 무릎을 바깥으로 | – |
| `shoulder_rise_r` | `rise_r` | ±1.2cm | 0.9 s | always | 오른 어깨를 내려요 | – |
| `shoulder_rise_l` | `rise_l` | ±1.2cm | 0.9 s | always | 왼 어깨를 내려요 | – |
| `height_drop` | `tall` | ±1.5cm | 1.2 s | always | – | 정수리를 위로 |
| `head_tilt` | `head_tilt` | ±4° | 0.9 s | always | 고개를 세워요 | 고개를 세워요 |
| `pelvis_drop` | `pelvis_drop` | ±4° around -2.5° | 0.6 s | always | 올린 발 쪽 골반 위로 | – |
| `back_level` | `imu_tilt` | ±4° | 0.5 s | always | 허리를 수평으로 | 허리를 수평으로 |
| `jaw_side` | `jaw_dev` | ±2mm | 0.4 s | always | 턱은 가운데로 | 턱은 가운데로 |
<!-- /table:rules -->

<!-- table:limits (docs/make-tables.mjs) -->
| Limit | Value |
| --- | --- |
| Same cue again after | 7 s |
| Between any two cues | 3.5 s |
| Cues a minute, at most | 6 |
| "Doing well", at most once in | 20 s |
| Counts as back inside at | 70% of the band |
| Coaching stops when the body is lost for | 1.5 s |
| Movement is held if still out this long after its cue | 4 s |
| Held when the same cue returns in one set | 3 times |
| Set ends at hold number (`repeat` / `first` / `off`) | 2 / 4 / never |
<!-- /table:limits -->

## 7. Safety

- First start asks about numbness, chest pain or breathlessness, recent injury or surgery, and pregnancy. A yes leads to "ask a doctor first"; whoever has not asked can look around. Numbness or breathlessness that has been the same for years can be answered with exactly that: people who live with it are not made to claim a visit they did not have. The movements it keeps out stay out, and every stop rule stays.
- A visit starts with where it feels bad. A warning sign or a stop day means nothing is moved.
- Pain during exercise: the number decides what is offered first, and the person decides. 7 or more offers ending the visit; 5 or more, or a rise of 2 since the start, offers skipping the movement. A number sent from the phone is applied as offered.
- "Stop" always works, by key, button or phone.
- The exercise library is direction-neutral: nothing loads one side more than the other. Each entry says what the camera can and cannot see.
- When to call an emergency number or see a doctor is listed in [README.en.md](README.en.md#what-it-does-not-do).

<!-- table:flags (docs/make-tables.mjs) -->
| Sign | The person reports | The app says |
| --- | --- | --- |
| `chest` | 가슴이 아프거나 조여요 | 앉아서 쉬세요. 가라앉지 않으면 119에 전화하세요. |
| `breath` | 갑자기 숨이 차요 | 앉아서 쉬세요. 가라앉지 않으면 119에 전화하세요. |
| `sudden` | 갑자기 한쪽 힘이 빠지거나 말이 어눌해요 | 금방 나아졌더라도 지금 119에 전화하세요. |
| `saddle` | 사타구니가 둔하거나 대소변이 조절되지 않아요 | 지금 응급실로 가세요. |
| `dizzy` | 어지럽거나 식은땀이 나요 | 바로 앉거나 누우세요. 정신이 흐려지면 119에 전화하세요. |
| `numbness` | 저리거나 감각이 둔해요 | 오늘은 여기까지 하세요. 계속되면 병원에 가 보세요. |
| `weakness` | 팔이나 다리에 힘이 빠져요 | 오늘은 쉬세요. 나아지지 않으면 미루지 말고 병원에 가세요. |
| `sharp` | 찌르는 듯 아파요 | 그 동작은 멈추세요. 내일도 아프면 그 동작을 빼세요. |
<!-- /table:flags -->

## 8. Own movements

A movement somebody adds has a name, goes by time or by count, is done standing, sitting or on a mat, and may have a video: a YouTube address (also Shorts), another address, or a file. Only the name and the amount are asked for. A file is played first, refused when Chrome cannot play it or it is larger than 2 GB, and copied into the data folder with one still picture. A linked video is never downloaded: YouTube plays in its own player after the person has allowed it, other sites open the original. Parts of a video and a speed can be chosen.

Following along shows the video large, with time or count beside it and never over it. Each press counts one. A button beside the start, and again on the pause screen, lets the camera count instead: it is shown three repetitions and learns from them (`shared/count.mjs`); when that fails twice, pressing goes on. It may say count, tempo and range against the person's own demonstration, never whether a movement was done well. A visit that needs no camera keeps it off. The app has not checked these movements; it says so once, and the pain rules hold for them as for its own.

## 9. Routines and calendar

A routine is a named list of movements, the app's and own ones, with a colour, an order and sets. It comes back on chosen weekdays or every so many days, or stands on one day, with a time or a cue. A single day can be left out, moved or given another time, and can be ticked off without the app. The app's own plan can be put on the calendar as well. A routine is taken as it is; only the pain rules hold for it too: no movement on a day of warning signs or strong pain, half the sets on a light day (`routinePlan` in `shared/today.mjs`). `shared/calendar.mjs` writes an `.ics` file for another calendar. Suggestions (`shared/habits.mjs`) come only from what was done: a weekday or a time that came back often enough, shown with its count, and a no is kept.

**Cards.** Three pictures to give away: a finished visit, how somebody stood, a month with the days on which something was done. 1080x1350 or 1080x1920, light or dark, drawn on the device (`web/js/card.js`) with the trace of a movement by the 3D figure. `shared/card.mjs` alone decides what may stand on one. At the start of every card only this is on: minutes and number of movements, which measurement it is, days in a row. Nickname, place, date, names of routines and movements, and measured values wait for the person's switch; only the card of a month cannot do without its days. Pain, answers, notes and health data are never offered, and a visit that ended with a warning sign or pain of 7 or more gives no card. "In a row" counts the days something was planned for; a day off, or one left out or moved, is no gap. The number stands on the card only, and the calendar never says that a row was broken. A card names the app and, once there is one, its account (`BRAND.social`).

## 10. Phone app and link

The phone page is static, served from GitHub Pages, cached for offline use and put on the home screen. It has four tabs: today, calendar, moves and Mac. It keeps a notebook (`phone/notebook.mjs`), so that it opens at once and is of use without the Mac, and hands its changes and visits over when it is near the Mac again. A person with only a phone can plan and follow: a ring for the time, or a ring to tap for each repetition, and the same question about pain before and after. A visit that a call or another app interrupts can be resumed. Own video files stay on the Mac, and YouTube is asked about on the phone separately.

The Mac shows a QR code whose part after `#` holds the Mac's addresses, port, certificate fingerprint and a one-time secret, so it never reaches the page's host. Phone and Mac then talk directly over the local network: WebRTC data channels over UDP, no relay, no STUN server. The secret works once, for five minutes; after that the phone uses its own token, of which the Mac keeps only a hash. Linked, the phone is also a second camera from the side, a motion sensor and a remote control. It sends joint positions, sensor rows, button presses, changes to the book and visits, never pictures.

The link opens when the person opens the phone screen. When a phone is already known it also comes on by itself at start, without a code, so only known phones get in. A link that names another Mac than the one the phone knows, or an address outside the local network, is asked about on the phone first. Threats: [docs/threat-model.md](docs/threat-model.md).

**Demo.** `demo/` is the same phone app with made-up records, playing itself in ten seconds: a saved video is put in, becomes a movement in a routine for today, and stands in the calendar. Everything it knows is in memory: it neither reads nor writes the browser's storage and has no Mac, camera or service worker. On the Mac, Correchu > 샘플로 둘러보기 starts the app a second time with a temporary data folder of its own, deleted at the end. The films and pictures for posts are made from these two ([docs/marketing.md](docs/marketing.md)).

## 11. Data and files

Everything is in `~/Library/Application Support/Correchu` (development: `--data <dir>`, or `~/.local/share/correchu`). A folder of version 2 (`Juchu`) is renamed to it at the first start. The data folder may not be inside the app or a Git checkout. Files are readable by the user only and are not encrypted. Records are JSON; time curves are gzip JSON; video of the person is kept only if switched on. Own movements, routines and days are one document, the book. Deleting is real: a deleted record's id is remembered so that another window cannot save it again. Exports are JSON or CSV. Layout and formats: [docs/CONTRACTS.md](docs/CONTRACTS.md#data-folder).

## 12. Asking questions, and local models

**The sheet** (`web/js/ask.js`) opens over the screen one is on, with three questions that fit that screen. A question carries the screen, the movement or record open on it, and the last three exchanges. Closing the sheet forgets them. An answer can show movements, values, links to screens, and at most one change of settings, which happens only when its button is pressed and can be undone.

**Without a model** (`server/talk/`) the app answers from what it knows: every movement and value, short answers about the app, and rules over the person's records (today's plan, past visits, values against their own usual). When nothing fits it says so and offers screens.

**With a model** (optional, Apple silicon only) free wording is understood better and the answer is put into words by the model. `models/manifest.json` fixes the packs, the llama.cpp release, addresses, sizes and SHA-256 ([MODELS.md](MODELS.md)). The model server listens on a private Unix socket with a random key and stops after five minutes without use.

The guard (`server/talk/guard.mjs`) is fixed code around the model:

- Before anything else: words about danger or pain, and questions about conditions, medicines or a verdict on the body, get fixed answers. No model is asked.
- The model gets exercise texts, the screen's record or movement, today's plan, recent visits (with the pain scores and next-day answers), values against the person's own usual, settings, the person's own goal texts, the question and the last three exchanges. No pictures, joint positions, notes or file names.
- After the model: the answer must pass checks on characters, length, politeness, banned claims, pushing through pain, other exercises or devices, claiming to have changed something, a mix-up of movements, and numbers (only numbers it was given). Two tries, then the app's own answer.

The model never changes a setting and never decides when to stop. On a result screen, the first suggested question asks for that record to be explained. Nothing is asked by voice: the app has no access to the microphone.

## 13. The figure and the pose format

A 3D body (`web/figure/body.bin`, built by `tools/body/`) drawn with plain WebGL2 by `web/figure/index.mjs`: `showFigure(canvas, options)`. Its T-shirt and shorts are painted by the shader (`wear` in `web/figure/view.mjs`). Its shoulders have more points, three helper joints a side and eight correction shapes; `Body.settle()` drives them from the direction and the roll of the upper arm. Where the turning spine and the arm pull at the same skin, under the armpits, a point has up to six joints instead of four. `tools/body/shoulder.py` fits all of that to soft tissue which `tools/body/flesh.py` calculates in 160 positions of the arm. A movement in `web/figure/moves/` (`stand`, `seated`, `floor`, with shared `base` poses) has the same id as its exercise: a view, body parts in focus, named `poses`, timed `steps`, things around it, and `wrong`, the usual mistake shown as a ghost. A pose is plain numbers: degrees, metres, directions `[own left, up, front]`; the format is described at the top of `web/figure/pose.mjs`. On the first screens and on the page of one movement (`friendly: 'home'` and `'page'` in `showFigure`) people may turn the figure, and it looks at a pointer that is near and answers a press: `hands.mjs` reads the pointer and leaves things out while pictures come late, `friend.mjs` turns touches into numbers on springs, `answers.mjs` holds the answers. A hand that hangs beside a leg makes way when an answer brings the two together (`beside` in `pose.mjs`). Where a side that is turned to the front is wider than the picture, the camera steps back until nothing is cut off. While somebody exercises, is measured or chooses, the figure takes no notice of anybody. `measured.mjs` poses the figure with a person's own values. `node tools/figure/checks.mjs <id>` checks that a movement is physically possible.

## 14. Words and languages

Korean is the source: every visible string goes through `t` from `shared/i18n.mjs`, and the Korean sentence is the key; English is in `shared/en/` (joined by `shared/en.mjs`). Language follows `config.lang`, else the system. Short, polite 해요체, plain words, no exclamation marks, no praise phrases. Words that would make it a medical claim are listed in [CONTRIBUTING.md](CONTRIBUTING.md). Spoken cues play the app's own recordings (`web/voice`, made by `tools/voice`). A sentence without a recording, or a computer voice chosen in the settings, goes to a voice installed on the Mac; without either, the cue stays on screen with a beep.

## 15. Testing

```sh
npm test                 # unit tests, including these documents
npm run test:browser     # screens in a real browser with a synthetic person (needs Chrome)
npm run test:phone       # the phone page and its link, in the same browser
npm run test:pose        # the real pose model watches the 3D figure, in the right form and in the wrong one (needs a graphics card)
npm run test:electron    # app tests
```

The server rejects foreign origins and sends `connect-src 'self'`. Browser tests fail on any request that leaves the machine; a stand-in takes the place of YouTube's player. No test uses a real camera.
