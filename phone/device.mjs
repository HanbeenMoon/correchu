// What the phone itself does for a visit: a sound, a screen that stays on, a word about what was refused.
import { t } from '../shared/i18n.mjs';

const agent = navigator.userAgent;
export const ios = /iPhone|iPad|iPod/.test(agent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
export const android = /Android/.test(agent);
/** Every browser of an iPhone can put a page on the home screen, each from a menu of its own. */
export const browser = ios ? { CriOS: 'Chrome', FxiOS: 'Firefox', EdgiOS: 'Edge' }[agent.match(/CriOS|FxiOS|EdgiOS/)?.[0]] ?? 'Safari' : '';
const system = agent.match(/ OS (\d+)_(\d+)/);
/** The other browsers can since iOS 16.4. An iPad does not say which it has. */
export const canAdd = ios && (browser === 'Safari' || !system || Number(system[1]) * 100 + Number(system[2]) >= 1604);
export const safari = ios && browser === 'Safari' && Number(agent.match(/Version\/(\d+)/)?.[1] ?? 27);
export const standalone = () => Boolean(navigator.standalone || matchMedia('(display-mode: standalone)').matches);

let audio = null;
/** Only a touch may switch the sound on, and after a call or a lock it has to be done again. */
export function unlock() {
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    if (audio?.state === 'closed') audio = null;
    audio ??= new Context();
    if (audio.state !== 'running') void audio.resume().catch(() => {});
  } catch { /* the screen says it too */ }
}
export function beep(count = 1, pitch = 740) {
  if (audio?.state !== 'running') return;
  for (let i = 0; i < Math.min(8, Math.max(1, Math.round(count) || 1)); i++) {
    const start = audio.currentTime + .03 + i * .22;
    const sound = audio.createOscillator(), volume = audio.createGain();
    sound.frequency.value = pitch;
    sound.connect(volume).connect(audio.destination);
    volume.gain.setValueAtTime(.12, start);
    volume.gain.exponentialRampToValueAtTime(.001, start + .14);
    sound.start(start);
    sound.stop(start + .15);
  }
}

/** Keeps the screen on while wants() says so. The lock ends whenever the page is hidden. */
export function wakeful(wants, changed) {
  let lock = null, pending = false, lost = false;
  return {
    get lost() { return lost; },
    seen() { lost = false; },
    async check() {
      if (document.hidden || !wants()) {
        if (lock) { const old = lock; lock = null; await old.release().catch(() => {}); }
        lost = false;
        return;
      }
      if (pending || lock && !lock.released || lost) return;
      pending = true;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (document.hidden || !wants()) { await next.release(); return; }
        lock = next;
        next.addEventListener('release', () => { if (lock !== next) return; lock = null; lost = !document.hidden; if (lost) changed(); }, { once: true });
      } catch { lost = !document.hidden && wants(); changed(); } finally { pending = false; }
    },
  };
}

/** Where a refused camera or sensor is allowed again. An iPhone asks an app on the home screen anew at every start. */
export function wayOut(what) {
  const camera = what === 'camera';
  if (ios && standalone()) return t`앱을 완전히 닫았다 다시 열면 또 물어봐요.`;
  if (ios) return camera ? t`아이폰 설정 > 앱 > ${browser} > 카메라에서 허용하세요.` : t`이 페이지를 닫았다 다시 열면 또 물어봐요.`;
  if (!android) return t`브라우저 설정에서 허용하세요.`;
  if (!camera) return t`크롬 설정 > 사이트 설정 > 동작 센서에서 켜세요.`;
  return standalone() ? t`앱 아이콘을 길게 눌러 앱 정보 > 권한에서 켜세요.` : t`주소 옆 단추 > 권한에서 카메라를 켜세요.`;
}
