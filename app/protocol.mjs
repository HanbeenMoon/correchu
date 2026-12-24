import { BRAND } from '../shared/brand.mjs';

export const origin = BRAND.scheme + '://local';

export function isAppURL(value) {
  try {
    const url = new URL(value);
    return url.protocol + '//' + url.host === origin && !url.username && !url.password;
  } catch { return false; }
}

export const scheme = {
  scheme: BRAND.scheme,
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true },
};

/** gate: what else may be reached, see player.mjs. */
export function attachProtocol(session, handler, gate) {
  session.protocol.handle(BRAND.scheme, request => handler.fetch(request));
  session.webRequest.onBeforeRequest((details, reply) => reply({ cancel: !isAppURL(details.url) && !gate?.request(details) }));
}

export function guardContents(contents, gate = () => null) {
  contents.setWindowOpenHandler(({ url }) => { gate()?.window(url); return { action: 'deny' }; });
  const check = (event, url) => {
    if (!isAppURL(event.url ?? url) && !gate()?.navigation(event)) event.preventDefault();
  };
  contents.on('will-navigate', check);
  contents.on('will-frame-navigate', check);
  contents.on('will-redirect', check);
  contents.on('will-attach-webview', event => event.preventDefault());
}

/** The installed app takes no switches: through them another program could borrow its camera permission. macOS adds its own few, and on samples (demo.mjs) there is no camera. */
export const launchAllowed = ({ packaged, argv }) => !packaged ||
  argv.slice(1).every(arg => !arg.startsWith('-') || arg === '--self-test' || arg === '--demo' || (/^--lang=(ko|en)$/.test(arg) && argv.includes('--demo')) || /^-(psn_|NS|Apple)/.test(arg));

export function debuggingAllowed({ packaged, selfTest, commandLine }) {
  const requested = ['remote-debugging-port', 'remote-debugging-pipe', 'remote-debugging-address']
    .some(flag => commandLine.hasSwitch(flag));
  return !requested || (!packaged && selfTest);
}
