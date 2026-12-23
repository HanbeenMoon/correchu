# Evidence

What the design rests on, and how far to trust it. This is not advice about anybody's body.

## How strong this is

**Weak to moderate. Nothing here is strong.** Most exercise studies come from supervised programmes with people who had a complaint; none tested this app, or anybody practising alone with a camera. So the app promises no effect. Measurement studies are small and mostly in good conditions.

Grades: **moderate** = one randomised trial or several reliability studies; **weak** = no control group or very few people; **indirect** = other people or another task than ours; **tested here** = run with this code or a render of it. Numbers come from the linked paper or its abstract.

## Exercise

The studies shown in the app are in [`shared/evidence.mjs`](shared/evidence.mjs).

| Study | Who | Found | Grade |
| --- | --- | --- | --- |
| [2014](https://pubmed.ncbi.nlm.nih.gov/24100287/) | pooled randomised trials, people who exercise | strength and balance training went with fewer sports injuries; stretching made no difference | moderate, indirect |
| [2015](https://pubmed.ncbi.nlm.nih.gov/25629215/) | pooled trials, adults with neck pain | neck and shoulder strengthening may help pain and movement; certainty limited | weak, indirect |
| [2021](https://pubmed.ncbi.nlm.nih.gov/34580864/) | pooled trials, adults with long-lasting back pain | exercise went with less pain than none; little difference in function | moderate, indirect |
| [2019](https://pubmed.ncbi.nlm.nih.gov/31584855/) | 19 studies, 356 people | the push-up with an extra push works the muscle that holds the shoulder blade | weak, indirect |
| [2021](https://pubmed.ncbi.nlm.nih.gov/34090549/) | 23 healthy men | one stretch of the front of the hip slightly changed standing pelvic tilt right afterwards | weak, indirect |
| [2018](https://pubmed.ncbi.nlm.nih.gov/30486819/), [2018](https://pubmed.ncbi.nlm.nih.gov/30107937/) | people with neck pain or a forward head | practice improved head and neck posture, with less pain in the second | weak, indirect |
| [2025](https://pubmed.ncbi.nlm.nih.gov/41007191/) | pooled trials, neck pain or forward head | adding breathing practice moved the head position; little difference in pain; very low certainty | weak, indirect |
| [2023](https://pubmed.ncbi.nlm.nih.gov/38101929/) | guideline, long-lasting jaw pain | supervised jaw exercise recommended; unsupervised was not looked at | indirect |

One-sided work: starting with the weaker leg helped young football players even out strength more than starting with the stronger one ([2021](https://pubmed.ncbi.nlm.nih.gov/34444018/), 45 boys; weak, indirect). The app lets the person pick the first side and gives both the same amount.

## What the camera can see

| Study | Found | What the app does |
| --- | --- | --- |
| [Ferraris 2026](https://pubmed.ncbi.nlm.nih.gov/41755089/), MediaPipe against a depth camera, 2.5 m | light and full models agreed; the heaviest distorted the skeleton | full model by default, light as a choice |
| [Roggio 2024](https://pubmed.ncbi.nlm.nih.gov/38733035/), 200 healthy adults | agreement 0.67–0.95 one week apart (90 retested) | standing values can track change, not single readings |
| [Yue 2026](https://pubmed.ncbi.nlm.nih.gov/42976294/), one camera, knee angle | without quality filtering squat agreement was 0.43 | every recording is quality-checked |
| [Asaeda 2024](https://pubmed.ncbi.nlm.nih.gov/39281584/), [Janisch 2026](https://pubmed.ncbi.nlm.nih.gov/42115871/), knee from the front | absolute angle not valid, change from the start is; single readings off by about 8° | knee values are relative to the start |
| [Rode 2025](https://pubmed.ncbi.nlm.nih.gov/41193590/), 11 one-camera models | joint position error 72–122 mm in the picture, 146–249 mm with depth | depth-based values are direction only |
| [Chen 2026](https://pubmed.ncbi.nlm.nih.gov/43029572/), [Gong 2026](https://pubmed.ncbi.nlm.nih.gov/43092819/) | rotation is off by degrees even with several cameras; rarely validated from 2D | camera rotation is never judged |
| [Zhao 2026](https://pubmed.ncbi.nlm.nih.gov/42516995/), [Samani 2026](https://pubmed.ncbi.nlm.nih.gov/42178584/) | two-camera results depend strongly on the angle between them | the second camera is a separate view from the side or behind, never merged into 3D |
| [Pavlikov 2026](https://pubmed.ncbi.nlm.nih.gov/42655364/), in a browser, 18 people acting | in-picture angle error 2.2°; trunk and head lean found best | they are among the live cues |
| [OpenCap 2023](https://pubmed.ncbi.nlm.nih.gov/37856442/) | estimates joint forces, but sends video to a server | not used: video stays on the device |

### Tested here

- **Sensitivity** (2026-12-23; rendered bodies with known changes, camera 2.5 m, frontal, good light, four bodies): the full model with two passes and mirror averaging saw 0.73 of a real shoulder tilt (noise 0.28° a photo, level-body bias −0.5 to 0.1°), the heavy model 0.82. Pelvis and trunk sideways shift came out near their true size (0.96–1.12), noise 0.2 cm. A larger network alone did not help. Real clothes, light and bodies were not tested. Show tilt change coarsely.
- **Mirror averaging:** on four freely licensed photos, one pass differed from the two-view average by 1.4° (shoulder line), 0.9° (hip line) and about 10° (depth-estimated rotation).
- **Camera roll** reads as body tilt; averaging front and back views cancels it.
- **Heel raises:** on two published patient-facing videos ([study](https://doi.org/10.3389/fpain.2021.739051)) the counter matched all three raises a foot, also sped up 2.4 times. Sets to exhaustion by real people were not tested.
- **MediaPipe version:** pinned to 0.10.35. In a test on 2026-12-23, 1.5.0 tried to send usage metrics to `odml.pa.googleapis.com` and 0.10.35 made no outside request ([Google's notice](https://developers.google.com/edge/mediapipe/solutions/privacy)). The server's `connect-src 'self'` stays either way.
- **Model cards:** one person, within 4 m, head visible; depth is not a real distance; the face model is for augmented reality and fails past 80° of turn. Not for life-critical decisions.

## Back slope and back photos

| Study | Found | Grade |
| --- | --- | --- |
| [Balg 2014](https://pubmed.ncbi.nlm.nih.gov/24787301/) | a phone and a clinical inclinometer differed by 0.4° on average, 95% within ±3.1° | moderate, indirect |
| [Navarro 2026](https://pubmed.ncbi.nlm.nih.gov/41977884/) | app in a holder: smallest real change on retest 3.0° to 7.3° | moderate, indirect |
| [Baetsen 2026](https://pubmed.ncbi.nlm.nih.gov/42680984/) | trained users agreed (0.92), family members at home did not (−0.19 to 0.26) | moderate, indirect |
| [Pizones 2024](https://pubmed.ncbi.nlm.nih.gov/38610880/) | hand-placed points on back photos: standard error 0.3–1.3°; the waist angle was steadiest | moderate, indirect |
| [Stoliński 2017](https://pubmed.ncbi.nlm.nih.gov/29276784/) | formulas for the trunk asymmetry index used in the photo step | indirect |
| [Torres 2023](https://pubmed.ncbi.nlm.nih.gov/37663184/) | shoulder height barely related to a forward-bend check | weak, indirect |
| [2023](https://pubmed.ncbi.nlm.nih.gov/37254005/) | healthy adults have a median pelvic tilt of 2°, up to 5.6° | moderate |

A level value of zero is therefore not a target.

## Breathing, turning, jaw

- Breathing rate from an ordinary camera: bias −0.03 ± 1.38 a minute at 2 m, better seated ([Romano 2021](https://pubmed.ncbi.nlm.nih.gov/34372363/), 24 people; moderate).
- Chest tape in healthy men varies by about 0.6 cm on repeats ([2007](https://pubmed.ncbi.nlm.nih.gov/17596587/)) and relates only weakly to volume ([2007](https://pubmed.ncbi.nlm.nih.gov/18026649/)). The app never states lung capacity.
- Neck turn from a camera agreed with clinical instruments, mean 0.94 ([Liu 2026](https://pubmed.ncbi.nlm.nih.gov/42655618/); moderate, indirect). Phones and sensors on the body repeat within 0.5–3.1° ([Stenneberg 2018](https://pubmed.ncbi.nlm.nih.gov/29328979/), [Tatsios 2025](https://pubmed.ncbi.nlm.nih.gov/40700206/), [Furness 2018](https://pubmed.ncbi.nlm.nih.gov/29568701/), [van Baalen 2023](https://pubmed.ncbi.nlm.nih.gov/37688076/)); do not mix instruments.
- The jaw bone moves about 30% less than points on the skin ([Saad 2024](https://pubmed.ncbi.nlm.nih.gov/38370162/)).
- Tested here on a [public set of 102 studio faces](https://doi.org/10.6084/m9.figshare.5047666): the face model gets the side of a chin offset right but sees about half its size. So the size comes from a photo where the person places the chin point (correlation 0.94 with fully hand-placed points, difference SD 0.7 mm). Turning the head 1° shifts the reading 0.4 mm; this is subtracted.

## Heel raises on one leg

The camera cannot measure strength, so the test counts until the leg gives out. It says something about one calf only.

| Study | Found |
| --- | --- |
| [Hébert-Losier 2017](https://pubmed.ncbi.nlm.nih.gov/28886865/), 566 adults | median 24 (men), 21 (women); a week later 95% of people were within 6 repetitions |
| [Byrne 2017](https://pubmed.ncbi.nlm.nih.gov/28719820/), 38 healthy | count reliability 0.77, 95% within 37%; height 0.85, standard error 0.8 cm |
| [Sman 2014](https://pubmed.ncbi.nlm.nih.gov/24877089/), 40 healthy | mean 23, SD 13; two raters agreed 0.97 |
| [Fernandez 2023](https://pubmed.ncbi.nlm.nih.gov/36604270/), [Hébert-Losier 2025](https://pubmed.ncbi.nlm.nih.gov/36121030/) | counting and height from phone video matched lab equipment (with markers) |
| [Flore 2024](https://pubmed.ncbi.nlm.nih.gov/39268225/), [Brorsson 2018](https://pubmed.ncbi.nlm.nih.gov/29068725/) | uninjured people are not equal side to side (27 vs 25); after a tendon rupture the difference lasts years |

All moderate or weak, and indirect. The app stops at 25, never calls a count good or bad, and reports a difference only when it exceeds the error. Its pace (one in 2 s) differs from the studies, so counts are not compared with theirs.

## Walking, balance, weight

- iPhone walking metrics against a pressure mat: speed 0.92, step length 0.84, double support 0.53 ([Apple](https://www.apple.com/healthcare/docs/site/Measuring_Walking_Quality_Through_iPhone_Mobility_Metrics.pdf), [2023](https://pubmed.ncbi.nlm.nih.gov/37005465/)). The app compares four-week blocks of the person's own days.
- Camera centre of mass is usable for size of movement, not height ([2026](https://pubmed.ncbi.nlm.nih.gov/42269303/)); phone balance at home needs three tries ([2026](https://pubmed.ncbi.nlm.nih.gov/42655530/), 0.59–0.95).
- Left and right weight on two scales repeats poorly once, better as a mean of three ([2015](https://pubmed.ncbi.nlm.nih.gov/25541319/)); smallest change 8.8% on force plates in older people ([2015](https://pubmed.ncbi.nlm.nih.gov/26288237/)).

## Feedback while moving

Evidence is mixed and weak to moderate, indirect.

- A phone cueing trunk movement against a personal neutral posture reduced it in a single session ([Kim 2026](https://pubmed.ncbi.nlm.nih.gov/42464320/)). Sensor feedback beat a mirror ([Matheve 2018](https://pubmed.ncbi.nlm.nih.gov/30253807/)). Personalised sensor training helped for 12 months, partly industry funded ([Kent 2015](https://pubmed.ncbi.nlm.nih.gov/26022102/)).
- Constant feedback changed posture where occasional did not ([Ribeiro 2014](https://pubmed.ncbi.nlm.nih.gov/25098195/)), yet less feedback did better on a balance task ([Marco-Ahulló 2024](https://pubmed.ncbi.nlm.nih.gov/38474940/)); pooled effects of reducing it are tiny ([McKay 2020](https://pubmed.ncbi.nlm.nih.gov/32452429/), [2024](https://pubmed.ncbi.nlm.nih.gov/39480294/)). Hence the person chooses how often cues are spoken.
- A band fitted to one's own skill ([Yabuki 2022](https://doi.org/10.1080/23311908.2022.2131039)) and cueing only important errors ([Sadowski 2013](https://pubmed.ncbi.nlm.nih.gov/24146719/)) did better.
- No study was found comparing stopping a movement with only saying so. The band widths, gaps, hold counts and pain thresholds are the app's own cautious starting values.

## Numbers over days

- Error of one value from repeats; a real difference between two is `1.96 × √2 × SEM` ([2005](https://pubmed.ncbi.nlm.nih.gov/15705040/); a correlation alone [does not give the error](https://pubmed.ncbi.nlm.nih.gov/9820922/)).
- [COSMIN](https://pubmed.ncbi.nlm.nih.gov/33267819/): repeat under the same conditions while nothing has changed. Repeats within a day miss day-to-day differences, so those are estimated from neighbouring days ([von Neumann 1941](https://doi.org/10.1214/aoms/1177731746), reference checked only).
- Own movements scored 0–10 follow the [Patient-Specific Functional Scale](https://pubmed.ncbi.nlm.nih.gov/22031594/) (3 points for one item, [secondary source](https://www.sralab.org/rehabilitation-measures/patient-specific-functional-scale)).
- With many values some leave the error by chance, so three days in a row are required (our rule).

## Stopping, and privacy

- Warning-sign frameworks are not well validated ([2020](https://pubmed.ncbi.nlm.nih.gov/32438853/)). The app names no condition; it only says when to stop and get help. The stroke line follows the [Korea Disease Control and Prevention Agency](https://health.kdca.go.kr/).
- A day of acceleration data re-identified people with 96% accuracy ([2026](https://pubmed.ncbi.nlm.nih.gov/42030303/)). Joint positions are personal data even without a face, so they stay on the device.

## Not found

A trial of exercise at home with camera feedback; the day-to-day error of these values for one person with this model; the best way to set a cue threshold; a validity study of squat rotation from a phone on the pelvis; a published left-right difference for heel raises that would matter.
