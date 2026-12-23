// Getting a model, optional: three bobs on one line, one button, and a bob that travels while it downloads.
import { t } from '../../shared/i18n.mjs';
import { ask } from './dialog.js';
import { on } from './events.js';
import { el } from './lib.js';

const PACKS = { light: ['작은 모델', '빨리 받고 가볍게 돌아요', .75], standard: ['보통 모델', '크기와 답의 균형', 1.05], pro: ['큰 모델', '메모리를 많이 써요', 1.4] };
const gb = (bytes) => `${(bytes / 1e9).toFixed(1)}GB`;

const svg = (tag, attrs, ...children) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...children); return n;
};
/** A plumb bob of size s whose string starts at the top of the picture. */
function bob(s, string, width = 80) {
  const x = width / 2, height = string + 40 * s + 2;
  return svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, preserveAspectRatio: 'xMidYMin meet', 'aria-hidden': 'true', class: 'models-bob' },
    svg('path', { class: 'models-string', d: `M${x} 0V${string}` }),
    svg('path', { class: 'models-weight', d: `M${x - 5 * s} ${string}h${10 * s}l${s} ${4 * s}c${9 * s} ${4 * s} ${7 * s} ${17 * s} ${-6 * s} ${36 * s}c${-13 * s} ${-19 * s} ${-15 * s} ${-32 * s} ${-6 * s} ${-36 * s}z` }));
}
const left = (seconds) => (seconds < 60 ? t`1분 안에 끝나요` : seconds < 5400 ? t`약 ${Math.round(seconds / 60)}분 남았어요` : t`약 ${Math.round(seconds / 3600)}시간 남았어요`);

export function modelWizard(host, ctx) {
  const { api } = ctx; let alive = true, info = null, manifest = null, chosen = null, shown = '', asked = false, live = null;
  const machine = el('p.models-machine'), packs = el('div.models-packs', { role: 'group', 'aria-label': t`모델 크기` }), stage = el('div.models-stage'), talk = el('div.models-talk', { hidden: true }, el('button.btn.ink', { type: 'button', text: t`물어보기`, onclick: () => void ctx.ask.open() }));
  host.replaceChildren(el('div.models', {}, el('p.set-lead', { text: t`없어도 다 돼요. 받으면 운동과 내 기록을 더 자유롭게 물어볼 수 있어요.` }), machine, packs, stage, talk));

  const act = async (what, body) => {
    try { const next = await api.models.act(what, body); if (alive) update(next); } catch (e) { ctx.toast(e.message, 'warn'); }
  };
  const needs = (id) => manifest.packs.find((p) => p.id === id).needs;
  /** It runs here, or some of it is here already. */
  const possible = (p) => p.fits || p.done > 0 || p.id === info.active;
  /** Why a pack cannot be had here, in a few words. */
  function reason(p) {
    const n = needs(p.id);
    if (info.hardware.arch !== n.arch) return t`Apple 칩 맥에서만 돼요`;
    if (info.hardware.memoryGB < n.memoryGB) return t`메모리 ${n.memoryGB}GB가 필요해요`;
    if (info.hardware.freeDiskGB < n.diskGB) return t`빈 공간 ${n.diskGB}GB가 필요해요`;
    return t(p.why);
  }

  function paintPacks() {
    if (!packs.children.length) packs.append(...info.packs.map((p) => el('button.models-pack', { type: 'button', 'data-id': p.id, onclick: () => { chosen = p.id; paint(); } },
      bob(PACKS[p.id][2], 26), el('strong', { text: t(PACKS[p.id][0]) }), el('span.models-size', { text: gb(p.bytes) }), el('span', { text: t(PACKS[p.id][1]) }), el('em'))));
    for (const [i, p] of info.packs.entries()) {
      const b = packs.children[i];
      b.setAttribute('aria-pressed', String(p.id === chosen && possible(p))); b.disabled = !possible(p); b.toggleAttribute('data-no', !p.fits);
      b.querySelector('em').textContent = p.id === info.active ? t`쓰는 중` : p.state === 'ready' ? t`받았어요` : !p.fits ? reason(p) : p.id === info.recommended ? t`이 컴퓨터에 맞아요` : '';
    }
  }

  const licences = (id) => {
    const pack = manifest.packs.find((p) => p.id === id), files = [...pack.files, manifest.runtimes.find((r) => r.id === pack.runtime).file];
    return el('p.models-licences', {}, el('span', { text: t`라이선스` }), [...new Map(files.map((f) => [f.licence, f.licenceUrl]))].map(([name, url]) =>
      el('a', { href: url, text: name, onclick: (e) => { e.preventDefault(); api.openLink(url).catch((x) => ctx.toast(x.message, 'warn')); } })));
  };

  async function remove(p) {
    if (await ask({ title: t`${t(PACKS[p.id][0])}을 지울까요?`, text: t`${gb(p.done)}가 비워져요.`, escape: false, actions: [{ label: t`그대로 두기`, primary: true, value: false }, { label: t`지우기`, danger: true, value: true }] }) && alive) await act(`${p.id}/remove`);
  }
  const removeButton = (p) => el('button.btn.bare', { type: 'button', onclick: () => void remove(p), text: t`지우기, ${gb(p.done)}` });
  const button = (spec, text, onclick, disabled = false) => el(spec, { type: 'button', text, onclick, disabled });

  /** The bob travels from the left end to the right end as the files arrive. */
  function travelling(p) {
    const moving = p.state === 'downloading', mark = el('span.models-mark', {}, bob(.7, 14, 24)), words = el('p.models-amount', { role: 'status' });
    const line = el('div.models-line', { role: 'progressbar', 'aria-label': t`받는 중`, 'aria-valuemin': 0, 'aria-valuemax': 100 }, mark);
    live = (x) => {
      const share = Math.min(1, x.done / x.bytes);
      mark.style.setProperty('left', `${share * 100}%`); line.setAttribute('aria-valuenow', Math.round(share * 100));
      words.textContent = [t`${gb(x.done)} / ${gb(x.bytes)}`, ...(x.state !== 'downloading' ? [] : share === 1 ? [t`파일을 확인하고 있어요`] : x.perSec > 0 ? [t`초당 ${(x.perSec / 1e6).toFixed(1)}MB`, left((x.bytes - x.done) / x.perSec)] : [])].join(' · ');
    };
    live(p);
    const pace = (value, text) => el('button.chip', { type: 'button', text, 'aria-pressed': String(p.pace === value), onclick: () => void act(`${p.id}/install`, { pace: value }) });
    const hot = p.reason === 'hotspot', lost = p.reason === 'offline';
    return [line, words,
      hot ? el('p.models-say', { text: t`폰 핫스팟이라 멈췄어요` }) : null,
      lost ? el('p.models-say', { text: t`연결을 기다리고 있어요` }) : null,
      p.error ? el('p.models-say', { role: 'alert', text: t(p.error.message) }) : null,
      el('div.row', {},
        hot ? button('button.btn.main', t`그래도 받기`, () => void act(`${p.id}/install`, { allowMetered: true })) : null,
        lost ? button('button.btn.main', t`지금 다시`, () => void act(`${p.id}/install`)) : null,
        moving || hot || lost ? button('button.btn', t`잠깐 멈춤`, () => void act(`${p.id}/pause`)) : button('button.btn.main', t`이어 받기`, () => void act(`${p.id}/install`)),
        moving ? el('div.chips', { role: 'group', 'aria-label': t`받는 빠르기` }, pace('fast', t`빠르게`), pace('gentle', t`천천히`)) : null,
        moving || hot || lost ? null : removeButton(p)),
      hot ? el('p.models-quiet', { text: t`다른 와이파이에 연결하면 저절로 이어져요.` }) : moving || lost ? el('p.models-quiet', { text: t`창을 닫아도 계속 받아요. 앱을 끝내면 다음에 켤 때 이어져요.` }) : null];
  }

  /** Only rebuilt when something other than the amount changes, so the focus stays where it is during a download. */
  function paintStage() {
    const p = info.packs.find((x) => x.id === chosen), busy = info.packs.some((x) => x.id !== chosen && (x.state === 'downloading' || x.reason));
    const key = [p.id, p.state, p.reason, p.error?.code, p.pace, p.fits, info.active, busy].join();
    if (key === shown) { live?.(p); return; }
    shown = key; live = null;
    let parts;
    if (p.state === 'ready') parts = [el('div.row', {}, p.id === info.active ? null : button('button.btn.main', t`이 모델 쓰기`, () => void act('active', { pack: p.id }), !p.fits), removeButton(p))];
    else if (p.state === 'downloading' || p.state === 'paused' || (p.state === 'error' && p.done)) parts = travelling(p);
    else if (p.fits) parts = [licences(p.id), p.error ? el('p.models-say', { role: 'alert', text: t(p.error.message) }) : null,
      el('div.row', {}, button('button.btn.main.big', t`받기, ${gb(p.bytes)}`, () => void act(`${p.id}/install`), busy)),
      busy ? el('p.models-quiet', { text: t`다른 모델을 받는 중이에요.` }) : null];
    else parts = [info.packs.some((x) => x.fits) ? null : el('p.models-quiet', { text: t`이 컴퓨터에서는 모델 없이 써요.` })];
    stage.replaceChildren(...parts.filter(Boolean));
  }

  function paint() { paintPacks(); paintStage(); talk.hidden = !info.active; }

  function update(next) {
    info = next; if (!manifest) return;
    chosen ??= info.active ?? info.packs.find((p) => p.state === 'downloading' || p.state === 'paused')?.id ?? info.recommended ?? info.packs[0].id;
    const { chip, memoryGB, freeDiskGB } = info.hardware;
    machine.textContent = [chip, t`메모리 ${Math.round(memoryGB)}GB`, t`빈 공간 ${Math.floor(freeDiskGB)}GB`].join(' · ');
    // Somebody who downloaded a model wants to use it; nothing else has to be pressed.
    const ready = !info.active && info.packs.find((p) => p.state === 'ready' && p.fits);
    if (ready && !asked) { asked = true; void act('active', { pack: ready.id }); }
    paint();
  }

  const offModels = on('models', (e) => { if (alive && e.packs) update(e); });
  Promise.all([api.models.manifest(), api.models.info()]).then(([m, i]) => { if (!alive) return; manifest = m; update(info ?? i); })
    .catch((e) => { if (alive) stage.replaceChildren(el('p.models-say', { role: 'alert', text: e.message })); });
  return () => { alive = false; offModels(); };
}
