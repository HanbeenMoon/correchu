# Correchu (코렉추)

**Saved workout videos, turned into a routine for today.** Add a video link, choose the days, and it is in your calendar. There are also 25 home exercises shown by a 3D figure, and on the Mac the camera watches while you follow.

[Start the web app](https://hanbeenmoon.github.io/correchu/phone/) · [10-second demo](https://hanbeenmoon.github.io/correchu/phone/#demo) · [Download for Mac](https://github.com/HanbeenMoon/correchu/releases/latest)

**Free. No ads, no account. Your records and camera pictures are not sent anywhere.** This is not a medical device.

The "chu" is 추, the weight at the end of the plumb line in the logo; "Corre" comes from the English word for putting something straight. Until version 2 the app was called Juchu (주추).

[한국어](README.md) · [Home page](https://hanbeenmoon.github.io/correchu/) · [What changed](CHANGELOG.md#what-changed)

The app speaks Korean and English: choose on its first page, or later under **Settings > About**.

![The Today screen of Correchu, with today's moves and the start button](docs/images/today.png)

## First use

1. On first start, choose what to look after, what you have, how long, and your height. A nickname is optional.
2. Put the Mac about 2.5 m away and stand so that all of you is in the picture.
3. Press **Start**. A 3D figure shows each move; the camera watches and the app tells you what to do.
4. At the end, look at before and after.

While exercising, both hands over your head means next. On the keyboard, Space pauses and Esc ends. There are 25 moves to do at home, each with a 3D figure and a link to a video.

![A session: your own picture from the camera with guidance](docs/images/session.png)
![One move shown by the 3D figure](docs/images/move.png)
![The My body screen: a body beside a plumb line, today's value and your usual range](docs/images/body.png)

## Exercise with your own videos

- **Add**: paste a YouTube, Shorts or Reels address, or choose a video file. Give it a name and an amount, by time or by count, and it joins your moves. You can also choose the part of the video to use and its speed.
- **Follow along**: the video is shown large with the time or count beside it. YouTube plays in YouTube's own player. Sites without a player, such as Instagram and TikTok, open the original. A file is copied into the app's records folder.
- **Counting**: each press of a button counts one. Or press **Let the camera count** and show it three repetitions; from then on the camera counts. It does not say how well you did.
- A move you added has not been checked by the app. Stop if it hurts, and if you are unsure, ask a professional first.

## Routines and calendar

Put moves together as a routine and set it on the calendar, on weekdays or every few days. A month shows in pictures what you did and what is planned. Move or leave out a single day, and tick a day you did without the app. When it notices the days or the time you usually exercise, it asks whether to change the routine. The rules for resting on a day with pain hold for routines too. **Add to another calendar** saves the plans ahead as a calendar file (.ics).

![The calendar: what was done and what is planned on each day, in pictures](docs/images/plan.png)

## Cards

Turn an exercise you finished, a month of your calendar, or on the Mac a day you measured how you stand, into one picture. It comes in the size of a post (1080x1350) and of a story (1080x1920). Your nickname, the place and the numbers about your body are on it only if you switch them on, and it goes nowhere until you press save or share.

## Install

For Apple silicon Macs with macOS 13 or later.

1. Download `Correchu-<version>-arm64.dmg` from [Releases](https://github.com/HanbeenMoon/correchu/releases/latest), open it, and drag `Correchu` into Applications.
2. macOS blocks the first start, because this app is not notarised by Apple. Open **System Settings > Privacy & Security** and choose **Open Anyway**.
3. Allow the camera.

The full steps, and how to check your download, are in [Opening the app for the first time](docs/open-on-mac.en.md).

### Coming from version 2 (Juchu)

Quit Juchu and install Correchu. At its first start the app renames the records folder and goes on with it. The terminal install script removes the old `Juchu.app` once the new one has been checked; if you dragged the app in yourself, move the old one to the Trash. On the phone, remove the old home-screen icon and scan the QR code again.

## Phone (optional)

Add the phone page to your home screen and it opens like an app, with four tabs: **Today, Calendar, Moves, Mac**. Without the Mac you can still follow today's moves, use the calendar and add a move from a link; the two catch up when they meet. Linked to the Mac, the phone is also a second camera from the side, a tilt meter and a remote control. There is nothing to get from an app store.

1. Put the Mac and the phone on the same Wi-Fi.
2. In Correchu on the Mac, press the phone button at the top right and point the phone's camera at the QR code.
3. If the Mac asks for local network access, allow it.

The phone page comes from GitHub Pages; after that, phone and Mac talk to each other directly. Even as a camera, the phone sends joint positions, not video. The phone keeps your routines, your list of moves and the days you recently exercised. Video files you added stay on the Mac.

<img src="docs/images/phone.png" width="280" alt="The phone’s screen for today, with the routine of the day and the start button">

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

The camera is read only on your own Mac and phone. Records are in `~/Library/Application Support/Correchu` on the Mac, and saving video is off at first. The internet is used only for model downloads and links you press, YouTube videos you have allowed, the check for a new version if you switch it on, and fetching the phone page. When a YouTube video plays, YouTube learns your internet address and what you watch. You can take the permission back under Settings > Privacy.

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
