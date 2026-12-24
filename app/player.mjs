import { externalLink } from '../server/links.mjs';
import { appReferer, isPlayer, YOUTUBE } from '../shared/source.mjs';

/** Nothing is listening there, so a connection that gets this far ends at once. */
const nowhere = { mode: 'fixed_servers', proxyRules: 'http://127.0.0.1:9' };

/** The frame right under the app's page that this frame is, or lies in. */
function outermost(frame) {
  while (frame?.parent?.parent) frame = frame.parent;
  return frame?.parent ? frame : null;
}

/**
 * The only part of the internet the window can show: YouTube's player, in a frame of its own, and only as long as the page has one on the screen.
 * Otherwise the network stays shut, and what the page itself asks for never leaves the computer.
 */
export function createPlayerGate(session, openExternal = () => {}) {
  let open = false, changing = Promise.resolve();
  const enters = (frame, url) => {
    if (!open || !frame?.parent) return false;
    return frame.parent.parent ? isPlayer(outermost(frame).url) : isPlayer(url);
  };
  const set = on => changing = changing.catch(() => {}).then(async () => {
    if (on === open) return open;
    if (on) await session.setProxy({ mode: 'system' });
    open = on;
    if (!on) {
      await session.setProxy(nowhere);
      await session.closeAllConnections();
      await session.clearCache(); // what was watched is nobody's business
    }
    return open;
  });
  return {
    async attach() {
      await session.setProxy(nowhere); // with the policy for WebRTC in main.mjs: it does not pass onBeforeRequest
      // YouTube plays only for somebody who gives a name, and app://local is none it knows.
      session.webRequest.onBeforeSendHeaders({ urls: [YOUTUBE.origin + '/embed/*'] }, (details, reply) => reply({
        requestHeaders: details.resourceType === 'subFrame' ? { ...details.requestHeaders, Referer: appReferer() } : details.requestHeaders,
      }));
    },
    /** May this request leave the computer? The page itself never may. */
    request: ({ frame, resourceType, url }) => resourceType === 'subFrame' ? enters(frame, url)
      : open && isPlayer(outermost(frame)?.url ?? ''),
    navigation: ({ frame, url }) => enters(frame, url),
    /** "Watch on YouTube" opens in the person's own browser. */
    window(url) {
      if (!open) return;
      try { void openExternal(externalLink(url)); } catch { /* an address nobody asked for */ }
    },
    set: on => typeof on === 'boolean' && set(on),
  };
}
