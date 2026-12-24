// Ask the app anything: a sheet from the right with one large question, and an answer that shows what it talks about.
import { EXERCISE, GEAR } from '../../shared/exercises.mjs';
import { getLang, t } from '../../shared/i18n.mjs';
import { METRICS, formatNumber } from '../../shared/metric-defs.mjs';
import { DEFAULT_GEAR } from '../../shared/plan.mjs';
import { on } from './events.js';
import { icon } from './icons.js';
import { el, localDate } from './lib.js';
import { thumb } from './parts.js';

const PAGES = {
  today: ['#/', '오늘 운동'], moves: ['#/moves', '모든 동작'], body: ['#/body', '내 몸'], numbers: ['#/numbers', '모든 숫자'], photo: ['#/photo', '등 사진'], health: ['#/health', '걸음과 수면'], phone: ['#/phone', '폰 연결'],
  camera: ['#/start?page=camera', '카메라 자리 맞추기'], me: ['#/settings/me', '설정 열기'], device: ['#/settings/device', '소리와 기기 설정'], models: ['#/settings/models', '모델 설정'], privacy: ['#/settings/privacy', '개인정보 설정'], about: ['#/settings/about', '앱 정보'], result: ['#/', '그날의 기록'],
};
/** Three things worth asking on each screen. */
const IDEAS = {
  today: ['왜 오늘은 이 동작들이에요?', '지난번에 뭐 했어요?', '허리 운동을 더 하고 싶어요'], move: ['더 쉽게 하려면요?', '무엇을 조심해요?', '이 동작은 왜 해요?'], moves: ['앉아서 할 수 있는 동작은요?', '어깨가 뻐근할 때는요?', '밴드 없이 등 운동을 하려면요?'],
  body: ['내 자세가 달라졌어요?', '왜 잴 때마다 숫자가 달라요?', '얼마나 하면 달라져요?'], result: ['이날은 어땠어요?', '오차는 무슨 뜻이에요?', '얼마나 하면 달라져요?'],
  phone: ['폰으로 무엇을 할 수 있어요?', '폰이 연결되지 않으면요?', '영상도 저장되나요?'], settings: ['하루 10분만 하고 싶어요', '내 기록은 어디에 있어요?', '인터넷 없이도 되나요?'],
};
const ideasFor = ({ page, move }) => IDEAS[move ? 'move' : ['numbers', 'photo', 'health'].includes(page) ? 'body' : page] ?? IDEAS.today;

const CARE = { neck: ['목과 어깨도 돌보기', '목과 어깨는 그만 돌보기'], back: ['등과 가슴도 돌보기', '등과 가슴은 그만 돌보기'], core: ['배와 허리도 돌보기', '배와 허리는 그만 돌보기'], hip: ['엉덩이와 다리도 돌보기', '엉덩이와 다리는 그만 돌보기'], breath: ['숨도 돌보기', '숨은 그만 돌보기'] };
const LEVEL = ['쉬운 동작만 하기', '어려운 동작도 하기'], MEASURE = { glance: '4초만 재기', short: '짧게 재기', daily: '자세히 재기' };
/** What a change writes into the settings, and what its button says. '+' adds, '-' takes away. */
function changeOf({ key, value }, config) {
  const id = String(value).slice(1), adds = String(value)[0] === '+', put = (list) => (adds ? [...new Set([...list, id])] : list.filter((x) => x !== id));
  if (key === 'care') return { patch: { care: put(config.care ?? []) }, text: t(CARE[id][adds ? 0 : 1]) };
  if (key === 'gear') return { patch: { gear: put(config.gear ?? DEFAULT_GEAR) }, text: adds ? t`${t(GEAR[id])} 넣기` : t`${t(GEAR[id])} 빼기` };
  return { patch: { [key]: value, ...(key === 'level' ? { levelAsked: localDate(Date.now()) } : {}) }, text: key === 'length' ? t`하루 ${value}분으로 바꾸기` : t(key === 'level' ? LEVEL[value - 1] : MEASURE[value]) };
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function plumb() {
  const box = el('span.ask-plumb', { 'aria-hidden': 'true' });
  box.innerHTML = '<svg viewBox="0 0 24 62" width="24" height="62"><path d="M12 0v36" stroke="currentColor" stroke-width="1.6"/><path d="M8.800 34.500h6.400l.7 3.200c7 2.500 5.500 12-3.900 24.300C2.600 49.700 1.100 40.200 8.100 37.700z" fill="currentColor"/></svg>';
  return box;
}

async function send(path, body, signal) {
  const res = await fetch(path, { method: 'POST', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, lang: getLang() }), signal });
  if (!res.ok) throw new Error('talk');
  const lines = (await res.text()).trim().split('\n').map((x) => JSON.parse(x));
  return { ...lines.at(-1), say: lines.map((x) => x.text ?? '').join('') };
}

export function createAsk(ctx) {
  let sheet = null, about = { page: 'today' }, past = [], figures = [], request = null, back = null, changed = false, offs = [], talk = { state: 'off' }, models = null;

  function build() {
    const before = el('div.ask-before'), now = el('div.ask-now', { 'aria-live': 'polite' });
    const field = el('textarea.ask-field', { rows: 1, maxlength: 400, 'aria-label': t`무엇이 궁금해요?`, placeholder: t`무엇이 궁금해요?`, enterkeyhint: 'send', autocomplete: 'off', oninput: grow, onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void ask(field.value); } } });
    const form = el('form.ask-form', { onsubmit: (e) => { e.preventDefault(); void ask(field.value); } }, field, el('button.icon-btn.ask-send', { type: 'submit', 'aria-label': t`묻기`, title: t`묻기` }, icon('next', 22)));
    const page = el('div.ask-page', {}, before, form, now);
    const node = el('dialog.ask', { 'aria-label': t`물어보기` }, el('button.icon-btn.ask-close', { type: 'button', 'aria-label': t`닫기`, title: t`닫기`, onclick: close }, icon('wrong', 22)), page);
    node.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    node.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); close(); } }); // the keys of the page behind stay quiet
    node.addEventListener('click', (e) => { if (e.target === node && e.clientX < node.getBoundingClientRect().left) close(); });
    return { node, page, before, field, now };
  }
  function grow() { const { field } = sheet; field.style.height = 'auto'; field.style.height = `${field.scrollHeight}px`; }
  function clearFigures() { for (const x of figures) x.free(); figures = []; }

  function ideas() {
    return el('div.ask-ideas', {}, ideasFor(about).map((text, i) => el('button.ask-idea', { type: 'button', onclick: () => void ask(t(text), about.page === 'result' && i === 0) }, t(text))));
  }

  // ---- what an answer shows ----
  function moveLink(id) {
    const name = t(EXERCISE[id].name), a = el('a.ask-move', { href: `#/moves/${id}`, onclick: close }), pic = thumb(id, { trace: calm(), pad: [.04, .05, .04, .06] });
    figures.push(pic); a.append(pic.canvas, el('span', { text: name }));
    void pic.ready.then(() => { if (!calm() && pic.figure) { pic.figure.seek(0); pic.figure.play(); } });
    return a;
  }
  function metricLink({ id, value }) {
    const d = METRICS[id], known = Number.isFinite(value), side = !known || !d.signed ? '' : Math.abs(value) < d.mdc0 / 2 ? d.zero : value > 0 ? d.plus : d.minus;
    return el('a.ask-metric', { href: '#/numbers', onclick: close }, el('span', { text: t(d.label) }), known ? el('strong', { text: `${formatNumber(id, d.signed ? Math.abs(value) : value)}${t(d.unit)}` }) : null, side ? el('small', { text: t(side) }) : null);
  }
  const pageLink = ({ id, session }) => el('a.btn', { href: session ? `#/result/${session}` : PAGES[id][0], onclick: close, text: t(PAGES[id][1]) });
  function changeButton(item) {
    const row = el('div.ask-change'), { patch, text } = changeOf(item, ctx.config);
    const save = async (next) => { changed = true; for (const b of row.querySelectorAll('button')) b.disabled = true; return ctx.setConfig(next); };
    function offer(focus) {
      const b = el('button.btn.main', { type: 'button', text, onclick: async () => {
        const was = Object.fromEntries(Object.keys(patch).map((k) => [k, ctx.config[k] ?? null])), saved = await save(patch); if (!sheet) return;
        if (!saved) { Object.assign(ctx.config, was); offer(true); return; }
        const undo = el('button.btn', { type: 'button', text: t`되돌리기`, onclick: async () => { await save(was); if (sheet) offer(true); } });
        row.replaceChildren(el('strong', { text: t`바꿨어요` }), undo); undo.focus();
      } });
      row.replaceChildren(b); if (focus) b.focus();
    }
    offer(false); return row;
  }
  function shown(list) {
    const of = (kind, make) => list.filter((x) => x.kind === kind && (kind !== 'move' || EXERCISE[x.id])).map(make), group = (spec, items) => (items.length ? el(spec, {}, items) : null);
    return [group('div.ask-changes', of('change', changeButton)), group('div.ask-moves', of('move', (x) => moveLink(x.id))), group('div.ask-metrics', of('metric', metricLink)), group('div.ask-pages', of('page', pageLink))];
  }

  // ---- asking ----
  function waiting() {
    const words = sheet?.now.querySelector('.ask-waiting p'); if (!words) return;
    const share = Math.round((talk.progress ?? 0) * 100), text = talk.state !== 'starting' ? t`생각하고 있어요` : share > 0 ? t`모델을 켜고 있어요 ${share}%` : t`모델을 켜고 있어요`;
    if (words.textContent !== text) words.textContent = text;
  }
  /** explain: the first idea on the screen of a record is answered from that record alone. */
  async function ask(text, explain = false) {
    const question = text.trim(); if (!question) { sheet.field.focus(); return; }
    const { field, now, before } = sheet, last = past.at(-1); request?.abort(); const mine = request = new AbortController();
    if (last && !last.node) { last.node = el('div.ask-old', {}, el('p', { text: last.q }), el('p', { text: last.a })); before.append(last.node); }
    field.value = question; grow(); field.focus(); clearFigures();
    now.replaceChildren(el('div.ask-waiting', {}, plumb(), el('p'))); waiting(); sheet.page.scrollTo(0, sheet.page.scrollHeight);
    let answer;
    try {
      answer = await (explain ? send('/api/talk/explain', { result: about.result }, mine.signal) : send('/api/talk/ask', { question, about, history: past.slice(-3).map(({ q, a }) => ({ q, a })) }, mine.signal));
    } catch {
      if (!mine.signal.aborted) now.replaceChildren(el('p.ask-say', { text: t`지금은 답할 수 없어요. 잠시 뒤에 다시 물어봐 주세요.` }));
      return;
    }
    if (mine.signal.aborted) return;
    request = null; past.push({ q: question, a: answer.say }); field.select();
    const could = models && !models.active && models.packs?.some((p) => p.fits), broken = models?.active && talk.state === 'error', toModels = (text) => el('p.ask-note', {}, el('a', { href: '#/settings/models', onclick: close, text }));
    const note = answer.from === 'model' ? el('p.ask-note', { text: t`모델이 쓴 답이라 틀릴 수 있어요.` }) : answer.command ? null : broken ? toModels(t`모델이 켜지지 않아서 앱에 적어 둔 답만 보여 드려요`) : could ? toModels(t`모델을 받으면 더 자유롭게 물어볼 수 있어요`) : null;
    now.replaceChildren(...[el('p.ask-say', { text: answer.say }), ...shown(answer.show), note].filter(Boolean));
    sheet.page.scrollTo({ top: sheet.page.querySelector('.ask-form').offsetTop - 64, behavior: calm() ? 'auto' : 'smooth' });
  }

  function open({ about: next = null, question = '' } = {}) {
    if (next) about = EXERCISE[next.move]?.own || (next.move && !EXERCISE[next.move]) ? { page: 'moves' } : next; // a movement of the person's own is nothing the app knows about
    if (!sheet) {
      back = document.activeElement; sheet = build(); changed = false; document.body.append(sheet.node); sheet.node.showModal();
      offs = [on('talk', (e) => { talk = e; waiting(); }), on('models', (e) => { models = e; })];
      void ctx.api.models.info().then((x) => { models ??= x; if (models.active && sheet) return fetch('/api/talk/warm', { method: 'POST', headers: { 'X-App': '1' } }); }).catch(() => {}); // without it the sheet only stays silent about models
      sheet.now.replaceChildren(ideas()); grow();
    }
    sheet.field.focus(); if (question) void ask(question);
  }
  function close() {
    if (!sheet) return;
    const { node } = sheet, here = location.hash; request?.abort(); clearFigures(); for (const off of offs) off(); sheet = null; past = [];
    node.close(); node.remove(); if (back?.isConnected) back.focus();
    // The screen behind shows the plan as it was; a link that was pressed opens a new one anyway.
    if (changed) setTimeout(() => { if (location.hash === here) ctx.navigate(here || '#/', true); });
  }
  return { open, close, get isOpen() { return Boolean(sheet); } };
}
