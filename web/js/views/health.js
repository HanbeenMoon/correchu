// What the iPhone has recorded by itself, often for years. Read here from the export of its Health app; one line a day stays on this Mac.
import { HEALTH, healthPoints, healthTrend, healthValue } from '../../../shared/health-trend.mjs';
import { readHealth } from '../../../shared/health.mjs';
import { getLang, t } from '../../../shared/i18n.mjs';
import { addDays } from '../../../shared/plan.mjs';
import { chart, more, picker, why } from '../charts.js';
import { el, shortDay, yearDay } from '../lib.js';
import { failed, standIn } from '../parts.js';
import { openHealthZip } from '../zip.js';

const GROUPS = [['하루', ['steps', 'sleepH', 'weight']], ['걷는 모습', ['speed', 'stepLen', 'asym', 'dbl', 'steady']]];
const HOW = ['아이폰 건강 앱에서 내 사진 누르기', '맨 아래 "모든 건강 데이터 내보내기"', 'AirDrop으로 이 맥에 보내기', '받은 ZIP을 풀지 말고 고르기'];

/** Somebody on the way, beside the page that has nothing to show yet. */
const STRIDE = {
  view: { az: 62, el: 6 },
  poses: { go: { from: 'stand', pelvis: { at: [0, -.045, 0] }, leg_L: { plant: [.07, .27] }, leg_R: { plant: [.07, -.27] }, arm_L: { aim: [.12, -1, -.42], reach: .96 }, arm_R: { aim: [-.12, -1, .42], reach: .94 } } },
  steps: [{ to: 'go' }, { to: 'go', sec: 6 }],
};

/** Where the last four weeks stand against the year before, in words. */
function reading(x) {
  if (x.recent === null) return t`최근 4주는 값이 모자라요`;
  if (!x.word) return t`비교할 지난 기록이 아직 모자라요`;
  return x.word === 'inside' ? t`지난 1년에 있던 폭 안이에요` : x.word === 'more' ? t`지난 1년보다 높아요` : t`지난 1년보다 낮아요`;
}
const shown = (key, v) => healthValue(key, v).replace(HEALTH[key].unit, t(HEALTH[key].unit));

export function mount(root, ctx) {
  const { api } = ctx; let alive = true, health = null, start = null, by = 'week', selected = 'steps', busy = '', wrong = '', came = '', sure = false, figure = null;
  const page = el('div.dt-page'); root.replaceChildren(page);

  async function take(file) {
    if (!file || busy) return;
    const begun = Date.now(); busy = t`파일을 여는 중`; wrong = came = ''; paint();
    try {
      const { stream, size } = await openHealthZip(file);
      const doc = await readHealth(stream, { onProgress: (bytes) => { if (!alive) throw new Error('left the page'); busy = t`읽는 중 ${Math.min(99, Math.floor(bytes / size * 100))}%`; const status = page.querySelector('[data-busy]'); if (status) status.textContent = busy; } });
      if (!alive) return;
      if (!doc.days.length) wrong = t`걸음, 잠, 몸무게 기록이 없는 파일이에요.`;
      else { health = (await api.saveHealth(doc, begun)).health; came = t`${doc.days.length.toLocaleString(getLang())}일을 가져왔어요. 받은 ZIP은 이제 지워 주세요.`; }
    } catch (e) { if (!alive) return; console.warn(e); if (e.status === 410) health = null; wrong = e.code ? t(e.message) : t`파일을 읽지 못했어요. 다시 내보내 주세요.`; }
    busy = ''; paint();
  }
  async function remove() {
    try { await api.deleteHealth(); health = null; came = ''; ctx.toast(t`지웠어요.`); } catch (e) { ctx.toast(t`지우지 못했어요. ${e.message}`, 'warn', 7000); }
    sure = false; if (alive) paint();
  }

  function bring(kind, text) {
    const input = el('input', { type: 'file', accept: '.zip,.xml', hidden: true, 'aria-label': t`건강 기록 파일`, onchange: () => void take(input.files[0]) });
    return el('div.row', {}, el(`button.btn${kind}`, { type: 'button', disabled: Boolean(busy), onclick: () => input.click() }, text), input,
      busy ? el('span', { role: 'status', 'data-busy': true, text: busy }) : null);
  }
  const trouble = () => (wrong ? el('p.health-wrong', { role: 'alert', text: wrong }) : null);
  const privacy = () => more(t`무엇이 남나요?`, t`파일은 이 맥에서만 읽어요. 걸음, 걷는 모습, 잠, 몸무게만 하루 한 줄로 남겨요.`, t`심박, 위치, 진료 기록, 이름은 남기지 않아요.`, t`받은 ZIP에는 건강 기록 전체가 있으니 가져온 뒤 지우세요.`);

  function detail(key) {
    const d = HEALTH[key], x = healthTrend(health, key), from = by === 'week' ? addDays(health.to, -52 * 7 + 1) : health.from, list = healthPoints(health, key, by);
    const recent = addDays(health.to, by === 'week' ? -28 : -1);
    const points = list.map((p) => ({ date: p.from < from ? from : p.from, y: p.v, kind: p.to > recent ? 'solid' : 'small', value: shown(key, p.v), note: `${yearDay(p.from)} – ${shortDay(p.to)}` }));
    const picture = points.length ? chart({ name: t(d.label), points, joins: list.flatMap((p, i) => (p.joined ? [[i - 1, i]] : [])), unit: t(d.unit), from, to: health.to, fromZero: Boolean(d.fromZero), least: d.least, band: x.range, height: 300 })
      : el('p.dt-say', { text: t`그릴 만큼 값이 모이지 않았어요.` });
    return [el('div.dt-title', {}, el('h2', { text: t(d.label) })),
      el('p.dt-say', { text: reading(x), title: x.range ? (x.range[0] === x.range[1] ? shown(key, x.range[0]) : t`${shown(key, x.range[0])}부터 ${shown(key, x.range[1])}까지`) : false }),
      picture,
      why(t`띠는 지난 1년 동안 4주씩 묶은 가운데 값의 폭이에요. 진한 점이 최근이에요.`, t(d.how), start && start > from ? t`이 앱은 ${yearDay(start)}부터 썼어요.` : '')];
  }

  function paint() {
    const head = (line, ...side) => el('header.dt-head', {}, el('div', {}, el('h1', { text: t`걸음과 수면` }), el('p', { text: line })), ...side);
    if (health) { figure?.free(); figure = null; } else figure ??= standIn(STRIDE);
    if (!health) {
      page.replaceChildren(...[head(t`아이폰이 재 둔 걸음과 수면을 가져와요.`), bring('.main', t`파일 고르기`), trouble(),
        el('details.dt-why', {}, el('summary', { text: t`파일은 어디서?` }), el('ol', {}, HOW.map((text) => el('li', { text: t(text) })))), privacy(), figure.canvas].filter(Boolean));
      return;
    }
    const groups = GROUPS.map(([name, keys]) => [t(name), keys.flatMap((key) => { const x = healthTrend(health, key); return x ? [{ id: key, label: t(HEALTH[key].label), value: x.recent === null ? '–' : shown(key, x.recent), mark: x.word === 'more' ? t`지난 1년보다 높아요` : x.word === 'less' ? t`지난 1년보다 낮아요` : '' }] : []; })]).filter(([, items]) => items.length);
    const ids = groups.flatMap(([, items]) => items.map((x) => x.id)); if (!ids.includes(selected)) selected = ids[0];
    const chips = el('div.chips', { role: 'group', 'aria-label': t`기간` }, [['week', t`1년`], ['month', t`전체`]].map(([v, text]) => el('button.chip', { type: 'button', 'aria-pressed': String(v === by), onclick: () => { by = v; paint(); page.querySelector('.chip[aria-pressed=true]')?.focus(); } }, text)));
    page.replaceChildren(...[head(came || t`${yearDay(health.from)} – ${yearDay(health.to)}, 왼쪽 값은 최근 4주예요.`, chips),
      el('div.dt-split', {}, picker(groups, selected, (id) => { selected = id; paint(); page.querySelector(`[data-id="${id}"]`)?.focus({ preventScroll: true }); }, t`건강 값`), el('div.dt-detail', {}, detail(selected))),
      el('div.row.dt-foot', {}, bring('', t`새로 가져오기`), el('a.btn.bare', { href: api.exportUrl({ format: 'csv', table: 'health' }), download: true }, t`CSV 내보내기`),
        sure ? el('button.btn.ink', { type: 'button', 'data-sure': true, onclick: () => void remove() }, t`정말 지우기`) : el('button.btn.bare', { type: 'button', title: t`아이폰의 기록은 그대로예요`, onclick: () => { sure = true; paint(); page.querySelector('[data-sure]').focus(); } }, t`가져온 기록 지우기`)),
      trouble(), privacy()].filter(Boolean));
  }

  Promise.all([api.health(), api.sessions()]).then(([h, s]) => { if (!alive) return; health = h.health; start = s.sessions[0]?.date ?? null; paint(); },
    (e) => { if (alive) root.replaceChildren(failed(ctx, e)); });
  return () => { alive = false; figure?.free(); };
}
