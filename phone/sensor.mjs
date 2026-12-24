import { backTiltFromBend, bendAngle, quatFromEuler, sideTilt, unwrapDeg, upInDevice, yawRight } from '../shared/sensor.mjs';
import { epoch } from './connection.mjs';

import { t } from '../shared/i18n.mjs';

export const placementText = {
  back: () => t`날개뼈 사이에 가로로 대세요`,
  low_back: () => t`허리 뒤에 가로로 대세요`,
  pelvis_flat: () => t`골반 위에 가로로 올리세요`,
  sacrum: () => t`골반 뒤에 세로로 대세요`,
  sternum: () => t`가슴 가운데에 세로로 대세요`,
  head: () => t`이마에 세로로 대세요`,
};

// The axis of the phone that points up or down when it is where it belongs: across, flat on the back, or else upright.
const AXIS = { back: 0, low_back: 0, pelvis_flat: 2 };
const FITS = Math.cos(35 * Math.PI / 180), STILL = Math.cos(2.5 * Math.PI / 180), HOLD = 1200;

export function createSensor({ enqueue, changed }) {
  const button = document.querySelector('#sensor-start');
  const output = document.querySelector('#angle');
  button.textContent = t`센서 켜기`;

  let selected = false, generation = 0;
  let permission = false;
  let motion = false;
  let listening = false;
  let timeout;
  let error = null;
  let sensing = false;
  let recording = false;
  let placement = 'low_back';
  let kind = 'tilt';
  let q0;
  let previousYaw = 0;
  let lastOrient = -Infinity;
  let lastMotion = -Infinity;
  let lastReadout = -Infinity;
  let received = false;
  let placed = false, steady = null, steadyAt = 0; // in place: turned the right way and still for a moment

  let refused = false;
  function update(failure = null, denied = false) {
    error = failure;
    refused = denied;
    changed();
  }

  function reset() {
    q0 = undefined;
    previousYaw = 0;
    output.textContent = '–';
  }

  function lift() {
    placed = false;
    steady = null;
  }

  function settle(q, now) {
    if (Math.abs(upInDevice(q)[AXIS[placement] ?? 1]) < FITS) { steady = null; return; }
    if (!steady || Math.abs(q.reduce((sum, v, i) => sum + v * steady[i], 0)) < STILL) { steady = q; steadyAt = now; return; }
    if (now - steadyAt < HOLD) return;
    placed = true;
    reset(); // what the hand did on the way does not count
    update();
  }

  function orientation(event) {
    if (document.hidden || ![event.alpha, event.beta, event.gamma].every(Number.isFinite)) return;
    const now = performance.now();
    if (!received) {
      received = true;
      clearTimeout(timeout);
      button.hidden = true;
      update();
    }
    const q = quatFromEuler(event.alpha, event.beta, event.gamma);
    if (sensing && !placed) settle(q, now);
    q0 ??= q;
    let angle;
    if (kind === 'yaw') {
      angle = unwrapDeg(previousYaw, yawRight(q0, q));
      previousYaw = angle;
    } else if (placement === 'pelvis_flat') {
      angle = sideTilt(q);
    } else if ((placement === 'back' || placement === 'low_back') && bendAngle(q) >= 45) {
      angle = backTiltFromBend({ standTilt: sideTilt(q0), bendTilt: sideTilt(q), bend: bendAngle(q) });
    } else {
      angle = sideTilt(q) - sideTilt(q0);
    }
    if (now - lastReadout >= 70) {
      output.textContent = `${Math.abs(angle) < .05 ? '0.0' : angle.toFixed(1)}°`;
      lastReadout = now;
    }
    if ((sensing || recording) && now - lastOrient >= 15) {
      enqueue({ type: 'orient', row: q }, epoch(event.timeStamp));
      lastOrient = now;
    }
  }

  function acceleration(event) {
    if (document.hidden || !(sensing || recording) || !event.acceleration) return;
    const { x, y, z } = event.acceleration;
    const now = performance.now();
    if ([x, y, z].every(Number.isFinite) && now - lastMotion >= 15) {
      enqueue({ type: 'acc', row: [x, y, z] }, epoch(event.timeStamp));
      lastMotion = now;
    }
  }

  function stopListening() {
    clearTimeout(timeout);
    window.removeEventListener('deviceorientation', orientation);
    window.removeEventListener('devicemotion', acceleration);
    listening = false;
  }

  function watchEvents() {
    clearTimeout(timeout);
    received = false;
    timeout = setTimeout(() => {
      button.hidden = false;
      button.textContent = t`다시 켜기`;
      update(t`폰을 조금 움직여 보세요.`);
    }, 2000);
  }

  function listen() {
    if (listening || !selected || document.hidden) return;
    listening = true;
    update();
    window.addEventListener('deviceorientation', orientation, { passive: true });
    if (motion) window.addEventListener('devicemotion', acceleration, { passive: true });
    watchEvents();
  }

  button.addEventListener('click', async () => {
    if (!isSecureContext) {
      update(t`맥 화면의 QR을 다시 찍으세요.`);
      return;
    }
    if (!window.DeviceOrientationEvent) {
      update(t`이 폰에서는 기울기를 잴 수 없어요.`);
      return;
    }
    button.disabled = true;
    const attempt = generation;
    const orientationApi = window.DeviceOrientationEvent;
    const motionApi = window.DeviceMotionEvent;
    try {
      // Both permission methods must be called before the tap's activation expires.
      const orientationRequest = typeof orientationApi.requestPermission === 'function' ? orientationApi.requestPermission() : 'granted';
      const motionRequest = typeof motionApi?.requestPermission === 'function' ? motionApi.requestPermission() : motionApi ? 'granted' : 'denied';
      const [directionResult, motionResult] = await Promise.allSettled([orientationRequest, motionRequest]);
      if (attempt !== generation) return;
      permission = directionResult.status === 'fulfilled' && directionResult.value === 'granted';
      motion = motionResult.status === 'fulfilled' && motionResult.value === 'granted';
      if (!permission) update(t`동작 센서를 허용해 주세요.`, true);
      else {
        stopListening();
        listen();
      }
    } catch {
      if (attempt === generation) update(t`동작 센서를 허용해 주세요.`, true);
    } finally {
      button.disabled = false;
    }
  });

  return {
    get running() { return received; },
    get refused() { return refused; },
    get placement() { return placement; },
    /** The Mac waits for this phone, and has said where it belongs. */
    get asked() { return sensing; },
    get placed() { return received && sensing && placed; },
    get label() { return kind === 'yaw' ? t`돌아간 각도` : t`좌우 기울기`; },
    enter() {
      selected = true;
      if (permission) listen();
    },
    leave() {
      generation++;
      selected = false;
      received = false;
      recording = false;
      stopListening();
      reset();
      lift();
      button.hidden = false;
      button.textContent = t`센서 켜기`;
      error = null;
      refused = false;
    },
    /** Another Mac, or none: what the last one asked for is over. */
    forget() { sensing = false; },
    resume() {
      if (selected && permission) {
        stopListening();
        listen();
      }
    },
    configure(command) {
      if (Object.hasOwn(placementText, command.placement) && command.placement !== placement) {
        placement = command.placement;
        reset();
        lift();
      }
      if ((command.kind === 'yaw' || command.kind === 'tilt') && command.kind !== kind) {
        kind = command.kind;
        reset();
        lift();
      }
      sensing = command.on === true;
      if (!sensing) lift();
      if (received) update(); else changed();
    },
    record(on) {
      recording = on;
      if (received) update();
    },
    zero: reset,
    state: () => ({ fps: 0, error }),
  };
}
