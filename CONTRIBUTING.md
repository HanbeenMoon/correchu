# Contributing · 기여하기

한국어나 영어 모두 좋아요. 이 문서는 영어로 적었고, 요점은 세 가지예요. 커밋에 `Signed-off-by`를 넣고, 아래 낱말 규칙을 지키고, 사진·영상·건강 정보는 올리지 마세요.

Issues and pull requests are welcome in Korean or English. By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md). Report security problems [privately](SECURITY.md).

Never put photos, video, pose logs, health details of a real person, names of real people, places, paths that contain a user name, or keys into the repository or an issue.

## Sign your commits (DCO)

We use the [Developer Certificate of Origin 1.1](https://developercertificate.org/) instead of a contributor agreement. By signing off you state that you have the right to submit the work under this project's licence, AGPL-3.0-or-later.

```sh
git commit -s -m "..."
```

This adds `Signed-off-by: Your Name <you@example.com>`. A GitHub no-reply address is fine.

## Words

Correchu is a home exercise and posture-habit companion, not a medical device. What a product says it is for decides how the law treats it, and every screen, README line and code comment counts. So never write, as something the app does or is for:

- Korean: 교정, 치료, 재활, 진단, 검진, 측만, 통증 완화, 처방, 환자, 정상, 비정상, 척추 각도, 질환 예방
- English: correct or treat (the body), therapy, rehab, diagnose, scoliosis, patient, pain relief, normal, and also screen (as in health screening), spinal angle, Cobb, injury prevention, prescribe, medical grade, clinically validated

The only exceptions are sentences that say what the app does **not** do, or when to see a doctor, and names of studies and videos. `tests/words.test.mjs` checks this; an exception is listed with its reason in `tests/words-allow.json`. Do not promise an effect, and do not invent numbers, users or quotes.

The intended use, word for word:

> 카메라로 내 움직임을 보며 운동을 따라 하고, 전후 모습을 스스로 비교해 보는 생활 운동·자세 습관 도우미입니다.
>
> A home exercise and posture-habit companion: it shows each move, talks you through it, and lets you compare your own before and after.

Korean text is short and polite (해요체). English is plain and friendly. No emoji.

## Adding a movement

1. The exercise itself (name, how, why, safety) lives in `shared/exercises.mjs`, with its English in `shared/en/exercises.mjs`. Studies go in `shared/evidence.mjs`.
2. The 3D pose data lives in `web/figure/moves/` (`stand.mjs`, `seated.mjs`, `floor.mjs`), under the same id: the view, the body parts in focus, named `poses`, the timed `steps`, and an example of the common mistake in `wrong`.
3. Check that the movement is physically possible (feet do not slide, nothing sinks into the floor, joints stay in range, the body does not fall over):
   ```sh
   node tools/figure/checks.mjs <id>
   ```
4. Look at it:
   ```sh
   node tools/figure/sheet.mjs sheet.png <id> <id>:wrong
   ```
   This needs Chrome. See the first lines of the file for the options. Do not commit the picture.

## Translating

Screen text is written in Korean in the code, inside `` t`…` `` from `shared/i18n.mjs`; the Korean sentence is the key. Put the English for it in the file of its part under `shared/en/`: `app`, `measure`, `count`, `own`, `plan`, `phone`, `setup`, `server` or `exercises` (`shared/en.mjs` only joins them). Values appear in the key as `{0}`, `{1}`. Do not build sentences from fragments. Remove the English of a sentence you remove. For another language, open an issue first.

```sh
node --test tests/i18n.test.mjs tests/words.test.mjs
```

## Code and tests

Plain ES modules; no framework, bundler or TypeScript. Comments in English that say why. Please ask in an issue before adding a dependency. A dependency or bundled file must be listed in [THIRD_PARTY.md](THIRD_PARTY.md). How the parts fit together: [SPEC.md](SPEC.md) and [docs/CONTRACTS.md](docs/CONTRACTS.md).

```sh
npm ci
npm start               # the Electron app
npm run dev             # local server for a browser (no phone link); -- --sample en: with an invented person
npm test                # unit tests
npm run test:browser    # screen tests (needs Chrome)
npm run test:phone      # the phone page and its link, in Chrome
npm run test:webkit     # the published pages in WebKit, as on an iPhone (needs Playwright, see its first lines)
npm run test:film       # the recorder of the films in site/press (needs Chrome and ffmpeg)
npm run test:pose       # the real pose model watches the 3D figure exercise (needs a graphics card)
npm run test:electron   # app tests
npm run build:mac       # zip and dmg, on a Mac
```

```
app/        Electron: window, permissions, menu, update check
server/     request handler, record store, phone link, model downloads and answers
shared/     measuring and coaching engine, the plan, words
web/        the Mac app's screens; web/figure is the 3D figure, web/voice the recorded cues
phone/      the phone web app
demo/       the phone app on samples, which plays by itself
site/       the web page about the app
models/     model pack list (URLs and SHA-256)
vendor/     third-party files we ship
tools/      making the 3D body, the voice and other shipped files, checking movements
scripts/    build and release
tests/      tests
docs/       contracts, threat model, installing, releasing
```
