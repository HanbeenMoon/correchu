// Everything the coach can say, as pieces that have a recording each and are joined again when they are spoken.
// Built from the data the screens use. Sentences that only stand in the code of web/js are repeated here; tests/voice.test.mjs compares them.
import { RULES } from './coach-rules.mjs';
import { EXERCISES } from './exercises.mjs';
import { countWord, timesWord } from './heel.mjs';
import { getLang, t } from './i18n.mjs';
import { FACE_TEXT } from './jaw.mjs';
import { QUALITY_TEXT } from './measure.mjs';
import { STEPS } from './protocols.mjs';

/** What web/js/{capture,coach,placing}.js and web/js/views/{run,photo,settings}.js say in their own words. */
const LINES = [
  // getting into place
  '카메라를 켜는 중', '화면 앞에 서 주세요', '몸을 똑바로 돌려 주세요', '반대쪽으로 돌아 주세요', '뒤로 돌아 주세요', '앞을 봐 주세요', '옆으로 돌아 주세요', '움직임을 읽다가 멈췄어요',
  '한 걸음 뒤로', '한 걸음 앞으로', '왼쪽으로 조금', '오른쪽으로 조금', '오른손을 들어 주세요', '다른 손이에요. 오른손을 들어 주세요', '머리부터 발까지 보이게요',
  '방이 어두워요. 불을 켜 주세요', '너무 밝아요. 창을 등지지 마세요', '한쪽만 밝아요. 창을 가려 주세요', '좋아요. 그대로 계세요', '좋아요. 손 내리고 가만히', '여기예요. 이 자리를 기억할게요.',
  // measuring
  '오른쪽', '왼쪽', '가운데', '오른쪽 발로만 서세요', '왼쪽 발로만 서세요', '올리고', '내리고', '천천히 숙이세요', '천천히 올라오세요', '천천히 숙이세요. 끝에서 멈추세요.',
  '내쉬세요', '들이쉬세요', '벌리세요', '닫으세요', '이번 것은 넘어갈게요', '매트에서 나갔다가 다시 들어오세요.', '한 번 더 볼게요.', '폰에서 센서 켜기를 눌러 주세요',
  // the movements
  '평소처럼 하세요. 이번에는 지켜만 볼게요', '이어서', '벌리고', '닫고', '들이쉬고', '내쉬고', '마지막 한 번', '쉬세요', '방금 한 만큼만 해요.', '이번 세트는 시간만 잴게요', '몸을 못 찾았어요. 시간만 잴게요.', '얼굴을 못 찾았어요. 시간만 잴게요.',
  '폰을 허리 아래에 가로로 올리고, 자세를 잡으세요.', '멈추세요. 시작 자세로 돌아오세요.', '멈추세요. 가운데로 돌아오세요.', '멈추세요. 입을 다물고 턱을 가운데로.', '멈추세요. 네발 자세로 돌아오세요.',
  '이번 세트는 여기까지 할게요.', '몸이 안 보여서 이번 세트는 여기까지 할게요.', '폰이 끊겨서 이번 세트는 여기까지 할게요.', '이번 세트는 여기까지 할게요. 다음에는 더 작고 편하게 하세요.',
  // the visit
  '오늘은 가볍게 해요', '화면이 가려져서 멈췄어요', '카메라가 멈췄어요', '다음 동작으로 갈게요', '오늘은 여기까지 해요', '멈출게요. 화면을 봐 주세요.', '다 했어요. 마지막으로 한 번 더 볼게요.', '끝났어요. 지금 몸이 어떤지 알려 주세요.', '끝났어요.',
  // photos, settings
  '화면을 등지고 서 주세요', '가까이 앉아 카메라를 봐 주세요', '카메라를 똑바로 봐 주세요', '찍었어요. 점을 맞춰 주세요', '이 목소리로 알려 드릴게요',
];
const REGIONS = ['머리', '어깨', '팔', '골반', '무릎', '발'], COUNTED = ['하나', '둘', '셋', '넷', '다섯'];

const josa = (word, withFinal, without) => ((word.charCodeAt(word.length - 1) - 0xac00) % 28 ? withFinal : without);

const sentences = (text) => text.split(/(?<=[.?!])\s+/), parts = (sentence) => sentence.split(/(?<=,)\s+/);
/** The name of a piece in the index of a pack. */
export const keyOf = (piece) => piece.trim().replace(/[.,?!]+$/, '');

/**
 * A text as pieces that have a recording: [{ key, more }], more: the sentence goes on. Null when a part of it has none. A list of things that
 * fits no sentence is put together at its commas.
 */
export function cut(text, has) {
  const out = [];
  for (const sentence of sentences(text.trim())) for (let rest = parts(sentence); rest.length;) {
    let n = rest.length; while (n && !has(keyOf(rest.slice(0, n).join(' ')))) n--;
    if (!n) return null;
    out.push({ key: keyOf(rest.slice(0, n).join(' ')), more: n < rest.length }); rest = rest.slice(n);
  }
  return out;
}

/** Key and written form of every piece in the language that is set. */
export function spoken() {
  const list = new Map();
  const add = (text) => { for (const s of sentences(text)) if (keyOf(s) && !list.has(keyOf(s))) list.set(keyOf(s), /[.,?!]$/.test(s) ? s : `${s}.`); };
  for (const line of LINES) add(t(line));
  for (const e of EXERCISES) for (const text of [e.name, e.say, e.easier]) if (text) add(t(text));
  for (const s of Object.values(STEPS)) add(t(s.say));
  for (const s of Object.values(STEPS)) if (s.kind === 'heel') add(t`쉬세요. 다음은 ${t(s.name)}.`); // the leg that waits
  for (const r of Object.values(RULES)) for (const dir of [r.plus, r.minus]) if (dir) add(t(dir.say));
  for (const text of Object.values(FACE_TEXT)) add(t(text));
  for (const side of ['오른쪽', '왼쪽']) { add(t`쉬세요. 다음은 ${t(side)}.`); add(t`${t(side)}도 건너뛸게요.`); }
  for (const text of Object.values(QUALITY_TEXT)) add(`${t(text)},`);
  for (const name of REGIONS) { add(`${t(name)},`); add(getLang() === 'ko' ? `${name}${josa(name, '이', '가')} 안 보여요` : t`${t(name)}이 안 보여요`); }
  for (const word of COUNTED) add(t(word));
  for (let n = 1; n <= STEPS.heel_r.reps; n++) { add(getLang() === 'ko' ? countWord(n) : String(n)); add(getLang() === 'ko' ? `${timesWord(n)} 번` : t`${n}번`); }
  return list;
}
