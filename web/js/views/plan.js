// The calendar.
import { t } from '../../../shared/i18n.mjs';
import { el } from '../lib.js';

export function mount(root) { root.replaceChildren(el('section.plan', {}, el('h1', { text: t`달력` }))); return () => {}; }
