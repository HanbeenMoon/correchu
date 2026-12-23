// Draws the person on the screen: a plain filled outline that stands on the app's own floor, with the few lines that matter inside it.
// The camera picture itself is shown only when the person asks for it.
import { BONES, LM } from '../../shared/landmarks.mjs';

const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const LINES = [
  [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246, 33], [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466, 263], // eyes
  [70, 63, 105, 66, 107], [336, 296, 334, 293, 300], [168, 6, 197, 195, 5, 4], [98, 97, 2, 326, 327], // brows, nose
  [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185, 61], [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191, 78], // lips
];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Which joint a correction is about, and which way it asks the person to go: x to their own right, y up. */
export function cueAt(rule, dir) {
  const plus = dir === 'plus' ? -1 : 1;
  if (/^(pelvis_shift|seat_shift|hip)/.test(rule)) return { at: 'hip', x: plus, y: 0 };
  if (/^(trunk|shoulder_x)/.test(rule)) return { at: 'chest', x: plus, y: 0 };
  if (rule === 'shoulder_rise_r') return { at: 'shoulderR', x: 0, y: -1 };
  if (rule === 'shoulder_rise_l') return { at: 'shoulderL', x: 0, y: -1 };
  if (rule === 'knee_r') return { at: 'kneeR', x: 1, y: 0 };
  if (rule === 'knee_l') return { at: 'kneeL', x: -1, y: 0 };
  if (rule === 'height_drop') return { at: 'head', x: 0, y: 1 };
  if (rule === 'head_tilt') return { at: 'head', x: plus, y: 0 };
  if (rule === 'jaw_side') return { at: 'chin', x: plus, y: 0 };
  return null;
}

/**
 * place: where the person stands on the screen, in canvas pixels: { x, floor, tall }, tall = height of a standing person.
 * The picture is moved and scaled so that they stand there. While nobody has been found yet it fills the screen, as a mirror would.
 */
export function createOverlay(canvas) {
  const x = canvas.getContext('2d'), tint = document.createElement('canvas'), tx = tint.getContext('2d');
  let map = null, goal = null, locked = false, last = 0, seenAt = -Infinity, colors = null, readAt = -Infinity, held = null, heldAt = 0, far = 0;
  const css = () => { // the theme may change while the screen is open
    if (performance.now() - readAt < 1000 && colors) return colors;
    const s = getComputedStyle(document.documentElement), c = (n) => s.getPropertyValue(n).trim(); readAt = performance.now();
    return (colors = { ink: c('--ink'), quiet: c('--ink-3'), ground: c('--ground'), accent: c('--accent'), soft: c('--accent-soft') });
  };
  const whole = (f, W, H, sign) => { const s = Math.max(W / f.w, H / f.h); return { s, ax: f.w / 2, ay: f.h / 2, x: W / 2, y: H / 2, sign }; };

  /** The transform that puts this frame's person at their place. Feet stay on the floor; sitting people and faces fill the middle. */
  function wanted(f, place, W, H) {
    const sign = f.view === 'back' ? 1 : -1;
    if (f.kind === 'face') {
      if (!f.face) return whole(f, W, H, sign);
      const top = f.face[10], chin = f.face[152], tall = Math.hypot((top.x - chin.x) * f.w, (top.y - chin.y) * f.h);
      return { s: (H * .52) / Math.max(20, tall), ax: ((top.x + chin.x) / 2) * f.w, ay: ((top.y + chin.y) / 2) * f.h, x: place.x, y: H * .47, sign };
    }
    if (!f.lm || !f.ok) return whole(f, W, H, sign);
    const p = (i) => [f.lm[i].x * f.w, f.lm[i].y * f.h], ears = mid(p(LM.earL), p(LM.earR)), ankles = mid(p(LM.ankleL), p(LM.ankleR)), feet = Math.max(p(LM.ankleL)[1], p(LM.ankleR)[1]);
    const standing = feet - ears[1] > f.h * .34 && Math.min(f.lm[LM.ankleL].visibility ?? 1, f.lm[LM.ankleR].visibility ?? 1) > .4;
    if (standing) return { s: (place.tall * .87) / (feet - ears[1]), ax: ankles[0], ay: feet, x: place.x, y: place.floor - place.tall * .035, sign };
    const sh = mid(p(LM.shoulderL), p(LM.shoulderR)), hip = mid(p(LM.hipL), p(LM.hipR));
    return { s: (H * .34) / Math.max(20, hip[1] - sh[1]), ax: (sh[0] + hip[0]) / 2, ay: hip[1], x: place.x, y: H * .74, sign };
  }

  function settle(f, place, W, H, now) {
    const want = wanted(f, place, W, H), good = f.ok && !f.reason;
    if (good) {
      seenAt = now; far = locked && goal && want.s < goal.s * .9 ? far + 1 : 0; // whoever began sitting down still fits after standing up
      if (!locked || far > 5) goal = want;
    } else if (now - seenAt > 1600) { locked = false; goal = whole(f, W, H, want.sign); }
    goal ??= want; if (goal.sign !== want.sign) { goal = want; map = null; }
    if (!map) map = { ...goal };
    const k = 1 - Math.exp(-Math.min(.1, (now - last) / 1000) * 5); last = now;
    for (const n of ['s', 'ax', 'ay', 'x', 'y']) map[n] += (goal[n] - map[n]) * k;
  }

  /** A person made of round strokes, for when there is no outline from the graphics card. */
  function strokes(P, seen, color) {
    const L = P(LM.shoulderL), R = P(LM.shoulderR), hL = P(LM.hipL), hR = P(LM.hipR), wide = Math.max(Math.hypot(L[0] - R[0], L[1] - R[1]), Math.hypot(...mid(L, R).map((v, i) => v - mid(hL, hR)[i])) * .55);
    x.strokeStyle = x.fillStyle = color; x.lineCap = x.lineJoin = 'round';
    const limb = (list, w) => { const pts = list.filter(seen).map(P); if (pts.length < 2) return; x.lineWidth = wide * w; x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.stroke(); };
    // a trunk with a waist: each side runs from the shoulder in to the waist and out to the hip
    const out = (p, q, k) => [p[0] + (p[0] - q[0]) * k, p[1] + (p[1] - q[1]) * k], waist = (a, b, c) => out([a[0] + (c[0] - a[0]) * .62, a[1] + (c[1] - a[1]) * .62], [b[0] + (mid(hL, hR)[0] - b[0]) * .62, mid(L, R)[1] + (mid(hL, hR)[1] - mid(L, R)[1]) * .62], -.12);
    const [wL, wR] = [waist(L, mid(L, R), hL), waist(R, mid(L, R), hR)], [oL, oR] = [out(hL, hR, .16), out(hR, hL, .16)];
    x.lineWidth = wide * .2; x.beginPath(); x.moveTo(...L); x.lineTo(...R); x.quadraticCurveTo(...wR, ...oR); x.lineTo(...oL); x.quadraticCurveTo(...wL, ...L); x.closePath(); x.stroke(); x.fill();
    for (const side of [[LM.shoulderL, LM.elbowL, LM.wristL, LM.hipL, LM.kneeL, LM.ankleL, LM.toeL], [LM.shoulderR, LM.elbowR, LM.wristR, LM.hipR, LM.kneeR, LM.ankleR, LM.toeR]]) {
      limb(side.slice(0, 2), .24); limb(side.slice(1, 3), .18); limb(side.slice(3, 5), .34); limb(side.slice(4, 6), .24); limb(side.slice(5), .18);
    }
    const e = mid(P(LM.earL), P(LM.earR)), n = mid(L, R); x.lineWidth = wide * .24; x.beginPath(); x.moveTo(...n); x.lineTo(...e); x.stroke();
    x.beginPath(); x.ellipse(e[0], e[1] - wide * .05, wide * .23, wide * .31, 0, 0, 7); x.fill();
  }
  const line = (pts, color, width) => { x.strokeStyle = color; x.lineWidth = width; x.lineCap = x.lineJoin = 'round'; x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.stroke(); };
  const dot = (p, r, color) => { x.fillStyle = color; x.beginPath(); x.arc(...p, r, 0, 7); x.fill(); };
  function arrow(p, dx, dy, u, color) {
    const n = 46 * u, a = [p[0] + dx * 26 * u, p[1] + dy * 26 * u], b = [a[0] + dx * n, a[1] + dy * n], w = 15 * u;
    line([a, b], color, 9 * u); line([[b[0] - dx * w - dy * w, b[1] - dy * w - dx * w], b, [b[0] - dx * w + dy * w, b[1] - dy * w + dx * w]], color, 9 * u);
  }

  return {
    /** The person has taken the start position: from now on the picture stays where it is, so that every shift can be seen. */
    lock(on = true) { locked = on; }, clear() { x.clearRect(0, 0, canvas.width, canvas.height); },
    /**
     * opts: { plumb: 'ankle'|'hip'|null, refX (picture x of the aim), bandPx, tone: 'ok'|'warn', boxes, video, place, cue: { rule, dir } }
     * video: an element to show instead of the outline.
     */
    draw(f, opts = {}) {
      const W = canvas.width, H = canvas.height; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H);
      if (!f?.w || !W) return;
      const now = performance.now();
      if (f.ok && (f.lm || f.face)) { held = f; heldAt = now; } else if (held?.view === f.view && now - heldAt < 450) f = { ...held, shape: f.shape }; // one unclear picture must not make the person blink
      const C = css(), u = H / 820, place = opts.place ?? { x: W / 2, floor: H * .9, tall: H * .8 }; settle(f, place, W, H, now);
      const { s, ax, ay, sign } = map, to = (px, py) => [map.x + sign * (px - ax) * s, map.y + (py - ay) * s];
      const picture = (source) => { x.save(); x.translate(map.x, map.y); x.scale(sign * s, s); x.translate(-ax, -ay); x.drawImage(source, 0, 0, f.w, f.h); x.restore(); };
      if (opts.video) picture(opts.video);
      if (f.kind === 'face') { this.face(f, to, u, opts, C); x.globalAlpha = 1; return; }
      if (!f.lm) { x.globalAlpha = 1; return; }
      const P = (i) => to(f.lm[i].x * f.w, f.lm[i].y * f.h), seen = (i) => (f.lm[i].visibility ?? 1) >= .5;
      if (!opts.video) {
        if (f.shape) {
          if (tint.width !== W || tint.height !== H) { tint.width = W; tint.height = H; }
          tx.setTransform(1, 0, 0, 1, 0, 0); tx.globalCompositeOperation = 'source-over'; tx.clearRect(0, 0, W, H);
          tx.setTransform(sign * s, 0, 0, s, map.x - sign * ax * s, map.y - ay * s); tx.imageSmoothingQuality = 'high'; tx.drawImage(f.shape, 0, 0, f.w, f.h);
          tx.setTransform(1, 0, 0, 1, 0, 0); tx.globalCompositeOperation = 'source-in'; tx.fillStyle = f.ok ? C.ink : C.quiet; tx.fillRect(0, 0, W, H); x.drawImage(tint, 0, 0);
        } else strokes(P, seen, f.ok ? C.ink : C.quiet);
      }
      const inner = C.ground, warn = opts.tone === 'warn' ? C.accent : inner;
      const ears = mid(P(LM.earL), P(LM.earR)), chest = mid(P(LM.shoulderL), P(LM.shoulderR)), hip = mid(P(LM.hipL), P(LM.hipR)), feet = mid(P(LM.ankleL), P(LM.ankleR));
      const upright = f.view === 'front' || f.view === 'back';
      if (opts.video && !opts.plumb) for (const [a, b] of BONES) if (seen(a) && seen(b)) line([P(a), P(b)], inner, 2 * u);
      if (upright && f.ok) {
        const base = opts.plumb === 'hip' ? hip : feet, px = opts.refX === undefined ? base[0] : to(opts.refX, 0)[0];
        if (opts.plumb) {
          const end = opts.plumb === 'hip' ? hip[1] : feet[1] + 8 * u;
          if (opts.bandPx) { const b = opts.bandPx * s; x.fillStyle = C.ground; x.globalAlpha = .2; x.fillRect(px - b, 0, 2 * b, end); x.globalAlpha = 1; } // how far from the line is still fine: a lane as long as the line
          line([[px, 0], [px, end]], C.accent, 2 * u);
        }
        line([P(LM.shoulderL), P(LM.shoulderR)], inner, 3 * u); line([P(LM.hipL), P(LM.hipR)], inner, 3 * u);
        line([ears, chest, hip], warn, 4 * u); for (const q of [chest, hip]) dot(q, 6.5 * u, warn);
      } else if (f.ok) line([P(f.view === 'left' ? LM.earL : LM.earR), P(f.view === 'left' ? LM.shoulderL : LM.shoulderR), P(f.view === 'left' ? LM.hipL : LM.hipR), P(f.view === 'left' ? LM.kneeL : LM.kneeR), P(f.view === 'left' ? LM.ankleL : LM.ankleR)].filter((q) => q.every(Number.isFinite)), inner, 3.5 * u);
      for (const b of opts.boxes ?? []) { const [bx, by] = to(b.x + b.s / 2, b.y + b.s / 2); x.strokeStyle = inner; x.lineWidth = 3 * u; x.beginPath(); x.arc(bx, by, (b.s / 2) * s * .8, 0, 7); x.stroke(); }
      const c = opts.cue && cueAt(opts.cue.rule, opts.cue.dir);
      if (c) {
        const at = { hip, chest, head: [ears[0], ears[1] - 60 * u], shoulderR: P(LM.shoulderR), shoulderL: P(LM.shoulderL), kneeR: P(LM.kneeR), kneeL: P(LM.kneeL) }[c.at];
        if (at) { const wide = c.x && (c.at === 'hip' || c.at === 'chest') ? Math.abs(P(LM.shoulderL)[0] - P(LM.shoulderR)[0]) * .72 : 0, dx = c.x; arrow([at[0] + dx * wide, at[1] - (c.y < 0 ? 100 * u : 0)], dx, -c.y, u, C.accent); }
      }
      x.globalAlpha = 1;
    },
    /** A face drawn from its points: outline filled, eyes, nose and mouth as thin lines, and the line the chin should follow. */
    face(f, to, u, opts, C) {
      if (!f.face) return;
      const p = (i) => to(f.face[i].x * f.w, f.face[i].y * f.h), root = p(168), chin = p(152), a = p(33), b = p(263);
      if (!opts.video) {
        x.fillStyle = f.ok ? C.ink : C.quiet; x.beginPath(); OVAL.forEach((i, k) => (k ? x.lineTo(...p(i)) : x.moveTo(...p(i)))); x.closePath(); x.fill();
        for (const l of LINES) line(l.map(p), C.ground, 2.2 * u);
      }
      const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, len = Math.hypot(chin[0] - root[0], chin[1] - root[1]) * 1.16, way = dx < 0 ? -1 : 1;
      line([root, [root[0] - way * (dy / n) * len, root[1] + way * (dx / n) * len]], C.accent, 2.4 * u);
      line([root, chin], C.ground, 4 * u); dot(chin, 9 * u, opts.tone === 'warn' ? C.accent : C.ground);
      if (opts.cue) { const c = cueAt(opts.cue.rule, opts.cue.dir); if (c) arrow([chin[0] + c.x * 40 * u, chin[1]], c.x, 0, u, C.accent); }
    },
  };
}
