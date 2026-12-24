// A movement of the person's own.
import { t } from '../../../shared/i18n.mjs';
import { el } from '../lib.js';

export function mount(root) { root.replaceChildren(el('section.mine', {}, el('h1', { text: t`내 운동` }))); return () => {}; }
