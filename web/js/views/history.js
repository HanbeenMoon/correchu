// Every number, for who wants them: one value large at a time, and the plumb line, the feelings and the days.
import { EXERCISE } from '../../../shared/exercises.mjs';
import { t } from '../../../shared/i18n.mjs';
import { STEADY_DAYS, compareToBaseline, dayValue, placeChange, sessionName } from '../../../shared/insight.mjs';
import { GOAL, goalHistory } from '../../../shared/goals.mjs';
import { METRICS, REACTION_KEYS, SCORES, TIER_TEXT, metricLabel } from '../../../shared/metric-defs.mjs';
import { addDays, brokenOff } from '../../../shared/plan.mjs';
import { classifyChange, mean, metricValue, personalError, prePostEffect } from '../../../shared/stats.mjs';
import { chart, dateTime, picker, plumbChart, sized, why } from '../charts.js';
import { el, shortDay } from '../lib.js';
import { failed, standIn } from '../parts.js';

const RANGES = [14, 30, 90, 0];
const TABS = [['values', '값'], ['plumb', '수직선'], ['feel', '느낌'], ['days', '날짜']];
const PHASES = [['pre', '운동 전', 'ring', -3], ['post', '운동 후', 'solid', 3], ['single', '단독', 'solid', 0]];

function point(session, phase, key) {
  const v = metricValue(session, phase, key);
  return v == null ? null : { v, q: session.summary.metrics[phase][key].q };
}
const dayPoint = (session, key) => point(session, 'pre', key) ?? point(session, 'single', key);

/** The days a value is held against: the first three baseline days, else the first day before the latest one. */
function reference(sessions, latest) {
  const earlier = sessions.filter(({ date }) => date < latest.date), baseline = earlier.filter(({ kind }) => kind === 'baseline');
  const source = baseline.length ? baseline : earlier, dates = [...new Set(source.map(({ date }) => date))].slice(0, baseline.length ? 3 : 1);
  return source.filter(({ date }) => dates.includes(date));
}
const referenceValue = (baseline, read) => mean([...new Set(baseline.map(({ date }) => date))].map((date) => mean(baseline.filter((x) => x.date === date).map(read))));

function measurements(sessions, shown) {
  return Object.keys(METRICS).sort((a, b) => METRICS[a].tier.localeCompare(METRICS[b].tier)).flatMap((key) => {
    const rows = shown.map((s) => ({ date: s.date, pre: point(s, 'pre', key), post: point(s, 'post', key), single: point(s, 'single', key) })).filter((r) => r.pre || r.post || r.single);
    if (!rows.length) return [];
    const last = rows.at(-1), current = last.pre ?? last.single ?? last.post;
    const sound = (s) => { const x = dayPoint(s, key); return Boolean(x) && x.q !== 'low'; }; // the first days that have this value, not the first days
    const base = referenceValue(reference(sessions.filter(sound), last), (s) => dayPoint(s, key).v);
    const error = personalError(sessions, key), low = current.q === 'low';
    const verdict = low || METRICS[key].tier === 'C' || base == null ? null : classifyChange(current.v - base, error.mdc);
    return [{ key, rows, current, base, error, verdict, low }];
  });
}
const changed = (x) => x.verdict === 'more' || x.verdict === 'less';

function plumbLevels(sessions, shown) {
  const path = [['발', null], ['골반', 'pelvis_shift'], ['어깨', 'trunk_shift'], ['머리', 'head_shift']];
  const latest = shown.findLast((s) => path.some(([, key]) => key && dayPoint(s, key)));
  if (!latest) return null;
  const whole = (s) => path.every(([, key]) => { const x = key && dayPoint(s, key); return !key || (x && x.q !== 'low'); });
  const baseline = reference(sessions.filter(whole), latest), keys = [];
  const levels = path.map(([name, key]) => {
    if (key) keys.push(key);
    const together = (s, allowLow) => {
      const found = keys.map((id) => dayPoint(s, id));
      return found.some((x) => !x || (!allowLow && x.q === 'low')) ? null : found.reduce((sum, x) => sum + x.v, 0);
    };
    return { name: t(name), base: referenceValue(baseline, (s) => together(s, false)), latest: together(latest, true), mdc: Math.hypot(...keys.map((id) => personalError(sessions, id).mdc)), low: keys.some((id) => dayPoint(latest, id)?.q === 'low') };
  }).reverse();
  return { date: latest.date, levels };
}

function valueDetail(x, sessions, shown, asTable, goalWeight) {
  const { key, rows, error, current } = x, d = METRICS[key], unit = t(d.unit);
  const points = [], joins = []; let start;
  const usual = d.tier !== 'C' && new Set(sessions.filter((s) => dayValue(s, key) !== null).map((s) => s.date)).size > 3 ? compareToBaseline(sessions, key) : null; // from the fourth day on, as in 내 몸
  for (const row of rows) {
    const from = points.length, pair = row.pre && row.post;
    for (const [phase, name, kind, dx] of PHASES) {
      const p = row[phase]; if (!p) continue;
      const [value, side] = sized(key, p.v); if (p === current) start = points.length; // the list beside it shows this one
      points.push({ date: row.date, y: p.v, kind: p.q === 'low' ? 'ring' : kind, dx: pair ? dx : 0, value, note: [side, shortDay(row.date), t(name), p.q === 'low' ? t`잘 안 잡힘` : ''].filter(Boolean).join(' · ') });
    }
    if (pair) joins.push([from, from + 1]);
  }
  const verdict = d.tier === 'C' ? t`방향만 보는 값이에요` : x.low ? t`이번엔 잘 안 잡혔어요` : x.verdict == null ? t`아직 비교 전이에요` : changed(x) ? t`처음보다 달라졌어요` : t`처음과 비슷해요`;
  const effects = prePostEffect(shown, key, sessions).effects.filter((e) => !e.low);
  const [before, after] = ['pre', 'post'].map((phase) => (effects.length ? sized(key, mean(effects.map((e) => e[phase]))) : null));
  const both = effects.length ? t`운동 전후 평균 ${before.reverse().join(' ')} → ${before[0] === after[1] ? after[0] : after.reverse().join(' ')}` : '';
  const goal = key === 'weight' && Number.isFinite(goalWeight) ? t`목표까지 ${Math.abs(current.v - goalWeight).toFixed(1)}kg` : '';
  // A cell has no room for the side in words: an arrow stands for it, and the line above the table says which.
  const cell = (v) => { const [size, side] = sized(key, v); return `${d.plus && side === t(d.plus) ? '↑ ' : d.minus && side === t(d.minus) ? '↓ ' : ''}${size}`; };
  const table = () => el('div', {}, d.signed ? el('p.dt-key', { text: `↑ ${t(d.plus ?? '')}   ↓ ${t(d.minus ?? '')}` }) : null,
    el('table.dt-table', {}, el('thead', {}, el('tr', {}, [t`날짜`, ...PHASES.map(([, name]) => t(name))].map((text) => el('th', { scope: 'col', text })))),
      el('tbody', {}, [...rows].reverse().map((row) => el('tr', {}, el('th', { scope: 'row', text: shortDay(row.date) }), PHASES.map(([phase]) => el('td', { text: row[phase] ? cell(row[phase].v) : '–' })))))));
  return [
    el('div.dt-title', {}, el('h2', { text: t(metricLabel(key)) }), el('button.chip', { type: 'button', 'data-table': true, 'aria-pressed': String(asTable) }, t`표`)),
    el('p.dt-say', { text: [verdict, goal].filter(Boolean).join(' · ') }),
    asTable ? table() : chart({ name: t(metricLabel(key)), points, joins, start, unit, top: d.signed ? t(d.plus ?? '') : '', bottom: d.signed ? t(d.minus ?? '') : '', band: usual ? [usual.base - usual.mdc, usual.base + usual.mdc] : null }),
    asTable || !(rows.some((r) => r.pre) && rows.some((r) => r.post)) ? null : el('p.dt-key', {}, el('span.dt-ringmark', { text: t`운동 전` }), el('span.dt-solidmark', { text: t`운동 후` })),
    both ? el('p.dt-say', { text: both }) : null,
    why(t(d.how), d.caution ? t(d.caution) : '', !usual ? '' : error.source === 'personal' ? t`띠는 이어서 잰 날들 사이에 흔들린 폭이에요.` : t`띠는 임시 폭이에요. 열흘쯤 이어서 재면 내 값으로 바뀌어요.`, t(TIER_TEXT[d.tier])),
  ].filter(Boolean);
}

function feelings(all, shown, reactions, from, goals) {
  const ids = new Set(shown.map(({ id }) => id));
  const next = reactions.filter((r) => ids.has(r.forSession) || (!r.forSession && (!from || r.date >= from)));
  const lanes = REACTION_KEYS.map((key) => ({ key, points: [
    ...shown.flatMap(({ date, summary }) => [['pre', t`운동 전`, 'ring', -2], ['post', t`운동 후`, 'solid', 2]].map(([phase, name, kind, dx]) => ({ date, name, kind, dx, y: summary?.scores?.[phase]?.[key] }))),
    ...next.map((r) => ({ date: r.date, name: t`다음 날`, kind: 'small', y: r[key] })),
  ].filter((p) => Number.isFinite(p.y) && Number.isFinite(dateTime(p.date))).sort((a, b) => a.date.localeCompare(b.date)) })).filter((x) => x.points.length);
  const dates = lanes.flatMap((x) => x.points.map((p) => p.date)).sort();
  const signs = next.filter((r) => r.numb || r.weak).map((r) => `${shortDay(r.date)} ${[r.numb && t`저림`, r.weak && t`힘 빠짐`].filter(Boolean).join(' · ')}`);
  const wanted = goalHistory(all, goals).filter((g) => g.last);
  return [
    lanes.length ? el('div.nums-lanes', {}, lanes.map(({ key, points }) => el('section', {}, el('h2', { text: t(SCORES[key].label) }),
      chart({ name: t(SCORES[key].label), height: 150, range: [0, 5, 10], from: dates[0], to: dates.at(-1), points: points.map((p) => ({ ...p, value: t`${p.y}점`, note: `${shortDay(p.date)} · ${p.name}` })) })))) : null,
    lanes.length ? el('p.dt-key', {}, el('span.dt-ringmark', { text: t`운동 전` }), el('span.dt-solidmark', { text: t`운동 후` }), lanes.some((x) => x.points.some((p) => p.kind === 'small')) ? el('span.dt-smallmark', { text: t`다음 날` }) : null) : null,
    wanted.length ? el('section', {}, el('h2', { text: t`되찾고 싶은 동작` }), el('dl.dt-values', {}, wanted.map((g) => el('div', { title: `0 ${t(GOAL.low)}, 10 ${t(GOAL.high)}` }, el('dt', { text: g.text }), el('dd', { text: g.points.length > 1 ? t`${g.first.v}점 → ${g.last.v}점` : t`${g.last.v}점` }))))) : null,
    signs.length ? el('p.dt-say', { text: t`저림이나 힘 빠짐: ${signs.join(', ')}` }) : null,
    !lanes.length && !wanted.length && !signs.length ? el('p.dt-say', { text: t`이 기간에는 적은 느낌이 없어요.` }) : null,
  ].filter(Boolean);
}

function days(shown, api, from) {
  const head = [t`날짜`, t`종류`, t`분`, t`동작`];
  return [
    shown.length ? el('table.dt-table.nums-days', {}, el('thead', {}, el('tr', {}, head.map((text) => el('th', { scope: 'col', text })))),
      el('tbody', {}, [...shown].reverse().map(({ id, date, kind, summary = {} }) => {
        const done = summary.exercises ?? [], stopped = brokenOff(done).length > 0 || summary.ended || (summary.flags ?? []).some((f) => f.startsWith('redflag'));
        return el('tr', {}, el('th', { scope: 'row' }, el('a', { href: `#/result/${encodeURIComponent(id)}`, text: shortDay(date) })),
          el('td', { text: t(sessionName({ kind, summary })) }), el('td', { text: summary.durationMin ?? '–' }),
          el('td', { text: [done.map((e) => t(EXERCISE[e.exerciseId]?.name ?? e.exerciseId)).join(', '), stopped ? t`중간에 멈춤` : ''].filter(Boolean).join(' · ') || '–' }));
      }))) : el('p.dt-say', { text: t`이 기간에는 기록이 없어요.` }),
    el('div.row.dt-foot', {}, ['csv', 'json'].map((format) => el('a.btn.bare', { href: api.exportUrl({ format, from, ...(format === 'csv' ? { table: 'metrics' } : {}) }), download: true }, t`${format.toUpperCase()} 내보내기`))),
  ];
}

export function mount(root, ctx) {
  const { api, config } = ctx; let alive = true, all = [], reactions = [], range = 30, tab = 'values', selected = null, asTable = false, figure = null;
  const page = el('div.dt-page'); root.replaceChildren(page);
  const head = (line, ...side) => el('header.dt-head', {}, el('div', {}, el('h1', { text: t`모든 숫자` }), el('p', { text: line })), ...side);

  function render(focus) {
    if (!all.length) {
      figure = standIn('tall_stand');
      page.replaceChildren(head(t`운동을 한 번 하면 숫자가 모여요.`), el('div', {}, el('a.btn.main', { href: '#/run' }, t`운동 시작`)), figure.canvas);
      return;
    }
    const from = range ? addDays(ctx.today(), 1 - range) : undefined, shown = all.filter((s) => !from || s.date >= from);
    const metrics = measurements(all, shown), x = metrics.find((m) => m.key === selected) ?? metrics.find(changed) ?? metrics[0];
    selected = x?.key;
    const moved = metrics.filter((m) => METRICS[m.key].tier === 'A' && changed(m)), steady = moved.filter((m) => compareToBaseline(all, m.key)?.steady);
    const finding = !shown.length ? t`이 기간에는 기록이 없어요.` : steady.length ? t`${steady.length}가지가 처음과 달라진 채 이어져요.` : moved.length ? t`${moved.length}가지가 처음과 달라요. ${STEADY_DAYS}번 이어지는지 봐요.`
      : metrics.some((m) => METRICS[m.key].tier === 'A' && m.verdict) ? t`처음과 비슷해요.` : t`다른 날 다시 재면 비교를 시작해요.`;
    const chips = (label, list, on, pick) => el('div.chips', { role: 'group', 'aria-label': label }, list.map(([v, text]) => el('button.chip', { type: 'button', 'data-chip': `${label}-${v}`, 'aria-pressed': String(v === on), onclick: () => { pick(v); render(`[data-chip="${label}-${v}"]`); } }, text)));

    let body;
    if (tab === 'values') {
      const groups = [...Map.groupBy(metrics, (m) => METRICS[m.key].group)].map(([group, items]) => [t(group), items.map((m) => ({ id: m.key, label: t(metricLabel(m.key)), value: sized(m.key, m.current.v)[0], mark: changed(m) ? t`처음과 달라요` : '' }))]);
      body = x ? el('div.dt-split', {}, picker(groups, selected, (id) => { selected = id; render(`[data-id="${id}"]`); }, t`측정 값`), el('div.dt-detail', {}, valueDetail(x, all, shown, asTable, config.goalWeight)))
        : el('p.dt-say', { text: t`이 기간에는 잰 값이 없어요.` });
    } else if (tab === 'plumb') {
      const plumb = plumbLevels(all, shown), place = placeChange(all);
      body = plumb ? el('div.nums-plumb', {}, plumbChart(plumb.levels), el('p.dt-key', {}, el('span.dt-ringmark', { text: t`처음` }), el('span.dt-solidmark', { text: t`최근 ${shortDay(plumb.date)}` })),
        why(t`뒤에서 본 모습이고 발 가운데가 0이에요.`, t`띠는 잴 때마다 흔들리는 폭이에요.`, place ? t`처음과 다른 자리에서 재서 값이 조금 다를 수 있어요.` : ''))
        : el('p.dt-say', { text: t`서서 재면 여기에 그려져요.` });
    } else body = el('div.nums-stack', {}, tab === 'feel' ? feelings(all, shown, reactions, from, config.goals) : days(shown, api, from));

    page.replaceChildren(head(finding, chips(t`기간`, RANGES.map((v) => [v, v ? t`${v}일` : t`전체`]), range, (v) => { range = v; })),
      chips(t`보기`, TABS.map(([v, text]) => [v, t(text)]), tab, (v) => { tab = v; }), body);
    if (focus) page.querySelector(focus)?.focus({ preventScroll: true });
  }

  page.addEventListener('click', (e) => { if (e.target.closest('[data-table]')) { asTable = !asTable; render('[data-table]'); } });

  async function load() {
    const [a, b] = await Promise.all([api.sessions(), api.reactions()]);
    if (!alive) return;
    all = a.sessions.filter((s) => Number.isFinite(dateTime(s.date))).sort((x, y) => x.date.localeCompare(y.date) || x.startedAt - y.startedAt);
    reactions = b.reactions;
    if (a.problems?.length) ctx.toast(t`읽을 수 없는 기록은 건너뛰었어요.`, 'warn');
    render();
  }
  load().catch((e) => { if (alive) root.replaceChildren(failed(ctx, e)); });
  return () => { alive = false; figure?.free(); };
}
