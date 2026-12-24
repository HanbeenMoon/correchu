// Everything the page asks of the local server.
import { t } from '../../shared/i18n.mjs';

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(path, { method, cache: 'no-store', headers: { 'X-App': '1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error(t`앱이 멈췄어요. 껐다가 다시 켜 주세요.`), { code: 'offline' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(t(data.error?.message ?? '요청을 처리하지 못했어요.')), { code: data.error?.code, status: res.status });
  return data;
}
const query = (p) => { const s = new URLSearchParams(Object.entries(p ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '')); return s.size ? '?' + s : ''; };
const id = encodeURIComponent;

export const epoch = (t = performance.now()) => performance.timeOrigin + t;

/** Offset between this page's clock and the server's. Both run on the Mac, but each fixed its start time separately. */
let offset = 0;
export async function syncClock(samples = 5) {
  let best = Infinity;
  for (let i = 0; i < samples; i++) {
    const t0 = epoch(), { now } = await api.time(), t1 = epoch();
    if (t1 - t0 < best) { best = t1 - t0; offset = now - (t0 + t1) / 2; }
  }
  return offset;
}
export const serverTime = (t = performance.now()) => epoch(t) + offset;

export const api = {
  state: () => request('GET', '/api/state'),
  time: () => request('GET', '/api/time'),
  config: () => request('GET', '/api/config'),
  saveConfig: (patch) => request('PUT', '/api/config', patch),
  sessions: (range) => request('GET', '/api/sessions' + query(range)),
  session: (sid) => request('GET', `/api/sessions/${id(sid)}`),
  saveSession: (doc) => request('PUT', `/api/sessions/${id(doc.id)}`, doc),
  deleteSession: (sid) => request('DELETE', `/api/sessions/${id(sid)}`),
  series: (sid, cid) => request('GET', `/api/sessions/${id(sid)}/series/${id(cid)}`),
  saveSeries: (sid, cid, doc) => request('PUT', `/api/sessions/${id(sid)}/series/${id(cid)}`, doc),
  async saveVideo(sid, cid, blob) {
    const res = await fetch(`/api/sessions/${id(sid)}/video/${id(cid)}`, { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': 'video/webm' }, body: blob });
    if (!res.ok) throw Object.assign(new Error(t((await res.json().catch(() => ({}))).error?.message ?? '영상을 저장하지 못했어요.')), { status: res.status });
  },
  reactions: () => request('GET', '/api/reactions'),
  reaction: (date) => request('GET', `/api/reactions/${id(date)}`),
  saveReaction: (doc) => request('PUT', `/api/reactions/${id(doc.date)}`, doc),
  health: () => request('GET', '/api/health'),
  /** begun: when the import began. Returns what is kept now, which may be more than this file. */
  saveHealth: (health, begun) => request('PUT', '/api/health', { begun, health }),
  deleteHealth: () => request('DELETE', '/api/health'),
  book: () => request('GET', '/api/book'),
  changeBook: (acts) => request('POST', '/api/book', { acts }),
  /** The person's own video of a movement and a picture of it. Both are sent before the movement itself is saved. */
  async saveMoveFile(mid, kind, blob) {
    const res = await fetch(`/api/moves/${id(mid)}/${kind}`, { method: 'PUT', headers: { 'X-App': '1', 'Content-Type': kind === 'picture' ? 'image/jpeg' : blob.type || 'video/mp4' }, body: blob });
    if (!res.ok) throw Object.assign(new Error(t((await res.json().catch(() => ({}))).error?.message ?? '영상을 저장하지 못했어요.')), { status: res.status });
  },
  moveFile: (mid, kind) => `/api/moves/${id(mid)}/${kind}`,
  exportUrl: (params) => '/api/export' + query(params),
  wipe: () => request('POST', '/api/wipe', { confirm: '모두 삭제' }),
  wipeVideo: () => request('POST', '/api/wipe', { confirm: '영상 삭제' }),
  openDataDir: () => request('POST', '/api/open-data-dir', {}),
  /** An address in the person's own browser; the server lets only the addresses on its list through. */
  openLink: (url) => request('POST', '/api/open', { url }),
  phone: {
    info: () => request('GET', '/api/phone'), on: () => request('POST', '/api/phone/on', {}), off: () => request('POST', '/api/phone/off', {}),
    forget: (device) => request('POST', '/api/phone/forget', { deviceId: device }), cmd: (cmd) => request('POST', '/api/phone/cmd', cmd),
  },
  models: {
    info: () => request('GET', '/api/models'), manifest: () => request('GET', '/api/models/manifest'),
    act: (what, body = {}) => request('POST', `/api/models/${what}`, body),
  },
};
