// A second eye beside or behind the person while they face the Mac: another Mac camera (the iPhone as Continuity Camera)
// or the phone page. Its picture is never shown or stored; only landmarks and side-view numbers are kept.
import { frameGate, sagittalFeatures, standingScale } from '../../shared/features.mjs';
import { NEED } from '../../shared/landmarks.mjs';
import { median } from '../../shared/geometry.mjs';
import { summarizeSecondSide } from '../../shared/measure.mjs';
import { serverTime } from './api.js';

const POINTS = { right: NEED.sideR, left: NEED.sideL, back: NEED.fullbody };

function phoneFrames(messages, view, heightCm, t0) {
  const list = messages.filter((m) => m.ts >= t0).map((m) => ({ ts: m.ts, w: m.w, h: m.h, lm: m.lm ? Array.from({ length: 33 }, (_, i) => ({ x: m.lm[i * 4], y: m.lm[i * 4 + 1], z: m.lm[i * 4 + 2], visibility: m.lm[i * 4 + 3] })) : null }));
  const gate = (x) => frameGate(x.lm, { view, need: POINTS[view], aspect: x.w / x.h });
  const k = median(list.filter((x) => x.lm && gate(x).ok).slice(0, 20).map((x) => standingScale(x.lm, 'front', x.w, x.h, heightCm)).filter(Boolean)) ?? 1;
  return list.map((x) => { const g = x.lm ? gate(x) : { ok: false, reason: 'no_person' }; return { t: x.ts - t0, ok: g.ok, reason: g.reason, lm: x.lm, w: x.w, h: x.h, f: x.lm && view !== 'back' ? sagittalFeatures(x.lm, { view, w: x.w, h: x.h, cmPerPx: k }) : null }; });
}

/** Returns null when there is no second eye. start() begins a recording and returns stop() -> { rec, source, view }. */
export function createSecond({ rig, phone, config }) {
  const view = config.secondView ?? 'right', source = rig ? 'second' : phone?.state.connected && phone.state.mode === 'camera' ? 'phone' : null;
  if (!source) return null;
  return {
    view, source,
    start() {
      const p0 = performance.now(), startedAt = serverTime(p0), frames = [], messages = []; let off;
      if (rig) { rig.tracker.calibrate('standing'); off = rig.tracker.onFrame((x) => { if (x.t >= p0) frames.push({ ...x, t: x.t - p0 }); }); }
      else { off = phone.onPose((m) => messages.push(m)); void phone.camera(true, { captureId: 'live', view }); }
      return () => { off(); if (!rig) void phone.camera(false, { view }); return { source, view, rec: { startedAt, t0: p0, frames: rig ? frames : phoneFrames(messages, view, config.heightCm ?? 175, startedAt) } }; };
    },
  };
}

/** Side numbers are kept under names of their own. A view from behind is kept as landmarks only: this camera has its own tilt. */
export function secondSummary({ view, rec }, kind) {
  const side = view !== 'back', s = summarizeSecondSide(side ? rec.frames : [], {});
  const ok = rec.frames.filter((x) => x.ok).length, forward = side ? rec.frames.filter((x) => x.ok).map((x) => x.f.trunk_forward).filter(Number.isFinite) : [];
  const quality = side ? s.quality : { level: ok >= 15 ? 'ok' : 'bad', reasons: ok >= 15 ? [] : ['too_few_frames'], validRatio: rec.frames.length ? ok / rec.frames.length : 0, n: ok };
  return { stepId: kind === 'static' && side ? `static_${view}` : `second_${kind}`, quality, metrics: kind === 'static' && side ? s.metrics : {}, detail: forward.length ? { trunkForwardMax: Math.round(Math.max(...forward)) } : {} };
}
