import { isAppURL, origin } from './protocol.mjs';

/** The button that pastes a link reads the clipboard, the button that copies a card writes a picture to it. */
const clipboard = ['clipboard-read', 'clipboard-sanitized-write'];

export function allowPermission(permission, webContents, checkOrigin, details = {}) {
  if (!['media', ...clipboard].includes(permission) || !webContents || !isAppURL(webContents.getURL()) || details.isMainFrame === false) return false;
  const sources = [checkOrigin, details.requestingUrl, details.securityOrigin, details.embeddingOrigin].filter(value => value != null);
  return sources.length > 0 && sources.every(isAppURL) && (clipboard.includes(permission) ||
    details.mediaType !== 'audio' && (details.mediaTypes ?? []).every(kind => kind === 'video')); // the camera, never the microphone
}

/** On samples (demo.mjs) the picture of a card may be copied. Nothing is read, and there is no camera. */
export const allowOnSamples = (permission, ...rest) => permission === 'clipboard-sanitized-write' && allowPermission(permission, ...rest);

export function attachPermissions(session, allow = allowPermission) {
  session.setPermissionRequestHandler((contents, permission, reply, details) => {
    reply(allow(permission, contents, undefined, details));
  });
  session.setPermissionCheckHandler((contents, permission, checkOrigin, details) => {
    return allow(permission, contents, checkOrigin, details);
  });
}

export function authorizedFrame(event, window) {
  const frame = event.senderFrame;
  return !!window && event.sender === window.webContents && frame && frame === event.sender.mainFrame &&
    isAppURL(frame.url) && (frame.origin === undefined || frame.origin === origin);
}

const privacy = {
  camera: 'Privacy_Camera',
  localNetwork: 'Privacy_LocalNetwork',
};

export async function openPrivacySettings(shell, kind) {
  if (process.platform !== 'darwin' || !Object.hasOwn(privacy, kind)) return false;
  await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?' + privacy[kind]);
  return true;
}
