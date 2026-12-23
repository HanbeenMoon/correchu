// What goes into the Mac app, kept apart from the build so that it can be checked without Electron.
import { cp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const included = new Set(['app', 'server', 'web', 'shared', 'vendor', 'phone', 'models', 'node_modules', 'package.json']);
const left = [
  /^\/app\/(icon|entitlements|fuses\.mjs)$/,
  /^\/server\/(server|http)\.mjs$/, // the development server
  /^\/phone\/(?!scenes\.mjs$)/, // the phone page comes from GitHub Pages; the Mac only draws its scenes
  /^\/vendor\/(jsqr|README\.md)$/,
  /^\/models\/(?!manifest\.json$)/,
];

/** The packager's question: is this path (from the repository root, with a leading slash) left out? */
export function ignore(path) {
  const [, top] = path.split('/');
  return Boolean(top) && (!included.has(top) || left.some(rule => rule.test(path)) ||
    path.split('/').some(part => part.startsWith('.') || ['tests', 'test', 'screenshots'].includes(part)));
}

/** Licence texts, outside the archive so that the Finder can open them. Paths as THIRD_PARTY.md links them. */
export const legal = ['LICENSE', 'THIRD_PARTY.md', 'licenses', 'vendor/fonts/LICENSE.txt', 'vendor/mediapipe/LICENSE', 'vendor/mediapipe/NOTICE', 'vendor/jsqr/LICENSE'];
/** These two lie beside Electron.app in the archive Electron publishes, and would be lost. */
const electron = { LICENSE: 'Electron-LICENSE.txt', 'LICENSES.chromium.html': 'LICENSES.chromium.html' };

export async function copyLegal(root, unpacked, target) {
  await mkdir(target, { recursive: true });
  for (const path of legal) await cp(join(root, path), join(target, path), { recursive: true });
  for (const [from, to] of Object.entries(electron)) await cp(join(unpacked, from), join(target, to));
}
