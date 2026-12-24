# Contracts

Names, shapes and ownership between the parts of the app, as the code is. If code and this file disagree, fix one of them in the same change. What the app does and why: [SPEC.md](../SPEC.md).

## Parts

| Folder | Owns |
| --- | --- |
| [`shared/`](../shared) | Measuring, coaching, planning, words. No DOM, no Node APIs |
| [`server/`](../server) | Request handler, record store, export, phone link, model downloads and runner |
| [`app/`](../app) | Electron: window, `app://` protocol, permissions, menu, update check |
| [`web/`](../web) | Screens (`js/views/*` export `mount(root, ctx)` and return a clean-up), [`figure/`](../web/figure) |
| [`phone/`](../phone) | Static phone page; its file list is [`phone/files.mjs`](../phone/files.mjs) |
| [`models/manifest.json`](../models/manifest.json) | Model packs |

## Conventions

- Plus is the person's own right (SPEC section 5). Degrees, cm, mm, ms.
- Times are ms since the epoch on the server's clock (`now()` in `server/config.mjs`), except `at` in a reaction, an ISO string. Dates are local `YYYY-MM-DD`.
- Record ids match `^[A-Za-z0-9_-]{1,64}$`. Documents carry `schema: 1`.

## Requests

The Mac app serves `app://local` through the same handler as the development server, `npm run dev` (`http://127.0.0.1:8420`, up to ten ports higher if taken; `--port`, `--data`, `--no-phone`). The development server listens on 127.0.0.1 only and checks the `Host` header.

- A request with a foreign `Origin` or `Sec-Fetch-Site: cross-site` is refused. Every method other than GET and HEAD needs `X-App: 1`.
- JSON bodies up to 8 MB. Errors: `{ "error": { "code", "message" } }` with a 4xx or 5xx status.
- Response headers (CSP with `connect-src 'self'`, COOP, COEP, no-store) are in `server/static.mjs`.
- Static: `/` and `/web/*` (also `/js`, `/css`, `/figure`, `/assets`), `/shared/*`, `/vendor/*`, `/phone/*`, `/models/manifest.json`.

## Routes

| Method and path | Input | Answer |
| --- | --- | --- |
| GET `/api/state` | | `{app:'correchu', version, icon, now, dataDir, node, bytes, videoBytes, phone, config, counts:{sessions, reactions}}` |
| GET `/api/time` | | `{now}` |
| GET, PUT `/api/config` | PUT: keys to merge | the whole config |
| GET `/api/sessions` | `?from&to` | `{sessions:[{id, date, kind, startedAt, endedAt, env:{place}, summary}], problems:[{file, error}]}` |
| GET, PUT, DELETE `/api/sessions/:id` | PUT: session document | document; DELETE `{ok}` (with series and video) |
| GET, PUT `/api/sessions/:id/series/:cid` | PUT: series document, up to 64 MB; the session must exist | document |
| GET, HEAD `/api/sessions/:id/video/:cid` | `Range` | WebM |
| PUT `/api/sessions/:id/video/:cid` | `video/webm` up to 1 GB; `config.saveVideo` true | `{ok}` |
| GET `/api/reactions` | | `{reactions, problems}` |
| GET, PUT, DELETE `/api/reactions/:date` | PUT: reaction document | document; DELETE `{ok}` |
| GET, PUT, DELETE `/api/health` | PUT `{health, begun}` | `{health}` (merged by day); DELETE `{ok}` |
| GET `/api/export` | `?format=json` (`&series=1`) or `?format=csv&table=metrics\|scores\|exercises\|reactions\|health`; `&from&to` | attachment; JSON is `{schema, exportedAt, app, sessions, reactions, config, health}` |
| POST `/api/wipe` | `{confirm:'모두 삭제'}` (records, video, health, and every config key not in `deviceSettings`) or `{confirm:'영상 삭제'}` | `{ok}` |
| POST `/api/open-data-dir` | | `{ok}`; 501 outside the Mac app |
| POST `/api/open` | `{url}`: https, on a listed host (`server/links.mjs`) | `{ok}`; 501 outside the Mac app |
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
| `heightCm`, `goalWeight` | cm (175 where a value is needed); kg, read only |
| `body` | `{shoulderCm, trunkCm}` measured |
| `larger` | boolean (false): 내 몸 and the result show a lean three times its size |
| `place`, `places`, `frameRef`, `setupDone` | room name; room list (no screen sets it); `{place: {x, foot, size, at, camera}}`; date |
| `cameraId`, `secondCameraId`, `secondView` | device ids; `right\|left\|back` (right) |
| `model`, `average` | `full\|lite` (full); look twice and average (true) |
| `sensitivity`, `speakShare`, `stopRule`, `firstSide` | `{exerciseId: factor}` (1); 1, 0.5, 0 (1); `repeat\|first\|off` (repeat); `R\|L` (R) |
| `muted`, `speak`, `voice`, `volume`, `rate` | sound. `voice` names a voice of the computer; without it the app's own recordings (`web/voice`) are used. `rate` applies to the computer's voice |
| `saveVideo`, `saveLandmarks` | (false); (true) |
| `stepsOff`, `showVideo`, `hideVideo`, `usePhoneSensor` | read only; no screen sets them |
| `usualPlaces` | body places picked at the last visit |
| `checkUpdates` | boolean (false): ask for a new version at start, at most once a day |

`deviceSettings` in `server/config.mjs` lists the keys about the computer (`lang`, `look`, sound, cameras, `model`, `average`, `checkUpdates`, video and landmark saving, phone sensor). Every other key is an answer about the person and is removed by "delete all".

## Data folder

```
config.json            settings
sessions/<date>/<id>.json
series/<id>/<captureId or exercise id>.json.gz
video/<id>/<captureId>.webm
reactions/<date>.json
health.json
deleted.json           {wipedAt, healthAt?, ids:[up to 1000]}
phone/                 phone-identity.json (certificate and key), phone-devices.json ({id, name, lastSeen, hash})
models/                state.json ({active, going, attempted, verified}), one folder per pack and runtime, runner.pid.json
window.json            {width, height}
update.json            {at, latest}: the last check for a new version
Shell/                 the Electron browser's own files
.writer.lock           one writer at a time
.metadata_never_index  keeps Spotlight out
```

The store writes each document to a temporary file and renames it.

### Session

```js
{ "schema": 1, "id": "…", "kind": "daily", "protocol": "glance", "date": "2030-01-31", "startedAt": 0, "endedAt": 0, "tz": "…",
  "app": { "version": "2.1.0", "model": "pose_full", "delegate": "GPU" },
  "env": { "place": "", "cameraLabel": "", "secondCamera": "", "light": null, "frame": {"w": 1920, "h": 1080}, "setupCheck": {} },
  "scores": { "pre": { "pain": 0, "places": [], "goals": [{ "text": "…", "v": 5 }] }, "post": { "pain": 0, "places": [] } },
  "captures": [], "exercises": [], "events": [{ "t": 0, "type": "redflag", "detail": "dizzy" }], "notes": "",
  "summary": {} }
```

- `kind`: `daily`, `free`, `rest`, `look` (지금 재기), or what a measure-only visit asked for (`glance`, `short`, `weekly`, `baseline`, `strength`). Protocol ids: SPEC section 5.
- `app.version`: the page leaves it out and the server writes its own when the document is saved.
- Capture: `{id, stepId, phase:'pre'|'post'|'single', repeat, view, source, startedAt, durationMs, quality:{level, reasons, validRatio, n, lost}, metrics:{key:{v, sd, n, q}}, detail?, series}`. Metric keys: `shared/metric-defs.mjs`.
- Exercise: `{id, exerciseId, side, startedAt, durationMs, sets, reps, tracked, inBandPct, cues:[{tRel, rule, dir:'right'|'left', value, spoken}], holds:[{tRel, rule, dir, value, why, end}], cut, rules:[{id, side?, cues, band, usual, inBandPct}], sensitivity, pain, stopped, reason, series}`.
- `summary` (written by `web/js/session.js`): `{metrics:{pre, post, single: {key:{v,q}}}, repeats, scores, exercises:[{exerciseId, side, durationMs, cues, holds, cut, inBandPct, pain, stopped, reason, tracked, usual}], flags:['redflag:<id>'], durationMin, protocol?, pain?, skipped?, ended?}`. `pain` is the strongest answer to "it hurts" during the visit, `skipped` the number of movements that were left out, `ended` is true when the visit was stopped before its movements were over. Lists, plans and trends read only this.

### Series

`{schema:1, sessionId, captureId, t0, fps, columns, rows}`. Body frames add `looks` (2 when mirrored pictures were averaged) and, if `saveLandmarks`, `landmarks:{names:'mp33', scale:10000, frames}` (x, y, z, visibility). Face: `names:'face29'` with `index`, and an averaged `mesh` (`face478`). Phone sensor: columns `tRel, qw, qx, qy, qz`.

### Reaction

`{schema:1, date, forSession, at, worse:'better'|'same'|'worse', numb, weak}`. The ledger also reads `pain, neck, stiff, breath` where present.

### Health

`{schema:1, exportedAt, from, to, records, skipped, days:[{date, …}]}`, day fields as in `HEALTH` in `shared/health-trend.mjs`. No other keys are accepted.

## Phone link

The code shown is `BRAND.phoneUrl#v1~ufrag~pwd~fingerprint~port~secret~addresses`. After pairing the phone keeps `t.<deviceId>.<token>` in place of the secret. UDP port 47820; ICE-lite, DTLS, SCTP with two data channels: `ctl` (ordered, reliable) and `flow` (unordered, no retransmits, for `pose, noperson, orient, acc`). The first message is `hello` with the secret or the token; the answer is `{ok, deviceId, token?, computer}`. `{type:'sync', t0}` is answered with `t1, t2` for the clock offset. Messages are at most 8 KB and are filtered field by field in `server/phone/link.mjs`. `pose` carries 33 landmarks (`lm`, 132 numbers) and world points (`wl`, 99).
