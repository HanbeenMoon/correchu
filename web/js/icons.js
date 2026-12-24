// Line icons, 20 x 20. Drawn for this app, one weight, no fills except where a shape needs it.
const D = {
  sound: 'M3 8v4h3l4 3.2V4.8L6 8H3zM13 7.4c1.4 1.4 1.4 3.8 0 5.2M15.3 5.2c2.6 2.6 2.6 7 0 9.6',
  mute: 'M3 8v4h3l4 3.2V4.8L6 8H3zM13.2 8l4 4M17.2 8l-4 4',
  phone: 'M6.5 2.5h7a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM9 15.2h2',
  gear: 'M10 12.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2zM10 2.6v2M10 15.4v2M2.6 10h2M15.4 10h2M4.8 4.8l1.4 1.4M13.8 13.8l1.4 1.4M4.8 15.2l1.4-1.4M13.8 6.2l1.4-1.4',
  play: 'M6.5 4.2v11.6L16 10z', pause: 'M7 4.5v11M13 4.5v11',
  flip: 'M10 3v14M7.5 6 3 14h4.5zM12.5 6l4.5 8h-4.5z', slow: 'M10 3.2a6.8 6.8 0 1 0 6.8 6.8M10 6v4l-2.6 1.6M13.4 3.9l.1 0M16 6.4l.1 0',
  wrong: 'M5.2 5.2l9.6 9.6M14.8 5.2l-9.6 9.6', out: 'M8 4.5H4.5v11h11V12M11.5 4.5h4v4M15 5l-6 6', back: 'M12 4.5 6.5 10l5.5 5.5', next: 'M8 4.5l5.5 5.5L8 15.5',
  card: 'M5.5 2.5h9a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM4.5 14l3.6-3.8 2.6 2.7 1.7-1.7 3.1 3.1M11.9 6.7a.9.9 0 1 0 .1 0',
  check: 'M4 10.5l4 4 8-9', plus: 'M10 4v12M4 10h12', minus: 'M4 10h12', updown: 'M10 3.2v13.6M6.4 6.8 10 3.2l3.6 3.6M6.4 13.2l3.6 3.6 3.6-3.6',
  turn: 'M4 8.5c1.2-1.6 3.4-2.6 6-2.6 3.9 0 7 1.9 7 4.2s-3.1 4.2-7 4.2M12.2 11.8 9.8 14.3l2.4 2.4',
  stop: 'M5.5 5.5h9v9h-9z', skip: 'M5 4.8v10.4l7-5.2zM14.6 4.8v10.4', again: 'M15.8 8.2A6.3 6.3 0 1 0 16.3 11M16.4 4.6v3.8h-3.8', chat: 'M3.5 4.5h13v9h-7l-3.5 3v-3H3.5z',
};
export function icon(name, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true', class: 'icon' })) s.setAttribute(k, v);
  p.setAttribute('d', D[name]); if (name === 'play' || name === 'stop' || name === 'skip') s.classList.add('solid'); s.append(p); return s;
}
