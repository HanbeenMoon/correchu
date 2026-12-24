// What the phone keeps for itself: the book, the days, and what is still to be handed to the Mac. Without the Mac it works on this copy.
import { change, checkBook, emptyBook } from '../shared/book.mjs';
import { EXERCISES, GEAR } from '../shared/exercises.mjs';
import { loadToday, recordsFor } from '../shared/plan.mjs';
import { phoneVisit } from '../shared/summary.mjs';
import { todaysPlan } from '../shared/today.mjs';

const MOST_WAITING = 400, MOST_PARTS = 400;
const WEIGHT = { normal: 0, light: 1, rest: 2, stop: 3, ask: 4 };
/** The movements the Mac would choose from, as settings: taken out, too hard, without the things for it or not good for this person never comes up here either. */
const limits = (news) => (Array.isArray(news?.can) ? { exercisesOff: EXERCISES.filter((e) => !news.can.includes(e.id)).map((e) => e.id), gear: Object.keys(GEAR), level: 9, levelAsked: '9999-01-01', length: news.length } : {});
const blank = () => ({ news: null, id: null, at: null, out: [] });
const slim = (visit) => { const { summary, ...s } = phoneVisit(visit); return { id: s.id, date: s.date, kind: s.kind, startedAt: s.startedAt, endedAt: s.endedAt, ...(s.plan ? { plan: s.plan } : {}), summary }; };
async function unpack(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)), text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const news = JSON.parse(text); if (news?.v !== 1 || !checkBook(news.book) || !Array.isArray(news.visits) || !Array.isArray(news.auto)) throw new Error('news'); return news;
}

/**
 * send(message): false when the Mac did not get it. changed(): something on the screen may be different now. store: { load(key), save(key, value), drop(key) }, promises.
 * What was changed here counts at once and waits in `out` until the Mac has said that it has it. cleared(at): everything up to then was deleted on the Mac.
 * stayed(): the Mac kept something as it is there, because it was changed there too.
 */
export function createNotebook({ send, changed = () => {}, cleared = () => {}, stayed = () => {}, store, now = Date.now }) {
  let state = blank(), online = false, parts = null, ids = 0, saving = Promise.resolve(), hearing = Promise.resolve(), book = emptyBook(), visits = []; const refused = new Set();
  const keep = () => { const copy = structuredClone(state); saving = saving.then(() => store.save('notebook', copy)).catch(() => {}); };
  function reckon() {
    book = state.news?.book ?? emptyBook(); const mine = [];
    for (const x of state.out) if (x.acts) for (const act of x.acts) book = change(book, act) ?? book; else mine.push(slim(x.visit));
    visits = [...(state.news?.visits ?? []).filter((s) => !mine.some((m) => m.id === s.id)), ...mine].sort((a, b) => a.startedAt - b.startedAt); changed();
  }
  const pass = (x) => online && send(x.acts ? { type: 'do', id: x.id, at: x.at, acts: x.acts } : { type: 'visit', id: x.id, visit: x.visit });
  function add(item) { state.out.push({ id: `${now().toString(36)}-${++ids}`, at: now(), ...item }); pass(state.out.at(-1)); keep(); reckon(); return true; }
  const ready = store.load('notebook').then((kept) => { if (kept && Array.isArray(kept.out)) { state = { ...blank(), ...kept, out: [...kept.out, ...state.out] }; if (state.news && !checkBook(state.news.book)) state = { ...blank(), out: state.out }; } }).catch(() => {}).then(reckon);

  const heard = {
    async news({ id, part, of, data }) {
      if (typeof data !== 'string' || !Number.isInteger(of) || of < 1 || of > MOST_PARTS || !Number.isInteger(part) || part < 0 || part >= of) return;
      if (parts?.id !== id || parts.list.length !== of) parts = { id, list: Array(of).fill(null) };
      parts.list[part] = data; if (parts.list.includes(null)) return;
      const whole = parts.list.join(''); parts = null;
      const news = await unpack(whole); state = { ...state, news, id, at: now() }; keep(); reckon();
    },
    fresh({ id }) { if (id === state.id) { state.at = now(); keep(); changed(); } },
    /** ok: the Mac has it. A visit it does not take is never dropped: it is offered again the next time the two meet. left, gone: the Mac has it otherwise, or has deleted it; its news say how it is. */
    did({ id, ok, left, gone }) {
      const x = state.out.find((o) => o.id === id); if (!x) return; if (x.visit && !ok) { refused.add(id); return; }
      state.out = state.out.filter((o) => o !== x);
      if (state.news && ok && !left && !gone) { // until the next news it counts as told
        if (x.visit) state.news.visits = [...state.news.visits.filter((s) => s.id !== x.visit.id), slim(x.visit)]; else for (const act of x.acts) state.news.book = change(state.news.book, act) ?? state.news.book;
      }
      keep(); reckon(); if (left) stayed();
    },
    /** What was made after the deletion stays, and waits for the Mac. */
    clear({ at }) { state = { ...blank(), out: state.out.filter((x) => (x.visit ? x.visit.startedAt : x.at) > (at ?? Infinity)) }; parts = null; keep(); cleared(at ?? Infinity); reckon(); },
  };

  return {
    ready,
    get book() { return book; }, get visits() { return visits; }, get nick() { return state.news?.nick ?? ''; },
    /** When the Mac last told how things stand, or null: this phone has never been with one. */
    get at() { return state.at; },
    /** The first day the Mac has told about, or null. It keeps older ones. */
    get from() { return state.news?.from ?? null; },
    get waiting() { return state.out.length; },
    /**
     * What the app would choose for a day: { level: 'normal' | 'light' | 'rest' | 'stop' | 'ask', why: [], items: [{ id, sets }] }. pre: the pain told just now, 0 to 10.
     * why is empty when the Mac has chosen: the reasons stay there. It knows more, so its choice counts while it is still for this day, nothing has been done since, and nothing told on the phone asks for less.
     */
    auto(date, pre = null) {
      const told = state.news?.auto.find((a) => a.date === date), done = visits.some((v) => v.date < date && v.startedAt > (state.at ?? 0)), felt = pre === null ? null : { pain: pre, places: [] };
      if (state.news?.auto.some((a) => a.level === 'ask')) return { date, level: 'ask', why: [], items: [] };
      if (told && !done && WEIGHT[loadToday({ pre: felt, ...recordsFor(visits, date) }).level] <= WEIGHT[told.level]) return { ...told, why: [] };
      const { plan } = todaysPlan({ date, sessions: visits, reactions: [], config: limits(state.news), pre: felt }); return { date, level: plan.load.level, why: plan.load.why.slice(0, 1), items: plan.exercises.map(({ id, sets }) => ({ id, sets })) };
    },
    /** Changes to the book (shared/book.mjs). False when they make no sense. */
    act(...acts) { let next = book; for (const act of acts) { next = change(next, act); if (!next) return false; } if (state.out.length >= MOST_WAITING) return false; return add({ acts }); },
    /** A visit that was done with the phone alone, see checkPhoneVisit in shared/summary.mjs. */
    visit(visit) { return add({ visit }); },
    /** The link is there: ask for the news and hand over what waits. */
    connected() { online = true; refused.clear(); send({ type: 'want', have: state.id ?? '', at: state.at }); for (const x of state.out) if (!pass(x)) break; },
    /** Again from time to time: something may have been too much at once. */
    retry() { if (online) for (const x of state.out) if (!refused.has(x.id) && !pass(x)) break; },
    gone() { online = false; parts = null; },
    /** True when the message was for the notebook. One after the other: unpacking the news takes a moment, and what comes after them must not be overtaken. */
    message(m) { if (!Object.hasOwn(heard, m.type)) return false; hearing = hearing.then(() => heard[m.type](m)).catch(() => { parts = null; }); return true; },
    /** The Mac does not know this phone any more. */
    forget() { state = blank(); parts = null; keep(); reckon(); },
    settled: () => hearing.then(() => saving),
  };
}
