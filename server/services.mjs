import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { BRAND } from '../shared/brand.mjs';
import { t } from '../shared/i18n.mjs';
import { createLink } from './phone/link.mjs';
import { createSync } from './phone/sync.mjs';
import { phoneRoutes } from './phone/routes.mjs';
import { createModels } from './models/manager.mjs';
import { modelRoutes } from './models/routes.mjs';
import { createTalk } from './talk/talk.mjs';

/** What other devices on the same network call this Mac, without its ending. */
const localName = () => process.platform !== 'darwin' ? '' : promisify(execFile)('/usr/sbin/scutil', ['--get', 'LocalHostName'], { timeout: 2000 }).then(({ stdout }) => stdout.trim(), () => '');

export async function createServices({ dataDir, emit, store, changeBook, desktop = true, phonePort }) {
  const phoneMessages = new Map();
  let device, sync;
  const link = desktop
    ? await createLink({
      dir: join(dataDir, 'phone'),
      computer: BRAND.nameEn,
      name: await localName(),
      port: phonePort,
      onState(state) {
        if (device?.id !== state.device?.id || device?.since !== state.device?.since) phoneMessages.clear();
        device = state.device;
        emit('phone', { ...state, type: 'link' });
      },
      onMessage(message) {
        if (sync?.types.includes(message.type)) return sync.handle(message);
        if (device && ['hello', 'sync', 'state'].includes(message.type)) phoneMessages.set(message.type, message);
        emit('phone', message);
      },
    })
    : { info: () => ({ state: 'off', device: null, known: [], mode: null, url: null, expiresAt: null, addresses: 0,
      error: t`맥 앱에서 폰을 연결하세요.` }), send: () => false };
  if (!desktop) Object.assign(link, { on: link.info, off: link.info, forget: link.info });
  else sync = createSync({ store, changeBook, send: link.send, home: link.home, connected: () => link.info().state === 'connected', who: () => link.info().device?.id, onVisit: visit => emit('book', { visit }) });
  let models;
  try {
    models = await createModels({ dataDir, emit });
    const talk = await createTalk({ dataDir, models, emit, store });
    const phoneSnapshot = () => [
      { ...link.info(), type: 'link' },
      ...['hello', 'sync', 'state'].map(type => phoneMessages.get(type)).filter(Boolean),
    ];
    // A phone paired before finds the computer again without a visit to the phone screen.
    if (desktop && link.info().known.length) await link.on({ pairing: false });
    return { link, phoneRoutes, phoneSnapshot, models, modelRoutes, talk, sync };
  } catch (error) {
    await Promise.allSettled([sync, link, models].map(async service => service?.close?.()));
    throw error;
  }
}
