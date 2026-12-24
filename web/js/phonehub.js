// The Mac side of the phone link: state, commands, and buffers of what the phone measured, on the server clock.
import { on } from './events.js';
import { bendAngle, sideTilt, unwrapDeg, yawRight } from '../../shared/sensor.mjs';

export function createPhoneHub() {
  const listeners = new Set(), actions = new Set(), poses = new Set();
  const state = { connected: false, device: null, mode: null, battery: null, error: null, unc: null, caps: null, page: null, lastOrient: 0 };
  let close = null, deviceId = null, since = null, rows = [], recording = false, live = null, wanted = null, shown = null; // the last camera or sensor order and the last words, given again when the phone comes back
  let borrowed = null; // what the phone was doing before a movement needed its sensor
  const emit = () => { for (const fn of listeners) fn(state); };

  function onMessage(m) {
    if (m.type === 'link' || !m.type && m.state) {
      const connected = m.state ? m.state === 'connected' : m.connected;
      const device = m.device;
      if (!connected || device?.id !== deviceId || device?.since !== since) {
        Object.assign(state, { error: null, caps: null, page: null, battery: null, unc: null, lastOrient: 0 });
      }
      deviceId = device?.id;
      since = device?.since;
      Object.assign(state, { connected, device: device?.name ?? device ?? null, mode: m.mode });
      emit();
    }
    else if (m.type === 'hello') { state.caps = m.caps; state.page = m.page ?? 2; state.mode = m.mode; emit(); if (wanted) void cmd(wanted); if (shown) void cmd(shown); }
    else if (m.type === 'mode') { state.mode = m.mode; emit(); }
    else if (m.type === 'sync') { state.unc = m.unc; emit(); }
    else if (m.type === 'state') { state.battery = m.battery; state.error = m.error; emit(); }
    else if (m.type === 'remote') {
      const took = [...actions].map((fn) => fn(m.action, m.value)), ok = took.includes(true);
      if (m.id !== undefined) void cmd({ type: 'ack', id: m.id, ok, ...(ok ? {} : { reason: took.includes('busy') ? 'busy' : 'idle' }) }); // stop and pain are confirmed to the hand that pressed them
    }
    else if (m.type === 'pose' || m.type === 'noperson') { for (const fn of poses) fn(m); }
    else if (m.type === 'orient' && Array.isArray(m.rows)) { state.lastOrient = performance.now(); if (recording) rows.push(...m.rows); live?.(m.rows); }
  }
  const cmd = (c) => fetch('/api/phone/cmd', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App': '1' }, body: JSON.stringify(c),
  }).then(response => response.ok, () => false);

  return {
    state,
    open() { close ??= on('phone', onMessage); },
    close() { close?.(); close = null; },
    onState(fn) { listeners.add(fn); fn(state); return () => listeners.delete(fn); },
    onAction(fn) { actions.add(fn); return () => actions.delete(fn); },
    onPose(fn) { poses.add(fn); return () => poses.delete(fn); },
    cmd,
    /** What the screen says now: { title, big, text, move }. null: nothing runs any more. */
    show(words) { shown = words && { type: 'show', ...words }; if (state.connected) void cmd(shown ?? { type: 'show' }); },
    beep: (n = 1) => { if (state.connected) void cmd({ type: 'beep', n }); },
    async camera(on, { captureId = '', view = 'right', fps = 15 } = {}) {
      if (!on) wanted = { type: 'record', on, view, fps };
      if (!state.connected) return false;
      if (on && state.mode !== 'camera') await cmd({ type: 'mode', mode: 'camera' });
      return cmd(wanted = { type: 'record', on, captureId, view, fps });
    },
    /** Turns the phone into a level or turn sensor. Returns false when no phone is linked. */
    async sensor(on, { kind = 'yaw', placement = 'sacrum', captureId = '' } = {}) {
      if (!on) wanted = { type: 'sensor', on, kind, placement };
      if (!state.connected) return false;
      if (on && state.mode !== 'sensor') { borrowed = state.mode; if (await cmd({ type: 'mode', mode: 'sensor' })) state.mode = 'sensor'; }
      const sent = await cmd(wanted = { type: 'sensor', on, captureId, kind, placement }), back = on ? null : borrowed;
      if (!on) borrowed = null;
      if (back && state.mode === 'sensor') await cmd({ type: 'mode', mode: back }); // unless a hand chose something else meanwhile
      return sent;
    },
    startRows() { rows = []; recording = true; },
    stopRows() { recording = false; const r = rows; rows = []; return r; },
    alive: () => state.connected && performance.now() - state.lastOrient < 1500,
    onRows(fn) { live = fn; return () => { live = null; }; },
  };
}

/** Raw orientation rows -> [[tServer, yawRightDeg]] with turns unwrapped, zero at the first row. */
export function yawSeries(rows) {
  if (!rows.length) return [];
  const q0 = rows[0].slice(1); let prev = 0;
  return rows.map((r) => { prev = unwrapDeg(prev, yawRight(q0, r.slice(1))); return [r[0], prev]; });
}
export { bendAngle, sideTilt };
