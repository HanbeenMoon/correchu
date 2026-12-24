import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import { addDays } from '../../shared/days.mjs';
import { EXERCISES, suits } from '../../shared/exercises.mjs';
import { DEFAULT_GEAR, DEFAULT_LENGTH, askFirst } from '../../shared/plan.mjs';
import { checkPhoneVisit, phoneVisit } from '../../shared/summary.mjs';
import { todaysPlan } from '../../shared/today.mjs';
import { version } from '../config.mjs';

const daysBack = 100, daysAhead = 2, partSize = 7000;
const localDate = (ms = Date.now()) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };

/** The book from a day on, without what the camera has learned from somebody's body. */
function recentBook(book, from) {
  const kept = days => Object.fromEntries(Object.entries(days).filter(([key]) => key.split('|')[1] >= from || book.days[key]?.to >= from));
  return {
    ...book, moves: book.moves.map(move => ({ ...move, learned: null })), rules: book.rules.filter(rule => rule.until === null || rule.until >= from),
    once: book.once.filter(once => once.date >= from), days: kept(book.days), marks: kept(book.marks),
  };
}

/**
 * What the phone keeps, so that it is of use without the Mac: the person's own book, which days had a visit and with which movements, both since `from`, and what the
 * app would choose for today and the next two days, and from which movements (`can`), so that a phone away for longer stays within them. A day can be an easy one or one
 * of rest; why is not told. Never what was measured, what hurt, or an answer about the body.
 */
export async function phoneNews(store, today = localDate()) {
  const [config, book, sessions, reactions] = await Promise.all([store.config(), store.book(), store.list('sessions'), store.list('reactions')]);
  const off = config.exercisesOff ?? [], has = config.gear ?? DEFAULT_GEAR, can = EXERCISES.filter(e => !off.includes(e.id) && suits(e, config.safety?.flags) && e.level <= (config.level ?? 1) && e.gear.every(g => has.includes(g))).map(e => e.id);
  const from = addDays(today, -daysBack), first = askFirst(config);
  return {
    v: 1, today, from, nick: typeof config.nick === 'string' ? config.nick.slice(0, 40) : '', book: recentBook(book, from), can, length: Number(config.length ?? DEFAULT_LENGTH),
    visits: sessions.documents.filter(s => s.date >= from).map(({ id, date, kind, startedAt, endedAt, plan, summary }) => ({
      id, date, kind, startedAt, endedAt, ...(plan ? { plan } : {}),
      summary: { ...(summary?.ended ? { ended: true } : {}), exercises: (summary?.exercises ?? []).map(({ exerciseId, name, durationMs, stopped }) => ({ exerciseId, ...(name ? { name } : {}), durationMs, ...(stopped ? { stopped } : {}) })) },
    })),
    auto: Array.from({ length: daysAhead + 1 }, (_, i) => {
      const date = addDays(today, i), { plan } = todaysPlan({ date, sessions: sessions.documents, reactions: reactions.documents, config });
      return { date, level: first ? 'ask' : plan.load.level === 'stop' ? 'rest' : plan.load.level, items: first ? [] : plan.exercises.map(({ id, sets }) => ({ id, sets })) };
    }),
  };
}

/** Hands the phone its news and takes over what was done or changed on it. Messages: docs/CONTRACTS.md, "Phone link". */
/** who(): the id of the phone that is connected. */
export function createSync({ store, changeBook, send, connected, who = () => '', home = () => [], onVisit = () => {}, pause = 400 }) {
  let told = null, met = 0, timer, work = Promise.resolve(), closed = false;
  const queue = job => work = work.then(() => closed ? undefined : job()).catch(() => {});
  /** The way to the phone is narrow: what does not fit now waits a moment. */
  async function push(message) {
    for (let tries = 0; !send(message); tries++) {
      if (tries > 100 || closed || !connected()) return false;
      await delay(50);
    }
    return true;
  }
  /** asked: the phone wants to hear it also when nothing is new. */
  async function tell(asked = false) {
    if (!connected()) return;
    const text = JSON.stringify(await phoneNews(store)), id = createHash('sha256').update(text).digest('base64url').slice(0, 16);
    if (id === told) {
      if (asked) await push({ type: 'fresh', id });
      return;
    }
    const parts = gzipSync(text).toString('base64').match(new RegExp(`.{1,${partSize}}`, 'g'));
    for (const [part, data] of parts.entries()) if (!await push({ type: 'news', id, part, of: parts.length, data })) return;
    told = id;
  }
  /** From before everything was deleted here. A phone that has never been told anything brings its own: no deletion before that was meant for it. */
  const deleted = at => store.wipedAt() !== null && at <= store.wipedAt() && store.wipedAt() >= met;
  const answers = {
    async want({ have, at }) {
      const known = Number.isFinite(at);
      met = known ? 0 : Date.now();
      told = have || null;
      await push({ type: 'home', addrs: home() });
      if (known && deleted(at)) {
        told = null;
        await push({ type: 'clear', at: store.wipedAt() });
      }
      await tell(true);
    },
    /** `left`: how many of the changes stay as they are here (server/store.mjs). No answer when the Mac could not write: the phone tries again later. */
    async do({ id, at, acts }, phone) {
      let ok = Number.isFinite(at) && Array.isArray(acts) && acts.length <= 100, left = 0;
      const gone = ok && deleted(at);
      if (ok && !gone) try { ({ left } = await changeBook(acts, { at, id: phone })); } catch (error) { ok = error.status >= 500 ? null : false; }
      if (ok !== null) await push({ type: 'did', id, ok, left, gone });
    },
    async visit({ id, visit }) {
      let ok = checkPhoneVisit(visit), gone = ok && deleted(visit.startedAt);
      if (ok && !gone) try {
        await store.put('sessions', visit.id, phoneVisit(visit, version), { fromPhone: true });
        onVisit(visit.id);
      } catch (error) {
        gone = error.status === 410;
        ok = gone || (error.status >= 500 ? null : false);
      }
      if (ok !== null) await push({ type: 'did', id, ok, left: 0, gone });
      changed();
    },
  };
  function changed() {
    clearTimeout(timer);
    if (!closed) timer = setTimeout(() => void queue(tell), pause).unref();
  }
  return {
    types: Object.keys(answers),
    handle(message) {
      const phone = who() || 'phone'; // as long as it is there
      return queue(() => answers[message.type](message, phone));
    },
    changed,
    /** Everything was deleted here, so nothing stays there. */
    wiped() { void queue(async () => { told = null; await push({ type: 'clear', at: store.wipedAt() }); await tell(); }); },
    settled: () => work,
    /** Resolves when what the phone had already sent is written: the records are let go only then. */
    close() { closed = true; clearTimeout(timer); return work; },
  };
}
