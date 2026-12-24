import { BONES, LM, NEED, missingPoints, regionNames } from '../shared/landmarks.mjs';
import { epoch } from './connection.mjs';

import { t } from '../shared/i18n.mjs';

const asset = name => new URL('../vendor/' + name, import.meta.url).href;
const models = [
  { delegate: 'GPU', name: 'full' },
  { delegate: 'CPU', name: 'full' },
  { delegate: 'CPU', name: 'lite' },
];
const fullBody = [...NEED.fullbody, LM.wristL, LM.wristR, LM.toeL, LM.toeR];
/** What to change so that the whole body is in the picture. */
function advice(missing) {
  const names = regionNames(missing);
  if (!names.length) return t`전신이 보여요`;
  if (names.includes('머리') && names.includes('발')) return t`머리와 발이 안 보여요`;
  if (names.includes('머리')) return t`머리가 안 보여요`;
  if (names.includes('발')) return t`발이 안 보여요`;
  return t`몸이 다 안 보여요`;
}
const round = (value, scale) => Math.round(value * scale) / scale;

export function createCamera({ enqueue, changed }) {
  const video = document.querySelector('#video');
  const preview = document.querySelector('#preview');
  const canvas = document.querySelector('#skeleton');
  const ctx = canvas.getContext('2d');
  const start = document.querySelector('#camera-start');
  const flip = document.querySelector('#camera-flip');
  const frameCallback = typeof video.requestVideoFrameCallback === 'function';
  let facing = 'environment';
  let actualFacing = facing;
  let stream;
  let generation = 0;
  let pending = false;
  let wantsCamera = false;
  let detector;
  let modelIndex = 0;
  let assets;
  let frameId;
  let lastFrame = -Infinity;
  let lastVideoTime = -1;
  let lastSent = -Infinity;
  let record = false;
  let fpsLimit = 15;
  let fps = 0;
  let error = null, refused = false;
  let status = { text: '', tone: '' };
  let next = '', same = 0;

  function statusText(text, tone = '') {
    if (status.text === text && status.tone === tone) return;
    status = { text, tone };
    changed();
  }
  /** What the picture shows, once it has said the same for five pictures: words that flicker cannot be read from two metres away. */
  function seen(text, tone) {
    same = text === next ? same + 1 : 1;
    next = text;
    if (same >= 5) statusText(text, tone);
  }

  async function loadDetector(from = 0) {
    assets ??= import('../vendor/mediapipe/vision_bundle.mjs').then(async vision => ({
      PoseLandmarker: vision.PoseLandmarker,
      files: await vision.FilesetResolver.forVisionTasks(asset('mediapipe/wasm')),
    })).catch(error => {
      assets = undefined;
      throw error;
    });
    const { PoseLandmarker, files } = await assets;
    for (let index = from; index < models.length; index++) {
      const { delegate, name } = models[index];
      try {
        const loaded = await PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: asset(`models/pose_landmarker_${name}.task`), delegate },
          runningMode: 'VIDEO', numPoses: 1,
        });
        return { loaded, index };
      } catch {
        // GPU setup and model availability vary by browser and device.
      }
    }
    throw new Error(t`자세를 읽지 못했어요.`);
  }

  function draw(points, w, h) {
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);
    if (!points) return;
    ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--accent').trim();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(2, Math.min(w, h) / 160);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [i, j] of BONES) {
      const a = points[i], b = points[j];
      if (a.visibility < .45 || b.visibility < .45) continue;
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
    }
    ctx.stroke();
    for (const point of points) {
      if (point.visibility < .45) continue;
      ctx.beginPath();
      ctx.arc(point.x * w, point.y * h, ctx.lineWidth * 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  async function recoverModel(id) {
    detector?.close();
    detector = undefined;
    statusText(t`다시 보고 있어요`);
    try {
      const { loaded, index } = await loadDetector(modelIndex + 1);
      if (id !== generation) {
        loaded.close();
        return;
      }
      detector = loaded;
      modelIndex = index;
      schedule(id);
    } catch {
      if (id === generation) fail(t`자세를 읽지 못했어요.`, true);
    }
  }

  function schedule(id) {
    const callback = (now, info) => {
      frameId = undefined;
      if (id !== generation || !detector) return;
      if (document.hidden || video.readyState < 2 || now - lastFrame < 1000 / 15 - 8 ||
          (!frameCallback && video.currentTime === lastVideoTime)) {
        schedule(id);
        return;
      }
      const rate = 1000 / (now - lastFrame);
      if (Number.isFinite(lastFrame)) fps = fps === 0 ? rate : .85 * fps + .15 * rate;
      lastFrame = now;
      lastVideoTime = video.currentTime;
      const w = video.videoWidth, h = video.videoHeight;
      const capture = Number.isFinite(info?.captureTime) ? info.captureTime : now;
      const capturedAt = epoch(capture);
      let result;
      try {
        result = detector.detectForVideo(video, now);
      } catch {
        void recoverModel(id);
        return;
      }
      const lm = result.landmarks?.[0];
      const wl = result.worldLandmarks?.[0];
      draw(lm, w, h);
      if (lm?.length === 33) {
        const missing = missingPoints(lm, fullBody);
        seen(advice(missing), missing.length ? 'warn' : 'good');
        if (record && wl?.length === 33 && now - lastSent >= 1000 / fpsLimit) {
          enqueue({
            type: 'pose', w, h, facing: actualFacing,
            lm: lm.flatMap(({ x, y, z, visibility }) => [x, y, z, visibility].map(v => round(v, 1e4))),
            wl: wl.flatMap(({ x, y, z }) => [x, y, z].map(v => round(v, 1e3))),
          }, capturedAt);
          lastSent = now;
        }
      } else {
        seen(t`사람이 안 보여요`, 'empty');
        if (record && now - lastSent >= 1000 / fpsLimit) {
          enqueue({ type: 'noperson' }, capturedAt);
          lastSent = now;
        }
      }
      schedule(id);
    };
    frameId = frameCallback ? video.requestVideoFrameCallback(callback) : requestAnimationFrame(callback);
  }

  function releaseTrack() {
    generation++;
    if (frameId !== undefined) {
      if (frameCallback) video.cancelVideoFrameCallback(frameId);
      else cancelAnimationFrame(frameId);
      frameId = undefined;
    }
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = undefined;
    video.srcObject = null;
    preview.hidden = true;
    pending = false;
    fps = 0;
    lastFrame = -Infinity;
    lastVideoTime = -1;
  }

  function fail(text, modelFailure = false) {
    const hasVideo = modelFailure && stream?.getVideoTracks().some(track => track.readyState === 'live');
    if (!hasVideo) releaseTrack();
    pending = false;
    wantsCamera = hasVideo;
    error = text;
    start.disabled = false;
    start.hidden = false;
    start.textContent = t`다시 켜기`;
    flip.disabled = false;
    flip.hidden = !hasVideo;
    if (hasVideo) draw(null, video.videoWidth, video.videoHeight);
    statusText(text, 'warn');
    changed();
  }

  /** The phone took the camera away, by a call or in the background. Asking again takes a tap: an iPhone would put its question over whatever is on the screen. */
  function gone() {
    fail(t`카메라가 꺼졌어요`);
  }

  async function open() {
    if (document.hidden || pending) return;
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      fail(t`맥 화면의 QR을 다시 찍으세요.`);
      return;
    }
    releaseTrack();
    const id = generation;
    pending = true;
    wantsCamera = true;
    error = null;
    refused = false;
    start.disabled = true;
    flip.disabled = true;
    statusText(t`카메라를 켜고 있어요`);
    try {
      const candidate = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      });
      if (id !== generation) {
        for (const track of candidate.getTracks()) track.stop();
        return;
      }
      stream = candidate;
      const track = stream.getVideoTracks()[0];
      const reportedFacing = track.getSettings().facingMode;
      actualFacing = ['environment', 'user'].includes(reportedFacing) ? reportedFacing : facing;
      track.addEventListener('ended', () => {
        if (id === generation && !document.hidden) gone();
      }, { once: true });
      video.srcObject = stream;
      preview.dataset.facing = actualFacing;
      await video.play();
      if (id !== generation) return;
      preview.hidden = false;
      statusText(t`잠시만 기다리세요`);
      if (!detector) {
        const { loaded, index } = await loadDetector();
        if (id !== generation) {
          loaded.close();
          return;
        }
        detector = loaded;
        modelIndex = index;
      }
      pending = false;
      start.hidden = true;
      flip.hidden = false;
      flip.disabled = false;
      changed();
      schedule(id);
    } catch (err) {
      if (id !== generation) return;
      if (preview.hidden) {
        refused = err.name === 'NotAllowedError';
        fail(refused
          ? t`카메라를 허용해 주세요.`
          : t`카메라를 쓰는 다른 앱을 닫으세요.`);
      } else fail(t`자세를 읽지 못했어요.`, true);
    }
  }

  start.textContent = t`카메라 켜기`;
  flip.textContent = t`카메라 돌리기`;
  start.addEventListener('click', () => void open());
  flip.addEventListener('click', () => {
    facing = facing === 'environment' ? 'user' : 'environment';
    void open();
  });

  return {
    open,
    get refused() { return refused; },
    get running() { return !preview.hidden; },
    get status() { return status; },
    leave() {
      wantsCamera = false;
      record = false;
      releaseTrack();
      detector?.close();
      detector = undefined;
      error = null;
      refused = false;
      start.hidden = false;
      start.disabled = false;
      start.textContent = t`카메라 켜기`;
      flip.hidden = true;
      status = { text: '', tone: '' };
    },
    resume() {
      if (!wantsCamera) return;
      if (pending) return;
      if (!stream?.getVideoTracks().some(track => track.readyState === 'live')) { gone(); return; }
      video.srcObject = null; // an iPhone may show black after a lock although the camera runs: taking the picture anew helps
      video.srcObject = stream;
      void video.play().catch(gone);
      if (detector && !pending) { if (frameId !== undefined) (frameCallback ? video.cancelVideoFrameCallback(frameId) : cancelAnimationFrame(frameId)); schedule(generation); }
    },
    record(on, requestedFps) {
      record = on;
      fpsLimit = Number.isFinite(requestedFps) ? Math.max(1, Math.min(15, requestedFps)) : 15;
    },
    state: () => ({ fps: Math.round(fps * 10) / 10, error }),
  };
}
