import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { BRAND } from '../shared/brand.mjs';
import { fuseSettings } from '../app/fuses.mjs';
import { copyLegal, ignore } from './bundle-files.mjs';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));
const words = {
  ko: {
    CFBundleDisplayName: BRAND.name, // in Finder and in the lists of System Settings. CFBundleName stays: Electron finds its helpers by it
    NSCameraUsageDescription: '운동할 때 움직임을 보여 주기 위해 카메라를 써요.',
    NSLocalNetworkUsageDescription: '같은 네트워크에서 내 폰을 연결해요.',
  },
  en: {
    NSCameraUsageDescription: 'The camera shows your movement while you exercise.',
    NSLocalNetworkUsageDescription: 'Connect your phone on the same network.',
  },
};

/** What Electron's own Info.plist asks for and this app never does: the page opens the camera with audio off. */
const UNUSED = ['NSAudioCaptureUsageDescription', 'NSBluetoothAlwaysUsageDescription', 'NSBluetoothPeripheralUsageDescription', 'NSMicrophoneUsageDescription'];
export function withoutUnused(plist) {
  return plist.replace(new RegExp(`\\s*<key>(?:${UNUSED.join('|')})</key>\\s*(?:<string>[^<]*</string>|<string\\s*/>)`, 'g'), '');
}

async function makeIcon(scratch) {
  const large = join(root, 'app/icon/icon.png'), small = join(root, 'app/icon/icon-small.png'); // small: heavier strokes, for lists and the menu
  const set = join(scratch, 'app.iconset');
  await mkdir(set);
  await Promise.all([16, 32, 128, 256, 512].flatMap(size => [1, 2].map(scale => {
    const name = 'icon_' + size + 'x' + size + (scale === 2 ? '@2x' : '') + '.png';
    return exec('/usr/bin/sips', ['-z', String(size * scale), String(size * scale), size * scale > 64 ? large : small, '--out', join(set, name)]);
  })));
  const icon = join(scratch, 'app.icns');
  await exec('/usr/bin/iconutil', ['-c', 'icns', '-o', icon, set]);
  return icon;
}

function entitlements(path) {
  const filename = basename(path);
  const kind = filename === BRAND.nameEn + '.app' ? 'main'
    : / Helper \(Plugin\)\.app$/.test(filename) ? 'plugin'
    : / Helper(?: \([^)]+\))?\.app$/.test(filename) ? 'helper' : 'none';
  return join(root, 'app/entitlements', kind + '.plist');
}

async function build() {
  process.umask(0o022); // whatever the caller had: a file only its maker may read would keep the other accounts of a Mac out of the app
  const { packager } = await import('@electron/packager');
  const { flipFuses, FuseVersion, FuseV1Options } = await import('@electron/fuses');
  const { values } = parseArgs({ options: { arch: { type: 'string', default: 'arm64' } } });
  const arch = values.arch;
  if (process.platform !== 'darwin' || !['arm64', 'x64'].includes(arch)) {
    throw new Error('Build on macOS. Choose --arch arm64 or --arch x64.');
  }
  const dist = resolve(root, 'dist/mac', arch);
  const scratch = await mkdtemp(join(tmpdir(), BRAND.id + '-package-'));
  try {
    const [output] = await packager({
      dir: root,
      out: dist,
      overwrite: true,
      name: BRAND.nameEn,
      platform: 'darwin',
      arch,
      appBundleId: BRAND.bundleId,
      appVersion: process.env.npm_package_version,
      ...(process.env.ELECTRON_ZIP_DIR ? { electronZipDir: resolve(process.env.ELECTRON_ZIP_DIR) } : {}),
      asar: true,
      prune: true,
      ignore,
      icon: await makeIcon(scratch),
      appCategoryType: 'public.app-category.healthcare-fitness',
      extendInfo: {
        ...words.en, NSCameraUseContinuityCameraDeviceType: true, LSMinimumSystemVersion: '13.0',
        CFBundleDevelopmentRegion: 'en', CFBundleLocalizations: ['en', 'ko'], LSHasLocalizedDisplayName: true,
      },
      extendHelperInfo: { NSCameraUseContinuityCameraDeviceType: true },
      afterAsar: [async ({ buildPath }) => {
        const resources = resolve(buildPath, '..');
        // The packager reads this file after this hook, adds its own entries, writes it and only then signs.
        const info = resolve(resources, '../Info.plist');
        await writeFile(info, withoutUnused(await readFile(info, 'utf8')));
        await copyLegal(root, resolve(resources, '../../..'), join(resources, 'legal'));
        for (const [lang, descriptions] of Object.entries(words)) {
          const folder = join(resources, lang + '.lproj');
          const text = Object.entries(descriptions).map(([key, value]) => '"' + key + '" = ' + JSON.stringify(value) + ';\n').join('');
          await mkdir(folder, { recursive: true });
          await writeFile(join(folder, 'InfoPlist.strings'), Buffer.from('\uFEFF' + text, 'utf16le'));
        }
        const options = Object.fromEntries(Object.entries(fuseSettings).map(([name, value]) => {
          if (FuseV1Options[name] === undefined) throw new Error('Unknown Electron fuse: ' + name);
          return [FuseV1Options[name], value];
        }));
        await flipFuses(resolve(resources, '../MacOS/Electron'), {
          version: FuseVersion.V1, strictlyRequireAllFuses: true, ...options,
        });
      }],
      osxSign: {
        identity: process.env.SIGN_IDENTITY || '-',
        ...(process.env.SIGN_KEYCHAIN ? { keychain: process.env.SIGN_KEYCHAIN } : {}),
        identityValidation: false, preAutoEntitlements: false, preEmbedProvisioningProfile: false, continueOnError: false,
        optionsForFile: path => ({ entitlements: entitlements(path), hardenedRuntime: true, timestamp: 'none' }),
      },
    });
    const app = join(output, BRAND.nameEn + '.app');
    await exec('/usr/bin/codesign', ['--verify', '--deep', '--strict', app]);
    const { stdout: closed } = await exec('/usr/bin/find', [app, '!', '-type', 'l', '!', '-perm', '-044']);
    if (closed) throw new Error('Other accounts could not read:\n' + closed);
    const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    const base = BRAND.nameEn + '-' + version + '-' + arch;
    const zip = join(dist, base + '.zip'), dmg = join(dist, base + '.dmg');
    const disk = join(scratch, 'disk');
    await mkdir(disk);
    await exec('/usr/bin/ditto', [app, join(disk, basename(app))]);
    await exec('/bin/ln', ['-s', '/Applications', join(disk, 'Applications')]);
    await exec('/usr/bin/ditto', ['-c', '-k', '--keepParent', app, zip]);
    await exec('/usr/bin/hdiutil', ['create', '-ov', '-fs', 'HFS+', '-format', 'UDZO', '-volname', BRAND.nameEn, '-srcfolder', disk, dmg]);
    const sums = [];
    for (const file of [zip, dmg]) {
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(file)) hash.update(chunk);
      sums.push(hash.digest('hex') + '  ' + basename(file));
    }
    await writeFile(join(dist, 'SHA256SUMS'), sums.join('\n') + '\n');
    console.log('Built ' + base + ' zip and dmg.');
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
