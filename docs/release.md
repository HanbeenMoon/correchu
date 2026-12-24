# Making a release

Releases are built by [`.github/workflows/release.yml`](../.github/workflows/release.yml) when a tag `v*` is pushed.

## Once: the signing certificate

macOS ties camera permission to the app's signature, so use the same certificate for every release.

```sh
SIGN_P12_PASSWORD=... scripts/make-signing-cert.sh /somewhere/outside/the/repository/signing.p12
```

This makes a self-signed code-signing certificate (20 years) and never overwrites an existing file. Keep the file and password backed up offline. Make an environment named `release` in the repository settings that only tags `v*` may use and that waits for a reviewer. Put the base64 of the file into its secret `SIGN_P12_BASE64` and the password into `SIGN_P12_PASSWORD`; without them the workflow stops. Write the certificate's SHA-1 into `install.sh` (`certificate=`), which refuses an app signed with anything else. The app is not notarised.

## Each release

1. Set `version` in `package.json` (and `package-lock.json`). Run `npm test`; it also checks the other places that name the version.
2. Say what people can do now, in words for those who don't read code, at the top of [`changes.mjs`](changes.mjs), and run `node docs/make-changes.mjs`: it makes [CHANGELOG.md](../CHANGELOG.md) and the page of changes on the site. If the screens look different, `node docs/make-press.mjs` makes the pictures and films of the press page again ([marketing.md](marketing.md)).
3. Update [THIRD_PARTY.md](../THIRD_PARTY.md) and `vendor/README.md` if anything bundled changed.
4. Commit, then tag `v<version>` and push the tag.
5. The workflow
   - runs `npm test` on Linux
   - waits for the reviewer of the `release` environment, then on macOS checks that the tag matches `package.json`, runs `npm run test:electron`, builds with `scripts/build-mac.mjs` through `scripts/sign-keychain.sh`, checks the certificate, runs the built app with `--self-test` and compares the app in the disk image with it
   - in a job of its own, records build provenance for the files and creates a **draft** release with `Correchu-<version>-arm64.dmg`, `Correchu-<version>-arm64.zip` and `SHA256SUMS`
6. Rehearse the upgrade on a clean Mac: run the workflow "Upgrade" by hand with the number of the release run. [`tests/upgrade.sh`](../tests/upgrade.sh) installs version 2.1.0, writes records, runs `install.sh` with the new files and compares every record. It runs once more by itself after publishing, with the files anybody gets.
7. Try the draft's dmg on a Mac, including the first start in [open-on-mac.md](open-on-mac.md). Then publish the draft. `install.sh` stays in the repository and downloads the latest **published** release; it reads the version from that release's `SHA256SUMS`, so the names must stay of this form.

## What is in the app

[`scripts/bundle-files.mjs`](../scripts/bundle-files.mjs) says which files are packed, and copies the licence texts (with Electron's own two) to `Correchu.app/Contents/Resources/legal`, which the settings page opens. `tests/app-bundle.test.mjs` checks the list.

## Phone page

[`pages.yml`](../.github/workflows/pages.yml) publishes on every push to `main`: `scripts/build-pages.mjs` copies `site/` and the files listed in `phone/files.mjs` to `dist/pages`. It needs `site/index.html`. The accounts of the app are written once, in `BRAND.social` of [`shared/brand.mjs`](../shared/brand.mjs); the next build puts them on the pages.

## Building locally

On a Mac: `npm ci && npm run build:mac`. Output is in `dist/mac/arm64/`. Such an app is signed for this computer only. With the certificate it is `SIGN_P12_PASSWORD=... scripts/sign-keychain.sh /somewhere/signing.p12 npm run build:mac`; that needs no change to what the Mac trusts.

## Repository settings

Turn on private vulnerability reporting (SECURITY.md and the code of conduct point to it), GitHub Pages with "GitHub Actions" as source, secret scanning with push protection, and immutable releases.
