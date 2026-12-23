// Turns camera pictures into measurement frames. One loop, one task at a time.
import { LM, NEED } from '../../shared/landmarks.mjs';
import { faceAngles, frameGate, frontalFeatures, poseHeadYaw, sagittalFeatures, standingScale, trunkLengthPx } from '../../shared/features.mjs';
import { averageFlipped, faceGate, readFace } from '../../shared/jaw.mjs';
import { createRegionTracker, toGray } from '../../shared/flow.mjs';
import { median } from '../../shared/geometry.mjs';

/** Shoulder-point width as a share of height. Only used until a standing capture has measured the person's own value. */
const SHOULDER_SHARE = 0.195;
const RING_MS = 1500;
/** After so many pictures in a row without a mirror partner there is none to wait for. */
const LONE = 20;

function sampler(size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d', { willReadFrequently: true, alpha: false });
  return { size, canvas: c, grab(video, r) { x.drawImage(video, r.x, r.y, r.s, r.s, 0, 0, size, size); return c; }, gray() { return toGray(x.getImageData(0, 0, size, size).data, size, size); } };
}

/** Follows the skin on each side of the chest at full camera resolution. */
function createChest(video, lm, w, h) {
  const P = (i) => ({ x: lm[i].x * w, y: lm[i].y * h }), sL = P(LM.shoulderL), sR = P(LM.shoulderR);
  const width = Math.abs(sL.x - sR.x), mx = (sL.x + sR.x) / 2, my = (sL.y + sR.y) / 2, s = Math.max(48, width * 0.44);
  const make = (sh) => {
    const box = { x: mx + (sh.x - mx) * 0.52 - s / 2, y: my + width * 0.34 - s / 2, s }, smp = sampler(160);
    smp.grab(video, box);
    const tr = createRegionTracker(smp.gray(), { corners: { margin: 12 } });
    return { box, points: tr.points.length, update() { smp.grab(video, box); const r = tr.update(smp.gray()); return { dx: r.dx * (s / 160), dy: r.dy * (s / 160), ok: r.ok, n: r.n }; } };
  };
  return { R: make(sR), L: make(sL) };
}

export function createTracker({ video, vision, heightCm = 175, body = {} }) {
  const listeners = new Set();
  let task = null, handle = null, running = false, k = 1, ring = [], crop = null, chest = null, fps = 0, lastT = 0, errors = 0, count = 0, arrived = 0, lone = 0, bridge = 0;
  const own = { shoulderCm: body.shoulderCm || SHOULDER_SHARE * heightCm, trunkCm: body.trunkCm || null };
  const head = sampler(384);
  const rvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

  const shoulderPx = (lm, w) => Math.abs(lm[LM.shoulderL].x - lm[LM.shoulderR].x) * w;

  /** The head's turn from the face model, or null. Seen twice like the body: alone, the model reads one side larger than the other and loses the face there sooner. */
  function headFace(lm, w, h, t) {
    const pts = [LM.nose, LM.earL, LM.earR].map((i) => lm[i]), cx = (pts.reduce((s, p) => s + p.x, 0) / 3) * w, cy = (pts.reduce((s, p) => s + p.y, 0) / 3) * h;
    const s = Math.max(120, (own.shoulderCm / k) * 0.95), yaw = (r) => (r?.matrix ? faceAngles(r.matrix).yaw : null);
    if (!crop || Math.hypot(crop.x + crop.s / 2 - cx, crop.y + crop.s / 2 - cy) > crop.s * 0.12 || Math.abs(crop.s - s) > s * 0.2) crop = { x: cx - s / 2, y: cy - s / 2, s };
    const a = yaw(vision.face(head.grab(video, crop), t)); if (!task.average) return a;
    const b = yaw(vision.faceFlipped(head.canvas, head.size, head.size, t));
    return a === null || b === null ? null : (a - b) / 2;
  }

  /**
   * The picture as it is, or averaged with its mirror image. The two differ by some degrees, and going from one to the other would pass for
   * a movement: a picture without its partner counts as lost. When there is no partner at all, one look goes on and says so (`lone`).
   */
  function look(w, h, t) {
    if (!task.average || lone > LONE) return vision.pose(video, t, w, h);
    const r = vision.poseAveraged(video, w, h, t);
    if (!r) return r;
    lone = r.averaged ? 0 : lone + 1;
    return r.averaged ? r : null;
  }

  function bodyFrame(t) {
    const w = video.videoWidth, h = video.videoHeight, r = look(w, h, t);
    const base = { t, w, h, kind: 'body', view: task.view, shape: vision.shape ?? null };
    if (!r) return { ...base, ok: false, reason: 'no_person', missing: [], lm: null, f: null };
    const gate = frameGate(r.lm, { view: task.view, need: NEED[task.need] ?? task.need, aspect: w / h, turning: Boolean(task.turning) });
    const frontal = task.view === 'front' || task.view === 'back';
    const f = frontal ? frontalFeatures(r.lm, { view: task.view, w, h, world: r.world, cmPerPx: k }) : sagittalFeatures(r.lm, { view: task.view, w, h, cmPerPx: k });
    const out = { ...base, ok: gate.ok, reason: gate.reason, missing: gate.missing, lm: r.lm, world: r.world, f, averaged: Boolean(r.averaged), lone: Boolean(task.average) && !r.averaged };
    if (task.head) {
      // Turned far, the face is lost. The joints then go on from the last angle both knew, so that the change of source is no movement.
      const face = headFace(r.lm, w, h, t), rough = poseHeadYaw(r.world);
      if (face !== null && rough !== null) bridge += (face - rough - bridge) * 0.4;
      out.headYaw = face ?? (rough === null ? null : rough + bridge); out.headSource = face === null ? 'pose' : 'face';
    }
    if (chest) { out.chestR = chest.R.update(); out.chestL = chest.L.update(); for (const c of [out.chestR, out.chestL]) { c.dx *= k; c.dy *= k; } }
    return out;
  }

  function faceFrame(t) {
    const w = video.videoWidth, h = video.videoHeight, r = vision.face(video, t), base = { t, w, h, kind: 'face', view: 'face' };
    if (!r) return { ...base, ok: false, reason: 'no_face', face: null, j: null };
    let { j, angles } = readFace(r, w, h);
    const b = task.average ? vision.faceFlipped(video, w, h, t) : null;
    if (b) { const f = readFace(b, w, h); j = averageFlipped(j, f.j); angles = { ...angles, yaw: (angles.yaw - f.angles.yaw) / 2 }; }
    const reason = faceGate(angles, j);
    return { ...base, ok: !reason, reason, face: r.lm, j, angles, f: j };
  }

  function tick(now, meta) {
    handle = null;
    if (!running) return;
    schedule(); // first: a picture that arrives while this one is being read would be missed otherwise
    if (task && video.readyState >= 2 && video.videoWidth) {
      const t = Number.isFinite(meta?.captureTime) ? meta.captureTime : now;
      if (t > lastT) {
        if (lastT) fps = fps ? fps * 0.9 + 100 / (t - lastT) : 1000 / (t - lastT);
        lastT = t;
        try {
          const frame = task.kind === 'face' ? faceFrame(t) : bodyFrame(t);
          errors = 0; count++; arrived = performance.now();
          ring.push(frame); while (ring.length && ring[0].t < t - RING_MS) ring.shift();
          for (const fn of [...listeners]) fn(frame);
        } catch (e) { if (++errors === 5) for (const fn of [...listeners]) fn({ t, ok: false, reason: 'model_error', error: e, missing: [] }); }
      }
    }
  }
  function schedule() {
    if (!running || handle !== null) return;
    handle = rvfc ? video.requestVideoFrameCallback(tick) : requestAnimationFrame((now) => tick(now));
  }

  return {
    video,
    /** Frames read so far. It stands still when the camera or the tab does. */
    get count() { return count; },
    get failing() { return errors >= 5; },
    use(next) { vision = next; errors = 0; },
    get fps() { return fps; }, get scale() { return k; }, get body() { return { ...own }; }, get task() { return task; },
    start() { running = true; schedule(); },
    stop() { running = false; if (handle !== null) { rvfc ? video.cancelVideoFrameCallback(handle) : cancelAnimationFrame(handle); handle = null; } },
    /** task: { kind:'body'|'face', view, need, average, head, turning } or null to rest the models. */
    async setTask(next) {
      if (next?.average && next.kind !== 'face') await vision.prepareAverage();
      if (next?.kind === 'face') await (next.average ? vision.prepareFaceAverage() : vision.prepareFace());
      if (next?.head) await (next.average ? vision.prepareFaceAverage() : vision.prepareFace());
      task = next; ring = []; crop = null; chest = null; lone = 0; bridge = 0;
    },
    onFrame(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** The last frames, or nothing when the camera has stopped: an old picture must not pass for a person standing still. */
    recent: (ms = 1000) => { if (performance.now() - arrived > RING_MS) return []; const t = ring.at(-1)?.t ?? 0; return ring.filter((x) => x.t >= t - ms); },
    /** Sets centimetres per pixel from the last second. Standing also learns the person's own shoulder width. */
    calibrate(kind) {
      const ok = ring.filter((x) => x.ok && x.lm);
      if (!ok.length) return null;
      if (kind === 'standing') {
        const v = median(ok.map((x) => standingScale(x.lm, x.view === 'back' ? 'back' : 'front', x.w, x.h, heightCm)).filter(Boolean));
        if (!v) return null;
        k = v;
        if (ok[0].view === 'front' || ok[0].view === 'back') { own.shoulderCm = median(ok.map((x) => shoulderPx(x.lm, x.w))) * k; own.trunkCm = median(ok.map((x) => trunkLengthPx(x.lm, x.view, x.w, x.h))) * k; }
      } else k = own.shoulderCm / median(ok.map((x) => shoulderPx(x.lm, x.w)));
      return k;
    },
    startChest() { const f = ring.findLast((x) => x.ok && x.lm); if (!f) return null; chest = createChest(video, f.lm, f.w, f.h); return { R: chest.R.points, L: chest.L.points, boxes: [chest.R.box, chest.L.box] }; },
    stopChest() { chest = null; },
  };
}

/** Did the camera move? Compares the picture's corners with a reference taken earlier. Pixels at full resolution. */
export function createCameraWatch(video) {
  const W = 480, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true, alpha: false });
  let ref = null, size = null;
  const grab = () => { size = { w: video.videoWidth, h: video.videoHeight }; c.width = W; c.height = Math.round((W * size.h) / size.w); x.drawImage(video, 0, 0, c.width, c.height); return toGray(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height); };
  return {
    /** person: landmark list or null; the area around the person is left out. */
    set(person) {
      const g = grab(); let mask = null;
      if (person) {
        const xs = person.map((p) => p.x * c.width), pad = c.width * 0.08, lo = Math.min(...xs) - pad, hi = Math.max(...xs) + pad;
        mask = (px) => px < lo || px > hi;
      }
      ref = createRegionTracker(g, { max: 40, minPoints: 6, corners: { mask, minDist: 14, margin: 12 } });
      return ref.points.length;
    },
    check() {
      if (!ref || ref.points.length < 6) return { known: false, moved: false, px: 0 };
      const r = ref.update(grab());
      const px = Math.hypot(r.dx, r.dy) * (size.w / W);
      return { known: true, moved: !r.ok || px > 4, px: r.ok ? px : null };
    },
  };
}
