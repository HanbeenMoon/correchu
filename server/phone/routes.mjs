import { modes } from './link.mjs';
import { maxMessage } from './session.mjs';

const commands = new Set(['mode', 'record', 'sensor', 'zero', 'show', 'beep', 'bye', 'ack']);
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const error = (status, code, message) => json({ error: { code, message } }, status);
const invalid = () => error(400, 'invalid', '요청을 확인하세요.');

async function readObject(request, optional) {
  if (!request.body) return optional ? {} : null;
  const reader = request.body.getReader();
  const parts = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > maxMessage) {
        void reader.cancel().catch(() => {});
        return null;
      }
      parts.push(value);
    }
    if (!bytes && optional) return {};
    const value = JSON.parse(Buffer.concat(parts).toString('utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
  finally { reader.releaseLock(); }
}

export function phoneRoutes(link) {
  return async (request, url) => {
    const path = url.pathname;
    if (path === '/api/phone' && request.method === 'GET') return json(link.info());
    if (!['/api/phone/on', '/api/phone/off', '/api/phone/forget', '/api/phone/cmd'].includes(path) ||
        request.method !== 'POST') return null;
    const origin = request.headers.get('Origin');
    const ownOrigin = url.origin === 'null' ? url.protocol + '//' + url.host : url.origin;
    if (request.headers.get('X-App') !== '1' || origin !== null && origin !== ownOrigin) {
      return error(403, 'forbidden', '앱에서 다시 시도하세요.');
    }
    const action = path.slice('/api/phone/'.length);
    if (action === 'on' || action === 'off') {
      try { return json(await link[action]()); }
      catch { return error(500, 'phone_link', '폰 연결을 열 수 없어요.'); }
    }
    const body = await readObject(request, action === 'forget');
    if (!body) return invalid();
    if (action === 'forget') {
      if (body.deviceId !== undefined && (typeof body.deviceId !== 'string' || !/^[\w-]{16}$/.test(body.deviceId))) return invalid();
      try { return json(await link.forget(body.deviceId)); }
      catch { return error(500, 'phone_link', '폰 연결을 지울 수 없어요.'); }
    }
    if (!commands.has(body.type) || body.type === 'mode' && !modes.has(body.mode)) return invalid();
    return link.send(body) ? json({ ok: true }) : error(409, 'not_connected', '폰을 연결하세요.');
  };
}
