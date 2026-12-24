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

/**
 * What the phone keeps, so that it is of use without the Mac: the person's own book, which days had a visit and with which movements, and what the app would
 * choose for today and the next two days, and from which movements (`can`), so that a phone away for longer stays within them. Never what was measured,
 * what hurt, or an answer about the body.
 */
export async function phoneNews(store, today = localDate()) {
  const [config, book, sessions, reactions] = await Promise.all([store.config(), store.book(), store.list('sessions'), store.list('reactions')]);
  const off = config.exercisesOff ?? [], has = config.gear ?? DEFAULT_GEAR, can = EXERCISES.filter(e => !off.includes(e.id) && suits(e, config.safety?.flags) && e.level <= (config.level ?? 1) && e.gear.every(g => has.includes(g))).map(e => e.id);
  const from = addDays(today, -daysBack), first = askFirst(config);
  return {
    v: 1, today, nick: typeof config.nick === 'string' ? config.nick.slice(0, 40) : '', book, can, length: Number(config.length ?? DEFAULT_LENGTH),
    visits: sessions.documents.filter(s => s.date >= from).map(({ id, date, kind, startedAt, endedAt, plan, summary }) => ({
      id, date, kind, startedAt, endedAt, ...(plan ? { plan } : {}),
      summary: { ...(summary?.ended ? { ended: true } : {}), exercises: (summary?.exercises ?? []).map(({ exerciseId, name, durationMs, stopped }) => ({ exerciseId, ...(name ? { name } : {}), durationMs, ...(stopped ? { stopped } : {}) })) },
    })),
    auto: Array.from({ length: daysAhead + 1 }, (_, i) => {
      const date = addDays(today, i), { plan } = todaysPlan({ date, sessions: sessions.documents, reactions: reactions.documents, config });
      return { date, level: first ? 'ask' : plan.load.level, why: plan.load.why.slice(0, 1), items: first ? [] : plan.exercises.map(({ id, sets }) => ({ id, sets })) };
    }),
  };
}

/** Hands the phone its news and takes over what was done or changed on it. Messages: docs/CONTRACTS.md, "Phone link". */
export function createSync({ store, changeBook, send, connected, home = () => [], onVisit = () => {}, pause = 400 }) {
  let told = null, timer, work = Promise.resolve(), closed = false;
  const queue = job => work = work.then(() => closed ? undefined : job()).catch(() => {});
  /** The way to the phone is narrow: what does not fit now waits a moment. */
  async function push(message) {
    for (let tries = 0; !send(message); tries++) {
      if (tries > 100 || closed || !connected()) return false;
      await delay(50);
    }
    return true;
  }
  async function tell() {
    if (!connected()) return;
    const text = JSON.stringify(await phoneNews(store)), id = createHash('sha256').update(text).digest('base64url').slice(0, 16);
    if (id === told) return;
    const parts = gzipSync(text).toString('base64').match(new RegExp(`.{1,${partSize}}`, 'g'));
    for (const [part, data] of parts.entries()) if (!await push({ type: 'news', id, part, of: parts.length, data })) return;
    told = id;
  }
  const answers = {
    async want({ have }) {
      told = have || null;
      await push({ type: 'home', addrs: home() });
      if (told !== null) await push({ type: 'fresh', id: told });
      await tell();
    },
    async do({ id, at, acts }) {
      let ok = true;
      if (!store.wipedSince(at)) try { await changeBook(acts); } catch (error) { ok = error.status >= 500 ? null : false; }
      if (ok !== null) await push({ type: 'did', id, ok }); // when the Mac could not write, the phone tries again later
    },
    async visit({ id, visit }) {
      let ok = checkPhoneVisit(visit);
      if (ok) try { await store.put('sessions', visit.id, phoneVisit(visit, version)); onVisit(visit.id); } catch (error) { ok = error.status === 410 ? true : error.status >= 500 ? null : false; }
      if (ok !== null) await push({ type: 'did', id, ok });
      changed();
    },
  };
  function changed() {
    clearTimeout(timer);
    if (!closed) timer = setTimeout(() => void queue(tell), pause).unref();
  }
  return {
    types: Object.keys(answers),
    handle: message => queue(() => answers[message.type](message)),
    changed,
    /** Everything was deleted here, so nothing stays there. */
    wiped() { void queue(async () => { told = null; await push({ type: 'clear' }); await tell(); }); },
    settled: () => work,
    /** Resolves when what the phone had already sent is written: the records are let go only then. */
    close() { closed = true; clearTimeout(timer); return work; },
  };
}
