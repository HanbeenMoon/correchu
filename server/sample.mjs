// The app with the records of an invented person, in a folder that is thrown away: for looking around, for films and for pictures. Whether the
// page may play its demo is said by the server alone (sample in /api/state), so no address and no setting can bring the real app into it.
import { weekday } from '../shared/calendar.mjs';
import { newMove } from '../shared/book.mjs';
import { t } from '../shared/i18n.mjs';
import { addDays } from '../shared/plan.mjs';
import { appOrigin, createApp, failure } from './app.mjs';
import { ApiError } from './config.mjs';
import { modelRoutes } from './models/routes.mjs';
import { phoneRoutes } from './phone/routes.mjs';
import { createTalk } from './talk/talk.mjs';

const localDay = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const sampleConfig = (day = localDay()) => ({ welcomed: true, heightCm: 175, length: 15, level: 1, levelAsked: addDays(day, -2), measure: 'glance', care: ['neck', 'back', 'hip'], gear: ['chair', 'towel', 'cushion', 'band'], safety: { at: '2026-01-01T00:00:00.000Z', flags: [], asked: false } });

/** What happened and what is planned, counted from today, so that it looks the same on every day: today the app's own plan. film: { type, bytes } of the
 * person's own movement; without it an exercise of the app stands in its place, and the demo brings the film in. */
export function samplePerson({ day = localDay(), film = null } = {}) {
  const on = (n) => ((weekday(day) - 1 + n) % 7) + 1, WAKE = [on(1), on(3), on(6)], BACK = [on(2), on(4)], first = film ? 'my_example1' : 'arm_raise';
  return {
    /** Three weeks of an invented person who trains most days and stands a little straighter at the end. */
    async records(put) {
      for (const n of [21, 20, 18, 17, 15, 14, 12, 10, 9, 7, 6, 4, 3, 2, 1]) {
        const date = addDays(day, -n), w = weekday(date), at = Date.parse(`${date}T${WAKE.includes(w) ? '07:30' : BACK.includes(w) ? '21:00' : '08:00'}:00`), k = n / 21, jitter = Math.sin(n * 2.3) * .25;
        const v = { pelvis_shift: .6 + 1.4 * k + jitter, trunk_shift: -.5 - 1.1 * k - jitter, head_shift: .4 + .7 * k, shoulder_tilt: -.7 - 1.1 * k + jitter * .5, pelvis_tilt: .5 + .8 * k };
        const at0 = (d) => Object.fromEntries(Object.entries(v).map(([id, x]) => [id, { v: x + Math.sign(x) * d, q: 'ok' }]));
        const take = (phase, i, d) => ({ id: `c0${i}`, stepId: 'static_front', phase, repeat: 1, view: 'front', source: 'main', startedAt: at + i * 1000, metrics: Object.fromEntries(Object.entries(at0(d)).map(([id, x]) => [id, { ...x, sd: .2, n: 80 }])) });
        const [rule, routine, moves] = WAKE.includes(w) ? ['p_example1', 'r_example1', [first, 'neck_turn', 'trunk_turn']] : BACK.includes(w) ? ['p_example2', 'r_example2', ['bird_dog', 'open_book', 'breath_lying']] : w === weekday(day) ? ['p_example3', 'auto', ['box_squat', 'one_leg', 'open_book']] : [null, null, ['tall_stand', 'one_leg']]; // see calendar()
        const done = moves.map((exerciseId) => ({ exerciseId, ...(exerciseId.startsWith('my_') && { name: t`만세 스트레칭` }), side: 'none', durationMs: 60000, cues: 0, holds: 0, cut: 0, inBandPct: 88, pain: null, stopped: false, reason: '', tracked: true, usual: {} }));
        await put(`/api/sessions/example-${date}`, { schema: 1, id: `example-${date}`, kind: 'daily', protocol: 'glance', date, startedAt: at, endedAt: at + 900000, tz: 'Asia/Seoul', env: { place: '' }, ...(rule && { plan: { key: `${rule}|${date}`, routine } }), scores: { pre: { pain: 3, places: ['neck'] }, post: { pain: 2, places: [] } },
          captures: [take('pre', 1, .6), take('post', 2, 0)], exercises: done.map((x, i) => ({ ...x, id: `e0${i + 1}`, startedAt: at + i * 70000, sets: 1, reps: 0, cues: [], holds: [], rules: [], series: false })), events: [], notes: '',
          summary: { metrics: { pre: at0(.6), post: at0(0), single: {} }, repeats: {}, scores: { pre: { pain: 3 }, post: { pain: 2 } }, exercises: done, flags: [], durationMin: 15 } });
      }
      await put(`/api/reactions/${day}`, { schema: 1, date: day, forSession: `example-${addDays(day, -1)}`, at: new Date().toISOString(), worse: 'same', numb: false, weak: false });
    },
    /** Two routines on days of their own, the app's plan today, and next week one day moved and one left out. The past is what the records above say. */
    async calendar(change) {
      const start = addDays(day, -21), next = (days) => [1, 2, 3, 4, 5, 6, 7].map((n) => addDays(day, n)).find((d) => days.includes(weekday(d)));
      if (film) await change({ do: 'move', move: newMove({ id: 'my_example1', name: t`만세 스트레칭`, place: 'stand', does: 'time', sec: 40, source: { kind: 'file', ...film } }) });
      await change({ do: 'routine', routine: { id: 'r_example1', name: t`어깨 깨우기`, color: 3, items: [{ id: first }, { id: 'neck_turn' }, { id: 'trunk_turn' }] } }, { do: 'routine', routine: { id: 'r_example2', name: t`등 펴기`, color: 0, items: [{ id: 'bird_dog' }, { id: 'open_book' }, { id: 'breath_lying' }] } },
        { do: 'rule', rule: { id: 'p_example1', routine: 'r_example1', start, until: null, days: [...WAKE].sort(), time: '07:30', cue: t`커피 내리고 나서` } }, { do: 'rule', rule: { id: 'p_example2', routine: 'r_example2', start, until: null, days: [...BACK].sort(), time: '21:00', cue: '' } }, { do: 'rule', rule: { id: 'p_example3', routine: 'auto', start, until: null, days: [weekday(day)], time: '08:00', cue: '' } });
      await change({ do: 'day', key: `p_example2|${next(BACK)}`, day: { to: addDays(next(BACK), 3) } }, { do: 'day', key: `p_example1|${next(WAKE)}`, day: { skip: true } });
    },
  };
}

/** No phone and no model: the pages about them say so, questions get the answers written in the app, and nothing here opens a port or loads a file. */
async function sampleServices({ dataDir, emit, store }) {
  const info = () => ({ state: 'off', device: null, known: [], mode: null, url: null, expiresAt: null, addresses: 0, error: 'sample' });
  const runner = { info: () => ({ state: 'off', pack: null, progress: 0, error: null }), complete: async () => null, close: async () => {} };
  return {
    link: { info, on: info, off: info, forget: info, send: () => false }, phoneRoutes, talk: await createTalk({ dataDir, emit, store, runner }),
    modelRoutes(_models, talk) {
      const answers = modelRoutes(null, talk);
      return (request, url) => url.pathname.startsWith('/api/models') ? failure(new ApiError(404, 'sample', '샘플에서는 모델을 받지 않아요.')) : answers(request, url);
    },
  };
}

/** Like createApp, but filled with the person above. dataDir has to be a new folder; whoever made it takes it away. */
export async function createSample({ lang = 'ko', ...options }) {
  const app = await createApp({ ...options, createServices: sampleServices, sample: true });
  try {
    const send = async (method, path, body) => { const r = await app.fetch(new Request(appOrigin + path, { method, headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) })); if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); };
    const person = samplePerson(); await send('PUT', '/api/config', { ...sampleConfig(), lang }); // first, since it sets the language of what follows
    await person.records((path, body) => send('PUT', path, body)); await person.calendar((...acts) => send('POST', '/api/book', { acts })); return app;
  } catch (error) { await app.close(); throw error; }
}
