// A card to share: what was done in a visit, or a month, as a picture. shared/card.mjs decides what may stand on it, web/js/card.js draws it.
// The drawing code comes only when this screen is opened.
import { cardOf, knownOfMonth, knownOfVisit, mayShare, partsOf } from '../shared/card.mjs';
import { t } from '../shared/i18n.mjs';
import { el } from '../web/js/lib.js';
import { signs } from './art.mjs';
import { button, heading, round } from './screen.mjs';

const NAME = 'correchu-card.png';
/** Size and look stay until the page is closed. What stands on a card is chosen anew for every one. */
const kept = { size: 'feed', look: 'light' };

/** Without a share sheet: a computer saves a file, on a phone the picture is there to be held. */
const without = () => (matchMedia('(hover: hover)').matches ? 'link' : 'hold');
const canShare = () => Boolean(navigator.share && navigator.canShare?.({ files: [new File(['x'], NAME, { type: 'image/png' })] }));
const addressOf = (file) => new Promise((done, fail) => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.onerror = () => fail(reader.error); reader.readAsDataURL(file); });
/** Everything the card says, for who cannot see the picture. */
const saying = (c) => [c.title, c.big && t`${Number(c.big.value)}분`, c.month && t`한 날: ${c.month.days.filter((d) => d.done).map((d) => d.n).join(', ')}`, ...c.facts, ...c.list, c.who, c.streak?.text, c.foot.name, c.foot.handle].filter(Boolean).join(', ');

/** The phone knows no measurements and no places: a visit or a month. Null when there is nothing to show around. */
function knownOf({ notebook, today, first }, { visit, month }) {
  const nick = notebook.nick, book = notebook.book;
  if (month) { const known = knownOfMonth({ book, sessions: notebook.visits, date: month, today: today(), first, from: notebook.from, nick }); return known.count ? known : null; }
  const done = notebook.visits.find((v) => v.id === visit);
  return done && mayShare(done) ? knownOfVisit({ visit: done, book, today: today(), nick }) : null;
}

/** args: { visit: id } or { month: 'YYYY-MM-DD' }, any day of it. */
export function mount(host, ctx, entry) {
  const known = knownOf(ctx, entry.args), s = entry.state;
  if (!known) { queueMicrotask(() => void ctx.tabs.back({ ask: false })); return { bare: true }; }
  const parts = partsOf(known); s.on ??= parts.filter((p) => p.on).map((p) => p.id); s.figure ??= 0;
  let way = canShare() ? 'share' : without(), file = null, address = '', sharing = false, turn = 0, alive = true, last = Promise.resolve();

  const canvas = el('canvas'), shown = el('img', { alt: '' }), preview = () => (way === 'hold' && shown.src ? shown : canvas); // the old picture stays until the new one is there
  for (const x of [canvas, shown]) { x.className = 'card-preview'; x.setAttribute('role', 'img'); x.setAttribute('aria-label', known.title); }
  const room = el('div.card-room', {}, canvas), end = el('div.card-end', { role: 'status' });
  const press = (name, id, more, ...inside) => el(`button.${name}`, { type: 'button', 'data-k': id, ...more }, ...inside);
  const sizes = [['feed', t`게시물`], ['story', t`스토리`]].map(([id, name]) => press('card-size', id, { onclick: () => choose(() => { kept.size = id; }) }, el('i', { 'aria-hidden': 'true' }), el('span', { text: name })));
  const looks = [['light', t`밝게`], ['dark', t`어둡게`]].map(([id, name]) => press('card-look', id, { 'aria-label': name, onclick: () => choose(() => { kept.look = id; }) }, el('i')));
  const other = known.figures.length > 1 ? button(t`다른 그림`, () => choose(() => { s.figure = (s.figure + 1) % known.figures.length; }), 'small card-other') : null;
  const chips = parts.map((p) => press('chip', p.id, { onclick: () => choose(() => { s.on = s.on.includes(p.id) ? s.on.filter((id) => id !== p.id) : [...s.on, p.id]; }) }, p.name));
  const share = button([signs.share(), t`공유하기`], give, 'big main card-give'), save = el('a.btn.big.main.card-give', { download: NAME }, t`저장하기`);

  function paint() {
    for (const b of sizes) b.setAttribute('aria-pressed', String(b.dataset.k === kept.size));
    for (const b of looks) b.setAttribute('aria-pressed', String(b.dataset.k === kept.look));
    for (const b of chips) b.setAttribute('aria-pressed', String(s.on.includes(b.dataset.k)));
    const node = way === 'share' ? share : way === 'link' ? save : null, ready = way === 'share' ? Boolean(file) : Boolean(address);
    if (node) { if (end.firstChild !== node) end.replaceChildren(node); if (ready) node.removeAttribute('aria-disabled'); else node.setAttribute('aria-disabled', 'true'); }
    else if (end.firstChild?.tagName !== 'P') end.replaceChildren(el('p', { text: t`그림을 길게 눌러 저장해 주세요.` }));
    if (way === 'link') { if (ready) save.href = address; else save.removeAttribute('href'); }
    if (room.firstChild !== preview()) room.replaceChildren(preview());
  }

  // One drawing at a time, and only the last one that was asked for: a phone has room for few 3D pictures at once.
  let ready = null; const loaded = () => ready ??= import('../web/js/card.js').then(async (draw) => { if (known.figures.length > 1) known.figures = await draw.byTravel(known.figures); return draw; }).catch((e) => { ready = null; throw e; }); // the next change tries again
  async function draw(mine) {
    const { drawCard, groundOf, pngOf } = await loaded(); if (!alive) return;
    for (const b of looks) b.firstChild.style.background = groundOf(known, b.dataset.k);
    if (mine !== turn) return;
    const card = cardOf(known, s.on, { figure: s.figure }), { size, look } = kept;
    await drawCard(canvas, card, { size, look }); if (mine !== turn || !alive) return;
    const next = new File([await pngOf(canvas)], NAME, { type: 'image/png' }), url = way === 'share' ? '' : await addressOf(next); if (mine !== turn || !alive) return;
    file = next; address = url; if (url) shown.src = url;
    for (const x of [canvas, shown]) { x.setAttribute('aria-label', saying(card)); x.dataset.size = size; }
    paint();
  }
  function redraw() {
    const mine = ++turn; file = null; address = ''; paint();
    last = last.then(() => draw(mine)).catch(() => { if (mine === turn && alive) { room.replaceChildren(el('p.sub', { role: 'alert', text: t`그림을 그리지 못했어요.` })); end.replaceChildren(); } });
  }
  function choose(change) { change(); redraw(); }

  /** Straight from the tap, or an iPhone does not open its sheet. Only the picture goes, without words or an address. */
  function give() {
    if (!file || sharing) return; sharing = true;
    navigator.share({ files: [file] }).catch((error) => { if (error?.name !== 'AbortError' && alive) { way = without(); redraw(); } }) // AbortError: the person closed the sheet
      .finally(() => { sharing = false; });
  }

  host.replaceChildren(el('section.card', {},
    el('div.card-stage', {}, el('div.topbar', {}, round('back', t`돌아가기`, () => void ctx.tabs.back()), heading(t`카드 만들기`), el('span')), room),
    el('div.card-controls', {},
      el('div.card-row', {}, el('div', { role: 'group', 'aria-label': t`크기` }, sizes), el('div', { role: 'group', 'aria-label': t`바탕색` }, looks), other),
      el('div.chips', { role: 'group', 'aria-label': t`카드에 넣을 것` }, chips), end)));
  redraw();
  return { bare: true, free() { alive = false; } };
}
