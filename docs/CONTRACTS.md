# Contracts

Names, shapes and ownership between the parts of the app, as the code is. If code and this file disagree, fix one of them in the same change. What the app does and why: [SPEC.md](../SPEC.md).

## Parts

| Folder | Owns |
| --- | --- |
| [`shared/`](../shared) | Measuring, coaching, planning, words. No DOM, no Node APIs |
| [`server/`](../server) | Request handler, record store, export, phone link, model downloads and runner |
| [`app/`](../app) | Electron: window, `app://` protocol, permissions, menu, update check |
| [`web/`](../web) | Screens (`js/views/*` export `mount(root, ctx)` and return a clean-up), [`figure/`](../web/figure) |
| [`phone/`](../phone), [`demo/`](../demo) | Static phone page and the same page on samples; their file lists are in [`phone/files.mjs`](../phone/files.mjs) |
| [`models/manifest.json`](../models/manifest.json) | Model packs |

## Conventions

- Plus is the person's own right (SPEC section 5). Degrees, cm, mm, ms.
- Times are ms since the epoch on the server's clock (`now()` in `server/config.mjs`), except `at` in a reaction, an ISO string. Dates are local `YYYY-MM-DD`.
- Record ids match `^[A-Za-z0-9_-]{1,64}$`. Documents carry `schema: 1`. Ids of the book: `my_` movement, `r_` routine, `p_` repeating rule, `o_` single day, then 6 to 20 of `a-z0-9`; places `pl_` the same way.

## Requests

The Mac app serves `app://local` through the same handler as the development server, `npm run dev` (`http://127.0.0.1:8420`, up to ten ports higher if taken; `--port`, `--data`, `--no-phone`, `--sample ko|en`). The development server listens on 127.0.0.1 only and checks the `Host` header.

**Look around with samples** in the app menu starts the app once more with `--demo --lang=ko|en`: an invented person (`server/sample.mjs`) in a new temporary folder that goes when that process ends, however it ends; and it ends when the app that opened it does. There is no camera, phone, model or update check, and a strip under the app says that these are samples; its button lets the app play itself (`web/js/demo.js`). `--sample` gives the development server the same, for films and tests. The page plays only when `GET /api/state` answers `sample: true`, which no address and no setting can bring about.

- A request with a foreign `Origin` or `Sec-Fetch-Site: cross-site` is refused. Every method other than GET and HEAD needs `X-App: 1`.
- JSON bodies up to 8 MB. Errors: `{ "error": { "code", "message" } }` with a 4xx or 5xx status.
- Response headers (CSP with `connect-src 'self'`, COOP, COEP, no-store) are in `server/static.mjs`.
- Static: `/` and `/web/*` (also `/js`, `/css`, `/figure`, `/assets`), `/shared/*`, `/vendor/*`, `/phone/*`, `/models/manifest.json`.

## Routes

| Method and path | Input | Answer |
| --- | --- | --- |
| GET `/api/state` | | `{app:'correchu', version, icon, now, dataDir, node, bytes, videoBytes, phone, config, damagedBook, counts:{sessions, reactions}}`, with `sample: true` on samples; `damagedBook` is the file name of the newest book that had to be put aside, or null |
| GET `/api/time` | | `{now}` |
| GET, PUT `/api/config` | PUT: keys to merge | the whole config |
| GET `/api/sessions` | `?from&to` | `{sessions:[{id, date, kind, startedAt, endedAt, env:{place}, plan?, summary}], problems:[{file, error}]}` |
| GET `/api/book` | | the book (below); 500 `newer_file` when a newer version wrote it: it is left alone |
| POST `/api/book` | `{acts}`: 1 to 100 changes, all or none | the book; 400 `invalid_input` |
| GET, HEAD `/api/moves/:id/video`, `.../picture` | `Range` | the file; 404 |
| PUT `/api/moves/:id/video` | `video/*` up to 2 GB, sent before the movement is saved | `{ok, bytes}` |
| PUT `/api/moves/:id/picture` | `image/jpeg` up to 1 MB | `{ok, bytes}` |
| GET, PUT, DELETE `/api/sessions/:id` | PUT: session document | document; DELETE `{ok}` (with series and video) |
| GET, PUT `/api/sessions/:id/series/:cid` | PUT: series document, up to 64 MB; the session must exist | document |
| GET, HEAD `/api/sessions/:id/video/:cid` | `Range` | WebM |
| PUT `/api/sessions/:id/video/:cid` | `video/webm` up to 1 GB; `config.saveVideo` true | `{ok}` |
| GET `/api/reactions` | | `{reactions, problems}` |
| GET, PUT, DELETE `/api/reactions/:date` | PUT: reaction document | document; DELETE `{ok}` |
| GET, PUT, DELETE `/api/health` | PUT `{health, begun}` | `{health}` (merged by day); DELETE `{ok}` |
| GET `/api/export` | `?format=json` (`&series=1`) or `?format=csv&table=metrics\|scores\|exercises\|reactions\|health`; `&from&to` | attachment; JSON is `{schema, exportedAt, app, sessions, reactions, config, book, health}` (no video files) |
| POST `/api/wipe` | `{confirm:'모두 삭제'}` (records, video, the book and its files, health, and every config key not in `deviceSettings`) or `{confirm:'영상 삭제'}` | `{ok}` |
| POST `/api/open-data-dir` | | `{ok}`; 501 outside the Mac app |
| POST `/api/open` | `{url}`: https, on a listed host, a known video site or the page of an own movement (`server/links.mjs`) | `{ok}`; 501 outside the Mac app |
| GET `/api/events` | | NDJSON stream, below |

Status codes worth handling: 409 `no_session`, 410 `deleted` (deleted meanwhile; do not retry), 403 `video_off`.

### Phone (absent with `--no-phone`)

| Method and path | Input | Answer |
| --- | --- | --- |
| GET `/api/phone` | | info: `{state:'off'\|'waiting'\|'connected', device:{id,name,since}, known:[{id,name,lastSeen}], mode, url, expiresAt, addresses, error}` |
| POST `/api/phone/on`, `/api/phone/off` | | info |
| POST `/api/phone/forget` | `{deviceId?}` (else the connected one) | info |
| POST `/api/phone/cmd` | `{type}` in `mode, record, sensor, zero, show, beep, bye, ack` plus its fields | `{ok}`; 409 `not_connected` |

Inside the server, `link.on({pairing})` opens the link: with `pairing` (the default, and what `/api/phone/on` does) there is a code in `url`; with `{pairing:false}` there is none and only known phones get in. `server/services.mjs` calls it that way at start when a phone is known. The development server has a stand-in that stays `off`.

Fields of the commands: `mode {mode}`; `record {on, captureId, view, fps}`; `sensor {on, captureId, kind, placement}`; `beep {n}`; `ack {id, ok, reason:'busy'\|'idle'}`; `show {title, big, text, move}`, the words of the current screen and the exercise id of its figure (strings, cut to 200 characters on the phone; a `show` without them clears it). The phone sends buttons as `remote {action:'next'\|'pause'\|'redo'\|'skip'\|'stop'\|'pain', value, id}`; `stop` and `pain` carry an `id` and are answered with `ack`.

### The phone's notebook

`server/phone/sync.mjs` and `phone/notebook.mjs`, over the `ctl` channel. `hello` carries `page` (the phone page's version, 2 when missing).

| Message | From | Fields |
| --- | --- | --- |
| `want` | phone | `{have, at}`: the id of the news it has, and when it was last told how things stand (null: never) |
| `home` | Mac | `{addrs}`: the Mac's present addresses |
| `news` | Mac | `{id, part, of, data}`: gzip and base64 of `{v:1, today, from, nick, book, visits, auto, can, length}` in parts of 7000 characters |
| `fresh` | Mac | `{id}`: what the phone has is still so |
| `do` | phone | `{id, at, acts}`: up to 100 changes to the book, and when they were made |
| `visit` | phone | `{id, visit}`: a visit done on the phone, checked by `checkPhoneVisit` in `shared/summary.mjs` |
| `did` | Mac | `{id, ok, left, gone}`: the phone stops sending it. `left`: how many of the changes stay as they are on the Mac; `gone`: it was deleted there. `ok:false` for a visit: the phone keeps it and offers it again the next time the two meet |
| `clear` | Mac | `{at}`: everything up to then was deleted on the Mac. Also sent to a phone that was away at that time |

`from`: 100 days ago; `book` and `visits` begin there, and `learned` of a movement is left out of `book`. `visits`: `{id, date, kind, startedAt, endedAt, plan?, summary:{ended?, exercises:[{exerciseId, name?, durationMs, stopped?}]}}`. `auto`: today and two more days, `{date, level, items:[{id, sets}]}` (`level` tells a lighter day or a day of rest, never why; `ask` while `askFirst` in `shared/plan.mjs` still waits for an answer). `can`: the ids of the movements the app may choose from; `length`: the minutes the person set; both for a phone that is away longer than `auto` reaches. No measurements, pain or answers. A visit from the phone is `{id, date, startedAt, endedAt, tz, plan:{key, routine, of}|null, before, after, ended, moves:[{id, name?, side, ms, sets, reps, stopped, reason, pain}]}` and is saved as a session of kind `free` with `app.on:'phone'`. It never replaces a session that was recorded on the Mac.

Changes from the phone are taken one by one. One stays out when the same thing was changed later on the Mac or on another phone, was deleted there, or makes no sense any more (`outdated` in `server/store.mjs`). For that `book.json` also holds `changedAt`: `{id or day: [time, phone id or '']}`, the newest 1000; no answer of the server carries it.

### Models and talk

| Method and path | Input | Answer |
| --- | --- | --- |
| GET `/api/models` | | `{hardware:{chip, memoryGB, freeDiskGB, arch, gpuCores}, recommended, active, packs:[{id, bytes, fits, why, state:'none'\|'downloading'\|'paused'\|'ready'\|'error', done, perSec, pace, reason:null\|'hotspot'\|'offline', error}]}` |
| GET `/api/models/manifest` | | the manifest |
| POST `/api/models/active` | `{pack: id\|null}` | info |
| POST `/api/models/:id/install` | nothing, or `{pace?:'gentle'\|'fast', allowMetered?}` | info |
| POST `/api/models/:id/pause`, `.../remove` | | info |
| POST `/api/talk/ask` | `{question, about:{page, move?, result?}, history:[{q,a}], lang}` | NDJSON: `{text}` pieces, then `{done:true, guarded, command?, show, from:'app'\|'model'}` |
| POST `/api/talk/explain` | `{result: sessionId, lang}` | same; 404 for an unknown record |
| POST `/api/talk/warm` | | talk info; starts the active model |

The server reads the records itself (`server/talk/facts.mjs`); the page sends no facts. `lang` is `'ko'` or `'en'`. `history` counts the last three. `show` holds up to a few of `{kind:'move', id}`, `{kind:'metric', id, value?}`, `{kind:'page', id, session?}` and `{kind:'change', key:'care'\|'gear'\|'length'\|'level'\|'measure', value}` (`+id` adds, `-id` takes away); the page writes a change only when its button is pressed. `command:'stop'` marks an answer to words about danger or pain. The screens call `ask`, `explain` and `warm`.

## Events

`/api/events` sends one JSON object a line, each with `ch`. On connect: a snapshot of every channel, then live lines. At most eight viewers; a slow one is dropped.

| `ch` | Content |
| --- | --- |
| `beat` | `{now}` every 10 s |
| `phone` | `{type:'link', ...info}`, or a message of the connected phone (`hello, mode, sync, state, pose, noperson, orient, acc, remote`) |
| `models` | the answer of `GET /api/models` |
| `talk` | `{state:'off'\|'starting'\|'ready', pack, progress, error}` |
| `book` | `{rev}` after every change; `{visit: id}` when a visit from the phone arrived |

In the Mac app, `window.shell` (`app/preload.cjs`) offers:

| Call | Result |
| --- | --- |
| `platform`, `version` | strings |
| `keepAwake(on)` | whether the display is now held awake |
| `cameraStatus()` | macOS camera access, or `'unknown'` elsewhere |
| `askCamera()` | whether access was given |
| `openPrivacySettings('camera'\|'localNetwork')` | whether it opened |
| `checkForUpdate()` | asks GitHub now: `{version: newer version or null, failed}` |
| `updateState()` | `{version}` from the last check, after the check at start has ended |
| `openLicences()` | opens the folder of licence texts; whether it did |
| `setLang('ko'\|'en')` | sets the language of the menus and dialogs |
| `saveCard(bytes)` | asks where to keep the PNG of a card and writes it; `false` when the person gave up |
| `shareCard(bytes)` | opens the share menu with the PNG of a card; only on macOS |
| `player(on)` | lets YouTube's player reach the internet, or shuts it again |
| `onCovered(fn)` | calls `fn(true\|false)` when the window is hidden, minimised, or the Mac is locked or asleep, and when it is back |

## Config keys

`config.json` holds what differs from the defaults; the server's only own default is `saveVideo: false`.

| Key | Values (default) |
| --- | --- |
| `welcomed`, `lang`, `look` | boolean; `'ko'\|'en'\|null`; `'light'\|'dark'\|null` |
| `length`, `measure`, `level` | 10, 15, 20, 30 (20); `glance\|short\|daily` (glance); 1 or 2 (1), an older 3 is read as 2 |
| `levelAsked` | date the level was last chosen or asked about. After six easy visits since then, 오늘 offers the next one (`readyFor` in `shared/plan.mjs`) |
| `care`, `gear`, `exercisesOff`, `goals` | id lists; gear (chair, towel, cushion); goals: up to 5 texts |
| `adviceKept` | `{exerciseId: date}`: the question whether to take a movement out, answered with no; written by 오늘, holds until the movement is done again |
| `safety` | `{at, flags:['numb','chest','injury','pregnant'], asked}`. `asked`: `true`, or `'same'` for numbness or chest trouble that has been there for years. With a flag and `asked: false`, 오늘 and a visit first ask whether a doctor was asked (`askFirst` in `shared/plan.mjs`); the movements can be looked at |
| `heightCm` | cm (175 where a value is needed) |
| `nick` | up to 20 characters, empty at first: a greeting on 오늘 and on the phone |
| `youtube` | `true` once the person allowed YouTube's player; `false` or missing: asked before the next video |
| `body` | `{shoulderCm, trunkCm}` measured |
| `larger` | boolean (false): 내 몸 and the result show a lean three times its size |
| `places`, `place`, `gonePlaces` | `[{id, name}]` (empty); the chosen id or `''`; `{id: name}` of deleted places, so that old records keep a name. Version 2 wrote strings: read through `shared/places.mjs`, where such a string is its own id |
| `frameRef`, `setupDone` | `{placeId or '': {x, foot, size, at, camera}}`; date |
| `cameraId`, `secondCameraId`, `secondView` | device ids; `right\|left\|back` (right) |
| `model`, `average` | `full\|lite` (full); look twice and average (true) |
| `sensitivity`, `speakShare`, `stopRule`, `firstSide` | `{exerciseId: factor}` (1); 1, 0.5, 0 (1); `repeat\|first\|off` (repeat); `R\|L` (R) |
| `muted`, `speak`, `voice`, `volume` | sound. `voice` names a voice of the computer; without it the app's own recordings (`web/voice`) are used |
| `saveVideo`, `saveLandmarks` | (false); (true) |
| `stepsOff`, `showVideo`, `usePhoneSensor` | measuring steps left out (none); the camera picture behind the figure while exercising (false); use a phone in sensor mode (true) |
| `usualPlaces` | body places picked at the last visit |
| `bookTold` | the `damagedBook` the person has been told of |
| `checkUpdates` | boolean (false): ask for a new version at start, at most once a day |

`deviceSettings` in `server/config.mjs` lists the keys about the computer (`lang`, `look`, sound, cameras, `model`, `average`, `checkUpdates`, video and landmark saving, camera picture, phone sensor). Every other key is an answer about the person and is removed by "delete all".

## Data folder

```
config.json            settings
book.json              own movements, routines and days (book.json.damaged-<date and time>: one that could not be read)
moves/<my_ id>.video, .jpg   the video of an own movement and one still of it
sessions/<date>/<id>.json
series/<id>/<captureId or exercise id>.json.gz
video/<id>/<captureId>.webm
reactions/<date>.json
health.json
deleted.json           {wipedAt, healthAt?, ids:[up to 1000]}
phone/                 phone-identity.json (certificate and key), phone-devices.json ({id, name, lastSeen, hash}), phone-removed.json ({id, hash} of the last 32 that were taken off)
models/                state.json ({active, going, attempted, verified}), one folder per pack and runtime, runner.pid.json
window.json            {width, height}
update.json            {at, latest}: the last check for a new version
Shell/                 the Electron browser's own files
.writer.lock           one writer at a time
.metadata_never_index  keeps Spotlight out
```

The store writes each document to a temporary file and renames it.

A folder `Juchu` (version 2) is renamed to `Correchu` at the first start, with a link left under the old name (`server/adopt.mjs`).

### Book

`shared/book.mjs` checks it and applies the changes; the Mac and the phone use the same function.

```js
{ "schema": 1, "rev": 0,
  "moves": [{ "id": "my_…", "name": "…", "source": null, "does": "time", "sec": 30, "reps": 10, "repSec": 4, "sets": 1, "restSec": 20, "sides": "none", "place": "stand", "areas": [], "gear": [], "note": "", "learned": null }],
  "routines": [{ "id": "r_…", "name": "…", "color": 0, "items": [{ "id": "tall_stand", "sets": 2 }] }],
  "rules": [{ "id": "p_…", "routine": "auto", "start": "2030-01-31", "until": null, "days": [1, 3, 5], "time": null, "cue": "" }],
  "once": [{ "id": "o_…", "routine": "r_…", "date": "2030-02-01", "time": "07:30" }],
  "days": { "p_…|2030-02-02": { "skip": true } },
  "marks": { "p_…|2030-02-04": 0 } }
```

- A routine that was deleted stays as `{id, name, color, items:[], gone:true}`, so that the days on which it was done keep their name; `routinesOf` gives the others.
- A rule has `days` (1 Monday to 7 Sunday) or `every` (every n days). `until`: its last day; a repeat that is changed ends, and a new rule goes on (`shared/repeat.mjs`). `days[key]` changes one day: `skip`, `to`, `time`. `marks[key]` is when it was ticked off.
- `source` is `null`, `{kind:'youtube', ref, start?, end?, rate?, tall?}`, `{kind:'link', url, site, …}` or `{kind:'file', type, bytes, …}` (`shared/source.mjs`). `rate`: 0.5, 0.75, 1, 1.25.
- `does`: `time` (`sec`) or `count` (`reps`, about `repSec` each). `sides`: `none|each`. `place`: `stand|sit|mat`. `learned`: null or what counting found, `{v:1, …}` under 4000 characters (`shared/count.mjs`).
- Changes: `move, move-out, routine, routine-out, rule, rule-out, rule-from, day, once, once-out, mark`. `routine-out` and `rule-from` carry the `date` from which on they count. Limits: `MOST` in the file.

### Session

```js
{ "schema": 1, "id": "…", "kind": "daily", "protocol": "glance", "date": "2030-01-31", "startedAt": 0, "endedAt": 0, "tz": "…",
  "app": { "version": "3.1.0", "model": "pose_full", "delegate": "GPU" },
  "env": { "place": "", "cameraLabel": "", "secondCamera": "", "light": null, "frame": {"w": 1920, "h": 1080}, "setupCheck": {} },
  "plan": { "key": "p_…|2030-01-31", "routine": "r_…", "of": 4 },
  "scores": { "pre": { "pain": 0, "places": [], "goals": [{ "text": "…", "v": 5 }] }, "post": { "pain": 0, "places": [] } },
  "captures": [], "exercises": [], "events": [{ "t": 0, "type": "redflag", "detail": "dizzy" }], "notes": "",
  "summary": {} }
```

- `kind`: `daily`, `free`, `rest`, `look` (지금 재기), or what a measure-only visit asked for (`glance`, `short`, `weekly`, `baseline`, `strength`). Protocol ids: SPEC section 5.
- `app.version`: the page leaves it out and the server writes its own when the document is saved.
- Capture: `{id, stepId, phase:'pre'|'post'|'single', repeat, view, source, startedAt, durationMs, quality:{level, reasons, validRatio, n, lost}, metrics:{key:{v, sd, n, q}}, detail?, series}`. Metric keys: `shared/metric-defs.mjs`.
- `plan` is there when the visit was started from the calendar. An own movement's exercise entry also carries `name`, so the record can be read when the movement is gone.
- Exercise: `{id, exerciseId, side, startedAt, durationMs, sets, reps, tracked, inBandPct, cues:[{tRel, rule, dir:'right'|'left', value, spoken}], holds:[{tRel, rule, dir, value, why, end}], cut, rules:[{id, side?, cues, band, usual, inBandPct}], sensitivity, pain, stopped, reason, series}`.
- `summary` (written by `web/js/session.js`): `{metrics:{pre, post, single: {key:{v,q}}}, repeats, scores, exercises:[{exerciseId, name?, side, durationMs, cues, holds, cut, inBandPct, pain, stopped, reason, tracked, usual}], flags:['redflag:<id>'], durationMin, protocol?, pain?, skipped?, ended?}`. `pain` is the strongest answer to "it hurts" during the visit, `skipped` the number of movements that were left out, `ended` is true when the visit was stopped before its movements were over. Lists, plans and trends read only this.

### Series

`{schema:1, sessionId, captureId, t0, fps, columns, rows}`. Body frames add `looks` (2 when mirrored pictures were averaged) and, if `saveLandmarks`, `landmarks:{names:'mp33', scale:10000, frames}` (x, y, z, visibility). Face: `names:'face29'` with `index`, and an averaged `mesh` (`face478`). Phone sensor: columns `tRel, qw, qx, qy, qz`.

### Reaction

`{schema:1, date, forSession, at, worse:'better'|'same'|'worse', numb, weak}`. The ledger also reads `pain, neck, stiff, breath` where present.

### Health

`{schema:1, exportedAt, from, to, records, skipped, days:[{date, …}]}`, day fields as in `HEALTH` in `shared/health-trend.mjs`. No other keys are accepted.

## Phone link

The code shown is `BRAND.phoneUrl#v1~ufrag~pwd~fingerprint~port~secret~addresses`. After pairing the phone keeps `t.<deviceId>.<token>` in place of the secret. UDP port 47820; ICE-lite, DTLS, SCTP with two data channels: `ctl` (ordered, reliable) and `flow` (unordered, no retransmits, for `pose, noperson, orient, acc`). The first message is `hello` with the secret or the token; the answer is `{ok, deviceId, token?, computer}`. `{type:'sync', t0}` is answered with `t1, t2` for the clock offset. Messages are at most 8 KB and are filtered field by field in `server/phone/link.mjs`. `pose` carries 33 landmarks (`lm`, 132 numbers) and world points (`wl`, 99).
