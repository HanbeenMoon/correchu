// Camera, models and tracker opened together, and closed together.
import { t } from '../../shared/i18n.mjs';
import { cameraHelp, openCamera } from './camera.js';
import { createCameraWatch, createTracker } from './tracker.js';
import { createVision } from './vision.js';

export async function openRig({ config, second = false }) {
  const video = document.createElement('video'); video.playsInline = true; video.muted = true;
  let camera, vision, lock = null, closed = false;
  const open = async () => { try { camera = await openCamera(video, { deviceId: second ? config.secondCameraId : config.cameraId }); } catch (e) { throw Object.assign(e, { help: cameraHelp(e) }); } };
  await open();
  const load = async () => {
    try { vision = await createVision({ model: second ? 'lite' : config.model ?? 'full', face: !second, shape: !second }); } catch (e) {
      camera.close();
      throw Object.assign(e, { help: { title: t`움직임을 읽는 부분이 열리지 않아요`, steps: [t`앱을 껐다 켜 주세요.`, String(e.message ?? e)] } });
    }
  };
  await load();
  const tracker = createTracker({ video, vision, heightCm: config.heightCm ?? 175, body: config.body ?? {} });
  const watch = createCameraWatch(video);
  const wake = async () => { try { if (!closed && document.visibilityState === 'visible') lock = await navigator.wakeLock?.request('screen'); } catch { /* the screen may dim; not fatal */ } };
  const onVisible = () => { void wake(); };
  if (!second) { await wake(); document.addEventListener('visibilitychange', onVisible); }
  tracker.start();
  return {
    video, tracker, watch,
    get camera() { return camera; }, get vision() { return vision; },
    /** Lets go of the camera while nobody looks; reopen() brings it back. */
    rest() { tracker.stop(); camera.close(); },
    /**
     * Camera and model again after they went away: unplugged, taken by another app, graphics lost while the Mac slept.
     * The picture element stays, so the stage keeps showing it. The step that was running has to start over.
     */
    async reopen() {
      tracker.stop(); await tracker.setTask(null); camera.close();
      await open();
      try { vision.close(); } catch { /* a broken model cannot always be closed */ }
      await load(); tracker.use(vision);
      if (closed) { camera.close(); vision.close(); return; }
      tracker.start();
    },
    /** Records the raw picture while a step runs. Only used when the owner switched it on. */
    clip() {
      const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => window.MediaRecorder?.isTypeSupported(t));
      if (!type) return null;
      const mr = new MediaRecorder(camera.stream, { mimeType: type, videoBitsPerSecond: 6e6 }), parts = [];
      mr.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      mr.start();
      return { stop: () => new Promise((res) => { const done = () => res(new Blob(parts, { type: 'video/webm' })); if (mr.state === 'inactive') { done(); return; } mr.onstop = done; mr.stop(); }) }; // a lost camera has stopped it already
    },
    close() { closed = true; document.removeEventListener('visibilitychange', onVisible); tracker.stop(); camera.close(); vision.close(); void lock?.release?.().catch(() => {}); video.remove(); },
  };
}
