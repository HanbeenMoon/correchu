// Tables in SPEC.md that repeat what the code says. Rewrites them in place: node docs/make-tables.mjs
// tests/docs.test.mjs fails when SPEC.md and the code disagree. Korean cells are the app's own source strings.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { COACH_DEFAULTS, RULES, STOP_RULES } from '../shared/coach-rules.mjs';
import { METRICS } from '../shared/metric-defs.mjs';
import { RED_FLAGS } from '../shared/plan.mjs';
import { PROTOCOLS, protocolSeconds } from '../shared/protocols.mjs';

const table = (heads, rows) => [heads, heads.map(() => '---'), ...rows].map((r) => `| ${r.map((c) => String(c ?? '').replaceAll('|', '/')).join(' | ')} |`).join('\n');
const code = (s) => `\`${s}\``;
const WHEN = { up: 'rising', down: 'sitting down', moving: 'moving' };
/** Consecutive repeats of a step read as `name ×3`. */
const stepList = (steps) => {
  const count = new Map();
  for (const { id } of steps) count.set(id, (count.get(id) ?? 0) + 1);
  return [...count].map(([id, n]) => (n > 1 ? `${id} ×${n}` : id)).join(', ') || '–';
};
const minutes = (name) => Math.round((protocolSeconds(name, 'pre') + protocolSeconds(name, 'post')) / 60 * 10) / 10;

export const TABLES = {
  protocols: () => table(['Protocol', 'Minutes', 'Before', 'After'], Object.entries(PROTOCOLS).map(([id, p]) => [code(id), minutes(id), stepList(p.pre), stepList(p.post)])),
  metrics: () => {
    const groups = Map.groupBy(Object.entries(METRICS), ([, d]) => `${d.group} ${d.tier}`);
    return table(['Group', 'Tier', 'Metric (provisional smallest change)'], [...groups.values()].map((list) => [list[0][1].group, list[0][1].tier, list.map(([key, d]) => `${code(key)} ${d.mdc0}${d.unit}`).join(', ')]));
  },
  rules: () => table(['Rule', 'Watches', 'Least band', 'Dwell', 'Judged', 'Said above (+)', 'Said below (−)'],
    Object.entries(RULES).map(([id, r]) => [code(id), code(r.watch), `±${r.floor}${r.unit}${r.ref ? ` around ${r.ref}${r.unit}` : ''}`, `${r.dwell / 1000} s`, WHEN[r.phase] ?? 'always', r.plus?.say ?? '–', r.minus?.say ?? '–'])),
  limits: () => table(['Limit', 'Value'], [
    ['Same cue again after', `${COACH_DEFAULTS.ruleCooldown / 1000} s`], ['Between any two cues', `${COACH_DEFAULTS.gap / 1000} s`], ['Cues a minute, at most', COACH_DEFAULTS.perMinute],
    ['"Doing well", at most once in', `${COACH_DEFAULTS.praiseGap / 1000} s`], ['Counts as back inside at', `${COACH_DEFAULTS.hysteresis * 100}% of the band`], ['Coaching stops when the body is lost for', `${COACH_DEFAULTS.maxLostMs / 1000} s`],
    ['Movement is held if still out this long after its cue', `${COACH_DEFAULTS.holdAfter / 1000} s`], ['Held when the same cue returns in one set', `${COACH_DEFAULTS.holdTimes} times`],
    ['Set ends at hold number (`repeat` / `first` / `off`)', Object.values(STOP_RULES).map((s) => (Number.isFinite(s.perSet) ? s.perSet : 'never')).join(' / ')],
  ]),
  flags: () => table(['Sign', 'The person reports', 'The app says'], RED_FLAGS.map((f) => [code(f.id), f.text, f.now])),
};

const mark = (name) => [`<!-- table:${name} (docs/make-tables.mjs) -->`, `<!-- /table:${name} -->`];
export function fill(text) {
  for (const [name, make] of Object.entries(TABLES)) {
    const [open, close] = mark(name), a = text.indexOf(open), b = text.indexOf(close);
    if (a < 0 || b < a) throw new Error(`SPEC.md has no place for the table "${name}"`);
    text = `${text.slice(0, a + open.length)}\n${make()}\n${text.slice(b)}`;
  }
  return text;
}
export const specFile = new URL('../SPEC.md', import.meta.url);

if (process.argv[1] === fileURLToPath(import.meta.url)) await writeFile(specFile, fill(await readFile(specFile, 'utf8')));
