// Measurement steps and the order they are done in. The runner reads this; nothing here touches a camera.
//
// kind   how the step is captured and summarised (see web/js/capture.js)
// view   which side of the body faces the camera
// need   which points must be visible (NEED in landmarks.mjs)
// far    the one line shown in huge letters; say = spoken once; tip = small text for reading before the step
// once   a value of the day: it is kept apart from the values before and after the exercise
export const STEPS = Object.freeze({
  static_back: { kind: 'static', view: 'back', need: 'fullbody', holdMs: 4000, name: '뒷모습', far: '뒤돌아 서기',
    say: '뒤돌아서, 평소처럼 편하게 서세요.', tip: '고치려 하지 말고 평소처럼 서요. 매트의 발 표시에 맞춰요.' },
  static_front: { kind: 'static', view: 'front', need: 'fullbody', holdMs: 4000, name: '앞모습', far: '앞을 보고 서기',
    say: '앞을 보고, 평소처럼 편하게 서세요.', tip: '팔은 몸 옆에 자연스럽게 내려요.' },
  static_right: { kind: 'side', view: 'right', need: 'sideR', holdMs: 3000, name: '오른쪽 옆모습', far: '오른쪽을 화면에',
    say: '오른쪽 몸이 화면을 향하게 옆으로 서세요.', tip: '왼쪽으로 90도 돌면 돼요.' },
  static_left: { kind: 'side', view: 'left', need: 'sideL', holdMs: 3000, name: '왼쪽 옆모습', far: '왼쪽을 화면에',
    say: '왼쪽 몸이 화면을 향하게 옆으로 서세요.', tip: '오른쪽으로 90도 돌면 돼요.' },
  squat: { kind: 'squat', view: 'front', need: 'fullbody', reps: 5, maxMs: 40000, name: '스쿼트 5회', far: '스쿼트 5회',
    say: '앞을 보고 스쿼트를 다섯 번 하세요. 아프지 않은 깊이까지만.', tip: '팔은 앞으로 뻗어요. 다 일어선 뒤 잠깐 멈춰요.', phone: { kind: 'yaw', placement: 'sacrum' } },
  neck_turn: { kind: 'turn', turn: 'neck', view: 'front', need: 'seated', name: '앉아 고개 돌리기', far: '앉아서 정면',
    say: '의자에 앉아 앞을 보세요. 안내하는 쪽으로 고개만 돌려요.', tip: '편한 만큼만 돌려요. 몸은 그대로 둬요.',
    prompts: [['C', 2500], ['R', 3500], ['C', 2500], ['L', 3500], ['C', 2500], ['R', 3500], ['C', 2500], ['L', 3500], ['C', 1500]] },
  trunk_turn: { kind: 'turn', turn: 'trunk', view: 'front', need: 'seated', name: '앉아 몸통 돌리기', far: '팔짱 끼고 정면',
    say: '앉아서 팔짱을 끼세요. 안내하는 쪽으로 가슴을 돌려요.', tip: '무릎 사이에 수건을 끼워 골반을 고정해요.', phone: { kind: 'yaw', placement: 'sternum' },
    prompts: [['C', 2500], ['R', 3500], ['C', 2500], ['L', 3500], ['C', 2500], ['R', 3500], ['C', 2500], ['L', 3500], ['C', 1500]] },
  single_r: { kind: 'single', stance: 'R', view: 'front', need: 'fullbody', maxMs: 26000, targetMs: 20000, name: '오른발로 서기', far: '오른발로 서기',
    say: '앞을 보고 오른발로만 서세요. 이십 초까지 재요.', tip: '벽이나 의자를 손 닿는 곳에 둬요. 흔들리면 바로 발을 내려요.' },
  single_l: { kind: 'single', stance: 'L', view: 'front', need: 'fullbody', maxMs: 26000, targetMs: 20000, name: '왼발로 서기', far: '왼발로 서기',
    say: '왼발로만 서세요. 이십 초까지 재요.', tip: '벽이나 의자를 손 닿는 곳에 둬요. 흔들리면 바로 발을 내려요.' },
  heel_r: { kind: 'heel', stance: 'R', view: 'back', need: 'fullbody', once: true, reps: 25, beatMs: 1000, maxMs: 100000, name: '오른발 뒤꿈치 들기', far: '오른발로 뒤꿈치 들기',
    say: '벽을 보고 서서 손끝만 대세요. 오른발로만 서서 뒤꿈치를 올렸다 내려요.', tip: '무릎을 편 채 끝까지 올려요. 벽이 멀면 단단한 의자 등받이에 손끝을 대요. 더 못 하겠거나 종아리가 아프면 발을 내려요.' },
  heel_l: { kind: 'heel', stance: 'L', view: 'back', need: 'fullbody', once: true, reps: 25, beatMs: 1000, maxMs: 100000, name: '왼발 뒤꿈치 들기', far: '왼발로 뒤꿈치 들기',
    say: '벽을 보고 서서 손끝만 대세요. 왼발로만 서서 뒤꿈치를 올렸다 내려요.', tip: '무릎을 편 채 끝까지 올려요. 벽이 멀면 단단한 의자 등받이에 손끝을 대요. 더 못 하겠거나 종아리가 아프면 발을 내려요.' },
  bend_side: { kind: 'bend', view: 'right', need: 'sideR', holdMs: 9000, name: '앞으로 숙이기', far: '천천히 숙이기',
    say: '오른쪽 몸이 화면을 향하게 서서, 천천히 앞으로 숙였다가 올라오세요.', tip: '무릎은 편 채 아프지 않은 만큼만 숙여요.' },
  bend_phone: { kind: 'bend_phone', view: 'sensor', needsPhone: true, holdMs: 14000, name: '등 기울기(폰)', far: '폰을 날개뼈 높이에',
    say: '폰을 날개뼈 높이에 가로로 묶으세요. 똑바로 서서 기다렸다가 천천히 숙여요.',
    tip: '스트레칭 밴드로 폰을 날개뼈 높이에 가로로 묶어요. 충전 단자는 오른쪽, 화면은 바깥쪽이에요.', phone: { kind: 'tilt', placement: 'back' }, metric: 'atr_upper' },
  bend_phone_low: { kind: 'bend_phone', view: 'sensor', needsPhone: true, holdMs: 14000, name: '허리 기울기(폰)', far: '폰을 허리 높이에',
    say: '이번에는 폰을 허리로 내려 가로로 묶으세요. 똑바로 서서 기다렸다가 천천히 숙여요.',
    tip: '허리가 가장 들어간 높이에 가로로 묶어요. 충전 단자는 오른쪽, 화면은 바깥쪽이에요.', phone: { kind: 'tilt', placement: 'low_back' }, metric: 'atr_low' },
  breath: { kind: 'breath', view: 'front', need: 'seated', holdMs: 30000, name: '숨쉬기 30초', far: '평소처럼 숨쉬기',
    say: '앉아서 평소처럼 숨 쉬세요. 삼십 초예요.', tip: '숨을 일부러 크게 쉬지 않아요. 가슴에 작은 테이프 조각을 붙이면 더 잘 잡혀요.' },
  breath_deep: { kind: 'breath_deep', view: 'front', need: 'seated', breaths: 3, inMs: 4000, outMs: 5000, holdMs: 30000, name: '깊은 숨 3번', far: '깊은 숨 3번',
    say: '이번에는 크게 세 번 숨 쉬어요. 들이쉬라고 하면 끝까지 들이쉬고, 천천히 내쉬세요.', tip: '아프거나 어지러우면 바로 평소 숨으로 돌아가요. 어깨를 일부러 누르지 않아요.' },
  jaw_closed: { kind: 'jaw_closed', view: 'face', holdMs: 3000, name: '턱 정면', far: '가까이 와서 정면',
    say: '화면 가까이 와서 정면을 보세요. 입은 편하게 다물어요.', tip: '얼굴이 화면 가운데 틀에 차게 앉아요.' },
  jaw_open: { kind: 'jaw_open', view: 'face', holdMs: 12000, name: '입 벌리고 닫기', far: '입 천천히 벌리기 3번',
    say: '입을 천천히 벌렸다가 닫으세요. 세 번 해요.', tip: '아프지 않은 만큼만 벌려요. 고개는 움직이지 않아요.' },
});

const once = (ids) => ids.map((id) => ({ id, repeat: 1 }));
const reposition = { reposition: true }; // walk off the mat and back, so the error includes standing up again
// Before: the whole body. After: what one session can change (turning, breathing, standing, the squat). One order everywhere, so days compare.
const FULL = ['static_back', 'static_front', 'static_right', 'squat', 'single_r', 'single_l', 'bend_side', 'neck_turn', 'trunk_turn', 'breath', 'breath_deep', 'jaw_closed', 'jaw_open'];
const AFTER = ['static_back', 'static_front', 'squat', 'neck_turn', 'trunk_turn', 'breath', 'breath_deep'];
/** Each leg until it can do no more. The second one after a minute of rest, whichever it is. */
const STRENGTH = [{ id: 'heel_r', repeat: 1 }, { id: 'heel_l', repeat: 1, rest: 60 }], OTHER_LEG = { heel_r: 'heel_l', heel_l: 'heel_r' };
const then = (list, id, ...more) => list.flatMap((x) => (x === id ? [x, ...more] : [x]));

export const PROTOCOLS = Object.freeze({
  glance: { name: '잠깐 보기', pre: once(['static_front']), post: once(['static_front']) },
  look: { name: '서 있는 모습', pre: once(['static_front', 'static_right', 'static_back']), post: [] },
  daily: { name: '매일 재기', pre: once(FULL), post: once(AFTER) },
  short: { name: '짧게 재기', pre: once(['static_back', 'static_front', 'squat', 'neck_turn', 'trunk_turn', 'breath_deep', 'jaw_closed']), post: once(['static_back', 'static_front', 'squat', 'neck_turn']) },
  baseline: { name: '기준 재기', pre: [
    ...[1, 2, 3].flatMap((repeat) => [{ id: 'static_back', repeat, ...(repeat > 1 ? reposition : {}) }, { id: 'static_front', repeat }]),
    ...once(['static_right', 'static_left', 'squat', 'single_r', 'single_l']), { id: 'squat', repeat: 2 }, ...once(['bend_side']),
    ...[1, 2].flatMap((repeat) => [{ id: 'neck_turn', repeat, ...(repeat > 1 ? reposition : {}) }]), ...once(['trunk_turn', 'breath', 'breath_deep']),
    ...[1, 2].flatMap((repeat) => [{ id: 'jaw_closed', repeat, ...(repeat > 1 ? reposition : {}) }]), ...once(['jaw_open']),
  ], post: once(['static_back', 'static_front', 'neck_turn']) },
  weekly: { name: '주간 자세히', pre: once(then(then(FULL, 'static_right', 'static_left'), 'bend_side', 'bend_phone', 'bend_phone_low')), post: [] },
  strength: { name: '힘 재기', pre: STRENGTH, post: [] },
  quick: { name: '서기만 재기', pre: once(['static_back', 'static_front']), post: [] },
});

const seated = (id) => STEPS[id]?.view === 'face' || STEPS[id]?.need === 'seated';
/** Seconds a step takes including reading, getting into place and the countdown. after: the step before it; who sits already need not fetch the chair. */
export function stepSeconds(id, { reposition: again = false, after = null, rest = 0 } = {}) {
  const s = STEPS[id];
  const work = s.prompts ? s.prompts.reduce((t, p) => t + p[1], 0) : s.kind === 'squat' ? s.reps * 4200 : s.kind === 'heel' ? s.reps * 2 * s.beatMs : s.kind === 'single' ? s.targetMs : s.holdMs;
  const move = s.kind === 'bend_phone' ? 45 : ['breath', 'breath_deep', 'jaw_open'].includes(s.kind) ? 6 : s.kind === 'turn' || s.kind === 'jaw_closed' ? (seated(after) ? 7 : 14) : 9;
  return work / 1000 + move + 3 + (again ? 8 : 0) + rest;
}

/** The steps for one phase, with those that cannot run left out and named. first: the leg whose strength is taken first. */
export function buildSteps(protocol, phase, { phone = false, off = [], first = 'R' } = {}) {
  const list = PROTOCOLS[protocol][phase].map((s) => (first === 'L' && OTHER_LEG[s.id] ? { ...s, id: OTHER_LEG[s.id] } : s)).filter((s) => !off.includes(s.id));
  return { steps: list.filter((s) => phone || !STEPS[s.id].needsPhone), left: list.filter((s) => !phone && STEPS[s.id].needsPhone).map((s) => s.id) };
}
export const protocolSeconds = (protocol, phase, opts) => buildSteps(protocol, phase, opts).steps.reduce((t, s, i, all) => t + stepSeconds(s.id, { ...s, after: all[i - 1]?.id }), 0);
