// Opening a camera and explaining in plain words why it did not open.
import { BRAND } from '../../shared/brand.mjs';
import { getLang, t } from '../../shared/i18n.mjs';
import { el } from './lib.js';

const CAMERA_ERRORS = {
  NotAllowedError: { title: '카메라를 쓸 수 있게 해 주세요', steps: ['시스템 설정의 카메라 목록에서 코렉추를 켜 주세요.'], settings: true },
  NotFoundError: { title: '카메라를 못 찾았어요', steps: ['맥북 덮개를 열어 주세요.'] },
  NotReadableError: { title: '다른 앱이 카메라를 쓰고 있어요', steps: ['화상 통화 앱을 닫아 주세요.'] },
  OverconstrainedError: { title: '고른 카메라가 지금 없어요', steps: ['설정에서 카메라를 다시 골라 주세요.'] },
  insecure: { title: '이 주소에서는 카메라를 켤 수 없어요', steps: [] },
};
/** { title, steps, settings, over }: what a person can do about it. settings: the system's own camera list helps. over: trying again does not. */
export const cameraHelp = (err) => { if (document.body.hasAttribute('data-sample')) return { title: t`샘플에서는 카메라를 켜지 않아요`, steps: [t`내 운동을 할 때만 켜져요.`], settings: false, over: true }; const x = CAMERA_ERRORS[err?.name === 'SecurityError' ? 'NotAllowedError' : err?.name]; return x ? { title: t(x.title), steps: x.steps.map((s) => t(s)), settings: Boolean(x.settings) } : { title: t`카메라가 켜지지 않아요`, steps: [String(err?.message ?? '')], settings: false }; };

/** The line to look for in the system settings, drawn: the name of the app and its switch, which goes on. */
export const switchPicture = () => el('div.switch-picture', { 'aria-hidden': 'true' }, el('b', { text: t`카메라` }), el('div', {}, el('img', { src: '/css/mark.svg', alt: '' }), el('span', { text: getLang() === 'en' ? BRAND.nameEn : BRAND.name }), el('u', {}, el('i'))));

export async function listCameras() {
  const all = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
  return all.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || t`카메라 ${i + 1}` }));
}

/** Opens a camera into a video element. deviceId is a wish: if that camera is gone, the default one opens. */
export async function openCamera(video, { deviceId = '', width = 1920, height = 1080, exact = false } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('insecure'), { name: 'insecure' });
  if (window.shell && !(await window.shell.askCamera())) throw Object.assign(new Error('denied'), { name: 'NotAllowedError' }); // macOS asks once, for the app itself
  const base = { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: 30 } };
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: deviceId ? { ...base, deviceId: exact ? { exact: deviceId } : { ideal: deviceId } } : base });
  video.srcObject = stream; video.muted = true; video.playsInline = true;
  try { await video.play(); } catch (e) { for (const t of stream.getTracks()) t.stop(); video.srcObject = null; throw e; }
  const track = stream.getVideoTracks()[0], s = track.getSettings();
  return {
    stream, track, label: track.label, deviceId: s.deviceId ?? '', width: video.videoWidth || s.width, height: video.videoHeight || s.height,
    get ended() { return track.readyState === 'ended'; },
    close() { for (const t of stream.getTracks()) t.stop(); if (video.srcObject === stream) video.srcObject = null; },
  };
}

/** Mean brightness 0..255 and how uneven the light is left to right, from a tiny copy of the picture. */
const tiny = document.createElement('canvas'); tiny.width = 48; tiny.height = 27;
export function lightCheck(video) {
  const c = tiny.getContext('2d', { willReadFrequently: true }); c.drawImage(video, 0, 0, 48, 27);
  const d = c.getImageData(0, 0, 48, 27).data; let sum = 0, left = 0, right = 0;
  for (let i = 0; i < d.length; i += 4) { const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; sum += y; if ((i / 4) % 48 < 24) left += y; else right += y; }
  const n = d.length / 4;
  return { mean: sum / n, uneven: Math.abs(left - right) / (sum || 1) };
}
/** What to change about the light, or '' when it is fine. */
export const lightHint = ({ mean, uneven }) => (mean <= 55 ? t`방이 어두워요. 불을 켜 주세요` : mean >= 215 ? t`너무 밝아요. 창을 등지지 마세요` : uneven >= 0.35 ? t`한쪽만 밝아요. 창을 가려 주세요` : '');
