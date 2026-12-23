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

export function attachProtocol(session, handler) {
  session.protocol.handle(BRAND.scheme, request => handler.fetch(request));
  session.webRequest.onBeforeRequest((details, reply) => reply({ cancel: !isAppURL(details.url) }));
}

export function guardContents(contents) {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const check = (event, url) => {
    if (!isAppURL(event.url ?? url)) event.preventDefault();
  };
  contents.on('will-navigate', check);
  contents.on('will-frame-navigate', check);
  contents.on('will-redirect', check);
  contents.on('will-attach-webview', event => event.preventDefault());
}

/** The installed app takes no switches: through them another program could borrow its camera permission. macOS adds its own few. */
export const launchAllowed = ({ packaged, argv }) => !packaged ||
  argv.slice(1).every(arg => !arg.startsWith('-') || arg === '--self-test' || /^-(psn_|NS|Apple)/.test(arg));

export function debuggingAllowed({ packaged, selfTest, commandLine }) {
  const requested = ['remote-debugging-port', 'remote-debugging-pipe', 'remote-debugging-address']
    .some(flag => commandLine.hasSwitch(flag));
  return !requested || (!packaged && selfTest);
}
