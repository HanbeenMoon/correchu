# Opening the app for the first time

[한국어](open-on-mac.md)

You need an Apple silicon Mac with macOS 13 or later.

## 1. Download and check

From [Releases](https://github.com/HanbeenMoon/correchu/releases/latest), download `Correchu-<version>-arm64.dmg` and `SHA256SUMS`. In Terminal, run

```sh
cd ~/Downloads
grep arm64.dmg SHA256SUMS | shasum -a 256 -c
```

`Correchu-3.0.0-arm64.dmg: OK` means your file matches the one on the release page. Otherwise, do not open it; delete it.

With the GitHub CLI you can also check that the file came out of this repository's automated build.

```sh
gh attestation verify Correchu-3.0.0-arm64.dmg --repo HanbeenMoon/correchu
```

Releases before 3.0.0 verify against the old repository name: the file is `juchu-mac-arm64.dmg` and the command ends in `--repo HanbeenMoon/juchu`.

## 2. Install

Open the dmg and drag `Correchu` into **Applications**.

### Coming from version 2 (Juchu)

1. Quit Juchu.
2. Install Correchu as above. At its first start it renames the records folder (`Juchu`) to `Correchu` and goes on with it. Nothing is copied or deleted.
3. Move the old `Juchu.app` to the Trash. The Terminal install script does this itself once the new app has been checked.
4. On the phone, remove the old home-screen icon and scan the Mac's QR code again.

## 3. First start

This app is not notarised by Apple, so macOS blocks it the first time.

1. Open `Correchu`. When the warning appears, choose **Done**. Do not choose **Move to Trash**.
2. Open **Apple menu > System Settings > Privacy & Security** and scroll down.
3. Next to `Correchu`, choose **Open Anyway**.
4. When the warning appears again, choose **Open**, and enter your password if asked.

The **Open Anyway** button stays for a limited time after you try to open the app. If it is gone, open the app once more and go back.

Only do this for a file you got from the GitHub repository above. Apple explains it [here](https://support.apple.com/en-us/102445).

## 4. Permissions

- **Camera**: needed to see your movement.
- **Local Network**: needed only to connect a phone.

To change your answer, go to **System Settings > Privacy & Security > Camera** (or **Local Network**).

## Install from Terminal

```sh
curl -fsSLO https://raw.githubusercontent.com/HanbeenMoon/correchu/main/install.sh
less install.sh
sh install.sh
```

Read it before you run it. The script downloads the zip of the latest release, checks its SHA-256 and that it is signed with this project's certificate, and installs it. Files fetched in Terminal usually do not get the warning above, which also means macOS does not run its first-start check on them.
