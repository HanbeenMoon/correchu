import { join } from 'node:path';
import { BRAND } from '../shared/brand.mjs';
import { t } from '../shared/i18n.mjs';
import { createLink } from './phone/link.mjs';
import { phoneRoutes } from './phone/routes.mjs';
import { createModels } from './models/manager.mjs';
import { modelRoutes } from './models/routes.mjs';
import { createTalk } from './talk/talk.mjs';

export async function createServices({ dataDir, emit, store, desktop = true, phonePort }) {
  const phoneMessages = new Map();
  let device;
  const link = desktop
    ? await createLink({
      dir: join(dataDir, 'phone'),
      computer: BRAND.nameEn,
      port: phonePort,
      onState(state) {
        if (device?.id !== state.device?.id || device?.since !== state.device?.since) phoneMessages.clear();
        device = state.device;
        emit('phone', { ...state, type: 'link' });
      },
      onMessage(message) {
        if (device && ['hello', 'sync', 'state'].includes(message.type)) phoneMessages.set(message.type, message);
        emit('phone', message);
      },
    })
    : { info: () => ({ state: 'off', device: null, known: [], mode: null, url: null, expiresAt: null, addresses: 0,
      error: t`맥 앱에서 폰을 연결하세요.` }), send: () => false };
  if (!desktop) Object.assign(link, { on: link.info, off: link.info, forget: link.info });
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
    return { link, phoneRoutes, phoneSnapshot, models, modelRoutes, talk };
  } catch (error) {
    await Promise.allSettled([link, models].map(async service => service?.close?.()));
    throw error;
  }
}
