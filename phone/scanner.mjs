import { scannedPairing } from './connection.mjs';

export function scanner(video, found, failed) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  let generation = 0, stream, timer;
  function stop() {
    generation++;
    clearTimeout(timer);
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    video.srcObject = null;
    canvas.width = canvas.height = 1;
  }
  async function start() {
    stop();
    const id = generation;
    try {
      const candidate = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
      if (id !== generation) {
        for (const track of candidate.getTracks()) track.stop();
        return;
      }
      stream = candidate;
      video.srcObject = stream;
      await video.play();
      function read() {
        if (id !== generation) return;
        if (!document.hidden && video.readyState >= 2) {
          const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
          const width = Math.max(1, Math.round(video.videoWidth * scale)), height = Math.max(1, Math.round(video.videoHeight * scale));
          if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
          try {
            context.drawImage(video, 0, 0, width, height);
            const result = globalThis.jsQR(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: 'dontInvert' });
            const pairing = scannedPairing(result?.data, new URL(location.href));
            if (pairing) { stop(); found(pairing); return; }
          } catch { stop(); failed(false); return; }
        }
        timer = setTimeout(read, 180);
      }
      read();
    } catch (error) {
      if (id === generation) { stop(); failed(error.name === 'NotAllowedError'); }
    }
  }
  return { start, stop };
}
