# Correchu (코렉추)

A home exercise and posture-habit companion: it shows each move, talks you through it, and lets you compare your own before and after.

**Free. No ads, no account. Your records and camera pictures are not sent anywhere.** This is not a medical device.

[한국어](README.md). The app speaks Korean and English: choose on its first page, or later under **Settings > About**.

![The Today screen of Correchu, with today's exercises and the start button](docs/images/today.png)

## First use

1. On first start, choose what to look after, what you have, how long, and your height.
2. Put the MacBook about 2.5 m away and stand so that all of you is in the picture.
3. Press **Start**. A 3D figure shows each move; the camera watches and the app tells you what to do.
4. At the end, look at before and after.

While exercising, both hands over your head means next. On the keyboard, Space pauses and Esc ends. There are 25 home exercises, each with a 3D figure and a link to a video.

![A session: your own picture from the camera with guidance](docs/images/session.png)
![One exercise shown by the 3D figure](docs/images/move.png)
![The My body screen: a body beside a plumb line, today's value and your usual range](docs/images/body.png)

## Install

For Apple silicon Macs with macOS 13 or later.

1. Download `correchu-mac-arm64.dmg` from [Releases](https://github.com/HanbeenMoon/correchu/releases/latest), open it, and drag `Correchu` into Applications.
2. macOS blocks the first start, because this app is not notarised by Apple. Open **System Settings > Privacy & Security** and choose **Open Anyway**.
3. Allow the camera.

The full steps, and how to check your download, are in [Opening the app for the first time](docs/open-on-mac.en.md).

## Connect your phone (optional)

A phone can be a second camera from the side, a tilt meter, or a remote control. There is nothing to install on it.

1. Put the Mac and the phone on the same Wi-Fi.
2. In Correchu on the Mac, press the phone button at the top right and point the phone's camera at the QR code.
3. If the Mac asks for local network access, allow it.

The phone page comes from GitHub Pages; after that, phone and Mac talk to each other directly. Even as a camera, the phone sends joint positions, not video.

<img src="docs/images/phone.png" width="280" alt="The phone screen after it has connected to the Mac">

## Ask the app

Press the speech bubble at the top right, or the `/` key. It answers about the moves, today's plan, your own records and how to use the app. Your time or areas change only when you press the button in an answer.

Without a model it finds the answers written into the app. With a model it understands freer wording and words the answer itself. Safety calls such as when to stop are made by fixed rules, not by a model.

## Language models (optional)

Get one under **Settings > Models**. Apple silicon only.

| Pack | Download | Memory needed | Free disk needed |
| --- | --- | --- | --- |
| Small | about 5.2 GB | 16 GB or more | 8 GB |
| Medium | about 7.0 GB | 24 GB or more | 10 GB |
| Large | about 27.3 GB | 48 GB or more | 30 GB |

A model runs only on your Mac. See [MODELS.md](MODELS.md).

## Your records

The camera is read only on your own Mac and phone. Records are only in `~/Library/Application Support/Correchu`, and saving video is off at first. The internet is used only for model downloads and links you press, the check for a new version, and fetching the phone page.

- **Export**: Settings > Privacy gives you JSON or CSV.
- **Delete records**: Settings > Privacy > All records > Delete. Records and your answers about yourself go, and the app starts over. Screen, sound and camera settings, phone pairings and downloaded models stay.
- **Delete everything**: quit the app, move it to the Trash, then delete the folder above.

See [PRIVACY.md](PRIVACY.md).

## What it does not do

Not a medical device. It can't tell whether you have a condition, and it doesn't treat one. Camera numbers are estimates and can be wrong. Stop if it hurts, goes numb, or you feel dizzy or short of breath. If you have a diagnosed condition, past surgery or are pregnant, ask a clinician first.

<details>
<summary><strong>When to call an emergency number or see a doctor</strong></summary>

**Call your emergency number (119 in Korea) or go to an emergency department now if**

- you feel numb around the groin or anus
- you can't pee or control your bladder or bowel
- your sexual sensation or function has changed
- both legs hurt, tingle, feel weak or numb
- your chest hurts or feels tight
- you can barely breathe, or your lips turn blue or grey
- one side of your body suddenly goes weak, or your speech is slurred, even if it passes quickly
- you suddenly feel confused
- pain started after a serious accident

**See a doctor if**

- you have back pain with fever or chills
- pain is suddenly severe or getting worse fast
- you are losing weight without a reason
- there is a lump or swelling, or your back is changing shape
- it is worse at night or does not ease with rest
- it is worse when you cough or sneeze
- your upper back (between the shoulder blades) hurts
- it has not improved after a few weeks
- you have had cancer

</details>

## For developers

Node.js 22 or later.

```sh
npm ci
npm start      # run the app
npm test       # unit tests
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the folders and other commands, and [SECURITY.md](SECURITY.md) to report a security problem.

## Licence

[AGPL-3.0-or-later](LICENSE). Third-party material is listed in [THIRD_PARTY.md](THIRD_PARTY.md).
