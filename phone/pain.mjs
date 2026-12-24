// How much it hurts: the bob of the plumb line is the handle, from not at all to the worst. Until it was moved it hangs above the scale and means nothing.
import { t } from '../shared/i18n.mjs';
import { el } from '../web/js/lib.js';
import { icon } from '../web/js/icons.js';
import { thread } from './art.mjs';

/** host gets the scale and the reading, which take their places in the grid around it. changed(): the value is another one. */
export function painScale(host, { label, id, changed }) {
  const input = el('input', { type: 'range', min: 0, max: 10, step: 1, value: 5, 'aria-label': label }), number = el('p.number', { 'aria-hidden': 'true' }), word = el('p.pain-word', { id });
  let value = null;
  function paint() {
    const words = [t`안 아파요`, t`조금 아파요`, t`꽤 아파요`, t`많이 아파요`, t`가장 아파요`], open = value === null;
    number.textContent = open ? '' : value;
    word.textContent = open ? t`추를 옆으로 밀어 보세요` : words[value === 0 ? 0 : value === 10 ? 4 : Math.ceil(value / 3)];
    input.setAttribute('aria-valuetext', open ? t`아직 고르지 않았어요` : value + ', ' + word.textContent);
    host.toggleAttribute('data-open', open);
    host.style.setProperty('--at', (value ?? 5) / 10);
  }
  function set(next) { value = Number(next); input.value = value; paint(); changed(); }
  const scale = el('div.scale', {}, thread(), el('span.pull', { 'aria-hidden': 'true' }, icon('back', 28), icon('next', 28)), input,
    el('span.ends', { 'aria-hidden': 'true' }, el('b', { text: '0' }), el('b', { text: '10' })));
  // A finger may take the line anywhere: on an iPhone a range answers only on its own small handle.
  const follow = event => { const { left, width } = scale.getBoundingClientRect(); set(Math.min(10, Math.max(0, Math.round((event.clientX - left) / width * 10)))); };
  scale.addEventListener('pointerdown', event => { scale.setPointerCapture(event.pointerId); follow(event); });
  scale.addEventListener('pointermove', event => { if (scale.hasPointerCapture(event.pointerId)) follow(event); });
  input.addEventListener('input', () => set(input.value));
  host.classList.add('pain'); host.append(scale, el('div.reading', {}, number, word)); paint();
  return { input, get value() { return value; }, reset() { value = null; input.value = 5; paint(); } };
}
