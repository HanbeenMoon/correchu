import { BRAND } from '../shared/brand.mjs';
import { csvColumns, exerciseRows, healthRows, metricsRows, reactionRows, scoreRows, toCsv } from '../shared/csv.mjs';
import { checkDate } from './store.mjs';
import { invalid } from './config.mjs';

export function range(params) {
  const from = params.has('from') ? checkDate(params.get('from')) : '';
  const to = params.has('to') ? checkDate(params.get('to')) : '9999-99-99';
  if (from > to) throw invalid();
  return doc => doc.date >= from && doc.date <= to;
}

function localDate() {
  const date = new Date();
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

const rowBuilders = { metrics: metricsRows, scores: scoreRows, exercises: exerciseRows, reactions: reactionRows, health: healthRows };

export async function makeExport(store, params) {
  const filter = range(params);
  const format = params.get('format');
  const table = params.get('table');
  if (format !== 'json' && (format !== 'csv' || !Object.hasOwn(rowBuilders, table))) throw invalid();
  const sessions = (await store.list('sessions')).documents.filter(filter);
  const reactions = (await store.list('reactions')).documents.filter(filter);
  if (format === 'csv') {
    const rows = rowBuilders[table](table === 'reactions' ? reactions : table === 'health' ? ((await store.health())?.days ?? []).filter(filter) : sessions);
    const columns = [...csvColumns[table]];
    if (table === 'reactions') {
      for (const key of new Set(rows.flatMap(Object.keys))) {
        if (!columns.includes(key)) columns.push(key);
      }
    }
    return {
      name: BRAND.id + '-' + localDate() + '-' + table + '.csv',
      contentType: 'text/csv; charset=utf-8',
      body: toCsv(columns, rows),
    };
  }

  const health = await store.health().catch(() => null); // a broken file does not hold the rest back
  const days = health?.days.filter(filter) ?? [];
  if (params.get('series') === '1') {
    for (const session of sessions) {
      for (const part of [...session.captures ?? [], ...session.exercises ?? []]) {
        if (part.series !== true) continue;
        try {
          part.series = await store.series(session.id, part.id);
        } catch (error) {
          if (error.status !== 404 && error.code !== 'invalid_file') throw error; // one damaged curve does not hold the rest back
        }
      }
    }
  }
  return {
    name: BRAND.id + '-' + localDate() + '.json',
    contentType: 'application/json; charset=utf-8',
    body: JSON.stringify({
      schema: 1, exportedAt: Date.now(), app: BRAND.id, sessions, reactions,
      config: await store.config().catch(() => null), // a damaged settings file must not keep the records in
      book: await store.book().catch(() => null),
      health: days.length ? { ...health, from: days[0].date, to: days.at(-1).date, days } : null,
    }),
  };
}
