// The Mac's way to make, look at and give away a card. shared/card.mjs decides what may stand on it, card.js draws it.
import { cardOf, knownOfMeasure, knownOfVisit, mayShare, partsOf, SIZES } from '../../shared/card.mjs';
import { t } from '../../shared/i18n.mjs';
import { placeName } from '../../shared/places.mjs';
import { byTravel, drawCard, groundOf, pngOf } from './card.js';
import { ask } from './dialog.js';
import { icon } from './icons.js';
import { el } from './lib.js';

const KIND = { done: '운동', measure: '선 모습' }, SIZE = { feed: '게시물', story: '스토리' };
/** Stay until the window closes. What stands on a card is never remembered: every card begins with nothing private on it. */
const last = { size: 'feed', look: 'light' };

/** What there is to show of one visit: what was done, how somebody stood, both, or nothing. */
export function cardsOf(ctx, visit, sessions) {
  const about = { visit, today: ctx.today(), place: placeName(ctx.config, visit.env?.place), nick: ctx.config.nick ?? '' };
  return [mayShare(visit) ? knownOfVisit({ ...about, book: ctx.book.now }) : null, knownOfMeasure({ ...about, sessions })].filter(Boolean);
}
/** The quiet button that leads here. known: asked when it is pressed. */
export const cardButton = (known) => el('button.btn.bare.card-open', { type: 'button', title: t`카드 만들기`, onclick: () => void shareCard(known()) }, icon('card'), el('span', { text: t`카드` }));

/** Everything the picture says, for who cannot see it. */
const said = (card) => [card.title, card.big && `${card.big.value}${card.lang === 'ko' ? '' : ' '}${card.big.unit}`, card.month && t`한 날: ${card.month.days.filter((d) => d.done).map((d) => d.n).join(', ')}`, card.streak?.text, ...card.facts, ...card.list,
  ...card.values.map((v) => [v.name, v.now, v.first && `(${v.first})`].filter(Boolean).join(' ')), card.note, card.who, card.place, card.foot.name, card.foot.handle].filter(Boolean).join(', ');

/** The dialog is on the screen before the work on the picture begins. */
const shown = () => new Promise((next) => { requestAnimationFrame(() => setTimeout(next)); });
/** known: one of the knownOf… results of shared/card.mjs, or several between which can be switched. */
export function shareCard(known) {
  const all = [known].flat(), canvas = el('canvas', { role: 'img' }), fault = el('p', { role: 'status' }), frame = el('div.card-frame', {}, canvas, fault), choices = el('div.card-choices'), says = el('p.card-says', { role: 'status' });
  let now = null, chosen = new Set(), figure = 0, job = null, broken = false;
  const card = () => cardOf(now, [...chosen], { figure });

  // ---- the picture ----
  function paint() {
    const { size, look } = last, wanted = now, mine = job = (async () => {
      try {
        await (wanted.sorted ??= shown().then(() => byTravel(wanted.figures)).then((best) => { wanted.figures = best; }, (e) => { wanted.sorted = null; throw e; }));
        if (mine !== job) return;
        const what = card(); if (!await drawCard(canvas, what, { size, look })) return;
        frame.dataset.size = size; canvas.setAttribute('aria-label', said(what)); frame.toggleAttribute('data-drawn', true); broken = false;
      } catch { if (mine === job) broken = true; }
      if (mine === job) { frame.toggleAttribute('data-broken', broken); for (const b of give) b.disabled = broken; fault.textContent = broken ? t`이 컴퓨터에서는 그림을 그릴 수 없어요` : ''; }
    })();
    says.textContent = '';
  }
  /** The file of what is on the screen now: whoever is quicker than the drawing waits for it. */
  async function png() { let seen; do { seen = job; await seen; } while (seen !== job); if (broken) throw new Error('no picture'); return pngOf(canvas); }
  const bytes = async () => new Uint8Array(await (await png()).arrayBuffer());

  // ---- giving it away ----
  async function save() {
    if (globalThis.shell?.saveCard) { const file = await bytes(); return frame.isConnected && shell.saveCard(file); } // the app asks where to, and knows whether somebody gave up
    const url = URL.createObjectURL(await png()), link = el('a', { href: url, download: 'correchu-card.png' }); document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); return true;
  }
  const copy = () => navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]).then(() => true); // the promise goes in, so that the press of the button still counts
  let giving = false; // one at a time: a drawing takes a moment, and nobody wants to be asked twice
  const way = (spec, text, act, good, bad) => el(spec, { type: 'button', onclick: async () => { if (giving) return; giving = true; says.textContent = ''; try { if (await act()) says.textContent = good; } catch { says.textContent = bad; } finally { giving = false; } } }, text);
  const give = [way('button.btn.ink', t`저장`, save, t`저장했어요`, t`저장하지 못했어요`), way('button.btn', t`복사`, copy, t`복사했어요. 붙여넣으면 돼요`, t`복사하지 못했어요`),
    globalThis.shell?.shareCard ? way('button.btn', t`공유`, async () => { const file = await bytes(); return frame.isConnected && shell.shareCard(file); }, '', t`공유 메뉴를 열지 못했어요`) : null].filter(Boolean);

  // ---- what can be changed ----
  /** One of several. items: [value, spec, props, ...what is in it] */
  function pick(name, items, value, set) {
    const group = el('div', { role: 'group', 'aria-label': name }, items.map(([v, spec, props, ...inside]) => el(spec, { type: 'button', 'aria-pressed': String(v === value), onclick: (e) => { for (const b of group.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); set(v); }, ...props }, ...inside))); return group;
  }
  function choose(k) {
    now = k; figure = 0; const parts = partsOf(k); chosen = new Set(parts.filter((p) => p.on).map((p) => p.id)); frame.dataset.size = last.size;
    const change = (more) => { Object.assign(last, more); paint(); }, ground = (look) => ({ style: { '--card-ground': groundOf(k, look) } });
    const turn = (p) => { const b = el('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(p.on), 'aria-label': p.name, onclick: () => { const on = !chosen.delete(p.id); if (on) chosen.add(p.id); b.setAttribute('aria-checked', String(on)); paint(); } }, el('i')); return el('label.card-part', {}, p.name, b); };
    choices.replaceChildren(...[
      el('div.card-style', {},
        pick(t`크기`, Object.keys(SIZE).map((size) => [size, 'button.card-size', {}, el('i', { 'data-size': size }), t(SIZE[size])]), last.size, (size) => change({ size })),
        k.figures.length > 1 ? el('button.card-size', { type: 'button', onclick: () => { figure++; paint(); } }, icon('again', 24), t`다른 그림`) : null,
        pick(t`바탕`, [['light', k.kind === 'done' ? t`색 바탕` : t`밝은 바탕`], ['dark', t`어두운 바탕`]].map(([look, name]) => [look, 'button.card-look', { 'aria-label': name, title: name, ...ground(look) }]), last.look, (look) => change({ look }))),
      parts.length ? el('div.card-parts', {}, parts.map(turn), el('p', { text: t`켠 것만 카드에 들어가요.` })) : null].filter(Boolean));
    frame.style.setProperty('--card-ground', groundOf(k, last.look)); paint();
  }
  const kinds = all.length > 1 ? pick(t`무엇을 카드로`, all.map((k) => [k, 'button.chip', {}, t(KIND[k.kind])]), all[0], choose) : null; kinds?.classList.add('chips');
  choose(all[0]);
  return ask({
    title: t`카드 만들기`, wide: true, focus: give[0], body: el('div.card-body', {}, frame, el('div.card-side', {}, kinds, choices, el('div.card-give', {}, says, el('div.row', {}, give)))),
    actions: [{ label: icon('wrong'), value: null, ref: (b) => { b.className = 'icon-btn card-close'; b.setAttribute('aria-label', t`닫기`); b.title = t`닫기`; } }],
  });
}
