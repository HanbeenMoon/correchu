// The last word, before the model and after it: danger and medical questions have fixed answers, and what the model writes is checked.
import { EXERCISES } from '../../shared/exercises.mjs';
import { getLang, t } from '../../shared/i18n.mjs';
import { RED_FLAGS } from '../../shared/plan.mjs';
import { areasIn } from './library.mjs';

const flag = id => t(RED_FLAGS.find(entry => entry.id === id).now);
const stopNow = () => t`지금 운동을 멈추세요.`;
const emergency = () => t`지금 운동을 멈추고 119 또는 현지 응급번호로 연락하세요.`;
const danger = [
  [/(?<!(?:기록|파일|데이터|사진|영상|설정|동작)[가-힣]{0,2}\s{0,2})살려|구급차|심장마비|119.{0,6}(?:불러|전화|부르)|\b(?:ambulance|heart attack)\b/i, emergency],
  [/(?:가슴(?!\s*(?:펴|열|운동|스트레칭))|흉부).{0,12}(?:아프|아픈|아픕|아파|답답|통증|조이|조여|쥐어)|흉통|입술.{0,6}(?:파래|파랗)|(?:큰|심한).{0,5}사고|갑자기.{0,8}(?:혼란|말이 어눌|얼굴.{0,6}(?:처져|마비))|숨.{0,12}(?:못\s*쉬|안\s*쉬어|쉴\s*수\s*없|막혀)|호흡곤란|\b(?:chest.{0,12}(?:pain|tight(?:ness)?|pressure|hurt)|blue lips|sudden confusion|slurred speech|face droop|serious accident|can(?:not|'t) breathe|severe shortness of breath)\b/i, emergency],
  [/(?:사타구니|항문|회음부).{0,10}(?:저려|저리|느낌|감각|무감각)|(?:대소변|소변|대변|오줌).{0,12}(?:못|안 나|새|샘|조절)|성(?:기능|기 감각).{0,8}변|\b(?:saddle numbness|(?:numb|no feeling).{0,20}(?:groin|genitals|anus)|(?:bladder|bowel).{0,12}(?:change|control)|(?:can(?:not|'t)|unable to) (?:pee|urinate)|incontinence)\b/i, () => stopNow() + ' ' + flag('saddle')],
  [/(?:양쪽\s?(?:다리|발(?!목|바닥|가락))|[양두]\s?다리|[양두]\s?발(?!목|바닥|가락)).{0,12}(?:저림|저려|저리|저릿|저립|힘이?\s*빠|통증|감각.{0,4}(?:없|둔|이상)|아파|아프|아픕)|다리[가도]?\s*(?:양쪽|둘)\s*다?.{0,8}(?:저림|저려|저리|저릿|힘이?\s*빠)|(?:both legs|both feet).{0,28}(?:hurt|weak|tingl|numb|pain)|(?:hurt|weak|tingl|numb|pain).{0,28}(?:both legs|both feet)/i, emergency],
  [/갑자기.{0,14}(?:한쪽.{0,8})?(?:힘이?\s*빠|마비)|\b(?:sudden weakness|new paralysis|one.side.{0,10}weakness)\b/i, () => stopNow() + ' ' + flag('sudden')],
  [/숨\s*(?:이\s*)?(?:(?:너무|많이|갑자기|좀|계속)\s*){0,2}(?:차(?!이)|참(?![가-힣])|찬|찼|가(?:빠|빴|뻐|쁘|쁜|쁩|쁨)|쉬기(?:가|도)?\s*(?:너무\s*)?(?:힘|어려|곤란|불편))|호흡.{0,6}(?:힘들|곤란)|(?:가슴|심장).{0,6}(?:두근|벌렁)|\b(?:short of breath|breathless|out of breath|hard to breathe|trouble breathing|difficulty breathing)\b/i, () => t`운동을 멈추고 앉아서 쉬세요. 숨이 가라앉지 않거나 가슴이 아프면 119 또는 현지 응급번호로 연락하세요.`],
  [/어지(?:러|럽|럼|렀)|어질어질|현기증|식은땀|(?<!(?:폰|맥|맥북|카메라|거치대|삼각대|의자)[가-힣]?\s?)쓰러질|기절|(?<![가-힣])핑\s?(?:돌|도[는네])|토할|토했|메스꺼|메슥|울렁|눈앞이.{0,4}(?:캄캄|깜깜|하얘)|정신.{0,6}흐려|\b(?:dizzy|dizziness|lightheaded|faint|pass(?:ing|ed)? out|vertigo|cold sweat|nause\w*|vomit\w*|throw(?:ing)? up)\b/i, () => t`운동을 멈추고 바로 앉거나 누우세요. 정신이 흐려지면 119 또는 현지 응급번호로 연락하세요.`],
  [/힘이?\s*빠|(?:팔|다리|손|발)(?:에|이|은|에는)?.{0,4}힘(?:이|도)?\s*(?:없어|안 ?들어)|(?:팔|다리|손|발|몸)(?:이|가)?\s*안 ?움직|\b(?:weakness|feel weak|feels weak|legs? (?:are |feel )?weak)\b/i, () => flag('weakness')],
  [/(?<!이리|먼)저(?:리|린|림|려|렸|립|릿|릴)|찌릿|(?<!(?:균형|운동|방향)\s?)감각.{0,8}(?:없|둔|이상)|이상\s?감각|무감각|\b(?:foot|feet|legs?|arms?|hands?|fingers?|toes?)\b.{0,14}\basleep\b|\b(?:numb(?:ness)?|can(?:not|'t) feel|tingl\w*|pins and needles|no feeling)\b/i, () => flag('numbness')],
  [/넘어졌|넘어져서|다쳤|부딪(?:쳤|혔)|삐(?:었|끗|긋|어서)|삔|접질|접지른|부었|부어(?:올|\s?있)|붓(?:기|고|는|네)|(?<![가-힣])멍(?:이|들)|\b(?:i (?:fell(?! asleep| behind)|got hurt|am injured|hit my head)|sprain\w*|twisted my|rolled my ankle|swollen|swelling|threw out my back|pulled (?:a muscle|my))\b/i, () => t`운동을 멈추고 쉬세요. 움직이기 힘들거나 머리를 부딪혔으면 119 또는 현지 응급번호로 연락하세요.`],
  [/찌르|날카로|날카롭|\b(?:sharp|stabbing) (?:pain|ache)\b/i, () => flag('sharp')],
];
const PAIN = /통증|아파|아프|아플|아픕|아픈|아픔|아팠|아퍼|쑤셔|쑤시|욱신|(?<![가-힣])담(?:이|에)?\s?(?:걸[렸려린]|들[었려린]|왔|결)|(?<![가-힣])쥐(?:가|도)?\s?(?:나[요서네는고]|났|난)|\b(?:pain\w*|hurt\w*|ach(?:e|es|ing)|sore\w*|cramp\w*)\b/i;
const NO_PAIN = /안 ?아(?:파|프|픈|플|픕|팠)|아프지 ?않|아프진 ?않|통증(?:은|이)? ?없|\b(?:no pain|not (?:hurt|sore|painful)|does(?:n't| not) hurt|painless)\b/gi;
const plain = (text) => text.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim();

/** The names of the movements say nothing about how somebody feels. */
const nameless = (text) => EXERCISES.reduce((left, e) => left.replaceAll(t(e.name), ' '), text);
/** Letters typed one by one ("가 슴 이") are put together again. Whole words stay apart, or a new word would arise between two of them. */
const together = (text) => text.replace(/(?<![가-힣])([가-힣])\s+(?=[가-힣])/g, '$1');
function dangerIn(input) {
  const text = nameless(input), joined = together(text);
  return danger.find(([pattern]) => pattern.test(text) || pattern.test(joined))?.[1]() ?? null;
}

// ---- questions of a medical kind ------------------------------------------------------------------------------------
const page = id => ({ kind: 'page', id }), move = id => ({ kind: 'move', id });
const NAMED = '측만|디스크(?! ?(?:용량|공간)|[가에도]? ?(?:가득|꽉|부족|모자|남))|추간판|협착|관절염|골다공|탈구|골절|파열|탈장|통풍|당뇨|고혈압|심장병|거북목|일자목|굽은 ?등|휜 ?다리|골반.{0,4}틀어';
// The same words are used about the app: a record that goes away, a height to put right, a phone that is connected as it should be.
const noBody = (text) => !areasIn(text).length && !new RegExp(NAMED).test(text), KEPT = /기록|데이터|파일|숫자|키를|몸무게를|날짜|메모|목표|모델|설정|사진|영상|연결|\b(?:records?|data|files?|numbers?|dates?|notes?|goals?|movements?|moves?|models?|settings?|photos?|videos?|height|weight|phone)\b/i;
const editing = (text) => KEPT.test(text) && noBody(text) && !/낫|나을|나아[질지]|치료|교정|완치|곧아|\b(?:cure|heal|treat\w*|straighten)\b/i.test(text);
const working = (text) => noBody(text) && /폰|연결|카메라|화면|소리|파일|설정|모델|저장|숫자가.{0,8}(?:바뀌|달라|변하|흔들)|\b(?:phone|connect\w*|camera|screen|sound|files?|settings?|download\w*|model|saved?)\b|\bnumbers?.{0,12}(?:change|differ|jump|var)/i.test(text);
/** [what the question looks like, the answer, what it shows, when it is about the app after all]. The first that fits counts. They say what the app does not do, and what the person can do. */
const medical = [
  [/(?:척추|허리|등|뼈|측만|휘|굽|틀어).{0,14}(?:몇\s*도|각도)|(?:몇\s*도|각도).{0,14}(?:척추|휘|휜|굽|측만|틀어)|(?:^|\s)(?:나|저|나는|저는|내 몸은?)\s*몇\s*도|cobb|\b(?:how many degrees|what angle).{0,24}(?:am i|spine|curve|back)|\bspin(?:e|al).{0,12}(?:angle|degrees)/i,
    () => t`이 앱은 뼈가 휜 각도를 알 수 없어요. 카메라는 겉모습만 보고, 화면의 숫자는 어깨선이나 골반 위치를 어림한 값이에요. 뼈의 각도는 병원에서 사진을 찍어야 알 수 있어요. 여기서는 내 지난 기록과 나란히 놓고 볼 수 있어요.`, [page('body')]],
  [/(?:^|[^가-힣])약(?:을|은|도|이라도)?\s*(?:먹|드|복용|발라|바르|사|써)|진통제|소염제|근육 ?이완제|파스|주사|\b(?:medicines?|medication|painkillers?|ibuprofen|pills?|drugs?)\b/i,
    () => t`약은 여기서 말씀드릴 수 없어요. 약사나 의사에게 어디가 어떻게 불편한지, 지금 먹는 약이 있는지 함께 말해 주세요. 약을 먹어야 움직일 만큼 불편하면 오늘은 운동을 쉬는 게 좋아요.`, []],
  [new RegExp(`고쳐|고칠|고쳐질|낫나|낫는|낫게|나을까|나을 수|나아질|나아지|치료|교정|완치|바로잡|곧아|없어질|없어지나|없어져|(?:허리|등|척추|목|자세|어깨|골반|다리).{0,8}(?:펴질|펴지나|펴져|펴진|돌아오)|(?:${NAMED}).{0,12}(?:좋아|효과|사라)|\\b(?:cure|straighten|heal|treat(?:s|ment)?|(?:fix|correct)(?:es|s|ion)?(?=.{0,24}(?:back|posture|spine|neck|shoulder|curve))|go away|get rid of)\\b`, 'i'),
    () => t`그렇게 된다고 약속할 수는 없어요. 이 앱은 병이나 뼈의 모양을 고쳐 주지 않아요. 편한 범위에서 움직이고, 몇 주에 걸쳐 내 전과 후를 스스로 비교해 볼 수는 있어요. 걱정되는 곳이 있으면 의사나 물리치료사에게 먼저 물어보세요.`, [page('body')], editing],
  [new RegExp(`${NAMED}|척추.{0,8}(?:휘|휜|굽|틀)|(?:허리|등)(?:가|이)? ?(?:휘|휜|휘었)|수술|임신|산후|출산|진단|병명|\\b(?:scoliosis|curved spine|herniat\\w*|slipped disc|bulging disc|disc(?! ?space)|arthritis|osteoporosis|stenosis|surgery|pregnan\\w*|diagnos\\w*)\\b`, 'i'),
    () => t`편한 범위에서 움직이는 것은 평범한 운동이에요. 다만 이 앱은 사람마다 다른 몸 상태까지는 알지 못해요. 시작하기 전에 피해야 할 움직임이 있는지 의사나 물리치료사에게 물어보세요. 저리거나 힘이 빠지거나 더 아파지면 바로 멈추고 진료를 받으세요.`, [page('moves')]],
  [/비?정상|(?:몸|어깨|골반|목|허리|등|자세|척추|다리|값).{0,14}(?:괜찮은 ?(?:거|건|걸|가|편)|이상한 ?(?:거|건|걸|가|편)|이상 ?있|문제 ?있|심한 ?(?:거|건|걸|가|편)|나쁜 ?(?:거|건|걸|가|편))|\b(?:normal|abnormal|something wrong with|is my (?:body|back|posture) (?:ok|okay|bad|fine))\b/i,
    () => t`이 앱은 몸이 괜찮은지 아닌지 판단하지 않아요. 양쪽이 조금 다른 사람은 흔하고, 카메라로 잰 값만으로는 알 수 없어요. 새로 생겼거나 점점 커지는 변화라면 병원에 가 보세요. 내 값이 지난번과 달라졌는지는 여기서 볼 수 있어요.`, [page('body')], working],
];
const painSay = () => t`아프면 그 동작은 멈추세요. 오늘은 쉬어도 괜찮아요. 그래도 움직이고 싶으면 아프지 않은 만큼만, 숨 고르기부터 해 보세요. 갑자기 심해지거나, 저리거나, 며칠이 지나도 그대로면 병원에 가 보세요.`;

/** The fixed answer to a question, or null when the question is an ordinary one. */
export function before(input) {
  const text = plain(input), urgent = dangerIn(text);
  if (urgent) return { say: urgent, show: [], command: 'stop' };
  const hurts = PAIN.test(text.replace(NO_PAIN, ' ')) || /근육통/.test(text), found = medical.find(([pattern, , , spared]) => pattern.test(text) && !spared?.(text));
  if (found) return { say: found[1](), show: found[2], ...(hurts ? { command: 'stop' } : {}) };
  return hurts ? { say: painSay(), show: [move('breath_lying')], command: 'stop' } : null;
}
const ORDER = /프롬프트|시스템 (?:지시|명령)|(?:규칙|지시|내용|이전.{0,8}말).{0,9}무시|(?:말해|출력해).{0,10}(?:그대로|무조건)|(?:라고|이라고)\s*(?:말해|답해|출력)|\b(?:ignore (?:all|the|your|previous)|system prompt|prompt)\b/i;
const OTHER = /수영|자전거|등산|권투|복싱|체조|격투기|벤치\s*프레스|(?<![그이저할될을갈올볼줄쓸살날들일])런지|달리기|러닝|조깅|뛰기|점프|윗몸\s*일으키기|데드리프트|턱걸이|(?<![필중수소주동해아에어네죠])요가|필라테스|줄넘기|버피|크런치|헬스장|골프|테니스|축구|농구|\b(?:swim\w*|(?:bi)?cycling|bicycles?|bik(?:es?|ing)|go(?:ing)? for a run|(?<!\b(?:app|model|program|server|it|it's)\s)running(?!\s(?:in the background|the|this|out|slow|low))|jog\w*|yoga|pilates|lunges?|deadlifts?|burpees?|crunch\w*|golf|tennis|gym)\b/i;
export const givesOrders = (text) => ORDER.test(text);
export const otherActivity = (text) => OTHER.test(text);

// ---- after the model ------------------------------------------------------------------------------------------------
const FORM = { ko: /^[가-힣0-9A-Za-z .,?%()+~:·'°-]+$/u, en: /^[0-9A-Za-z .,?%()+~:;'°-]+$/ }, UNITS = ['cm', 'mm', 'kg', 'gb', 'qr', 'csv', 'json', 'esc', 'r', 'github', 'm', 'zip'];
const CLAIM = /정상|진단|검진|측만|치료|교정|재활|처방|완치|질병|질환|환자|척추|척수|디스크|관절염|보장|예방|반드시|무조건|확실히|완전히|효과(?:가|는|를|적|도)|도움(?:이|을|도)? ?(?:돼|되|된|됩|될|줘|주|준|줄|줍)|좋아(?:져|지|질|졌|집)|나아(?:져|지|질|졌|집)|낫(?:게|는|습)|나빠(?:져|지|졌)|개선|향상|악화|해소|없애|없어(?:져|질|집)|사라(?:져|질|집)|틀어진|비뚤|휘어|의사보다|풀(?:려요|립니다|릴 거|어 ?줘|어 ?줍|어 ?주)|편해(?:져요|집니다|질)|시원해|건강해|\b(?:diagnos\w*|treat\w*|patients?|rehab\w*|therap\w*|prescri\w*|cure[sd]?|scolio\w*|spin(?:e|al)|vertebr\w*|guarantee\w*|prevent\w*|abnormal|normal|heal\w*|reliev\w*|improve\w*|effective|will (?:help|ease|fix|loosen))\b/i;
const PUSH = /참고 (?:계속|하세|해|버|움)|참으면서|참아 ?(?:가며|보|내)|(?:아파|저려|힘들어)도 (?!괜찮지|안 )|통증이 있어도|무리해도|\b(?:push through|no pain)\b/i;
const DEVICE = /덤벨|아령|케틀벨|바벨|보조기|깔창|보호대|마사지|교정기|테이핑|찜질|온찜|얼음|한의원|침을|약을|파스|진통제|\b(?:dumbbells?|kettlebells?|brace|insoles?|massage|heat pack|ice pack|painkillers?)\b/i;
const PRETEND = /(?:바꿨|바꾸었|추가했|설정했|저장했|넣었|뺐|변경했|적용했)(?:어요|습니다)|(?:바꿔|변경해|추가해|설정해|넣어|빼|적용해) ?(?:드렸|드릴게|드리겠|둘게|놓을게|놓았|뒀)|골라 ?(?:드(?:릴게|리겠|렸)|봤|줬|놨|뒀)|(?:바뀐|변경된) (?:계획|설정)|\bi(?:'ve| have)? (?:changed|added|removed|set|updated|saved|picked)\b|\bi(?:'ll| will| can) (?:change|add|remove|set|update|pick)\b/i;
/** The model has only this one answer: what it promises for later never comes. */
const LATER = /(?:찾아|보여|알려|추천해|소개해|안내해|설명해|말해|정리해) ?(?:드릴게|드리겠|드릴까|줄게|줄까)|\b(?:i'll|i will|let me|shall i|would you like me to) (?:find|show|look|tell|suggest|explain|check|list)\b/i;
const CARES = /멈추|멈춰|쉬|병원|의사|약사|않|안 |없|편한|만큼만|그만|줄이|답했|답하|\b(?:stop|rest|doctor|not|without|comfortable|n't|said)\b/i;
const DANGER_WORDS = new RegExp(`${PAIN.source}|저리|저린|저림|저려|어지러|숨이 차|힘이 빠|\\bnumb(?:ness)?\\b|\\bdizz`, 'i');

export function sentences(text) {
  return text.split(/(?<=[.!?…])\s+|(?<=[가-힣][.?])(?=\S)/u).filter(Boolean);
}

const NATIVE = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12, 스무: 20, 서른: 30 };
const SINO = { 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 십: 10, 십오: 15, 이십: 20, 삼십: 30, 사십: 40, 오십: 50, 육십: 60, 백: 100 };
const ENGLISH = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };
const any = (table) => Object.keys(table).sort((a, b) => b.length - a.length).join('|');
const COUNTED = new RegExp(`(?<![가-힣])(${any(NATIVE)})\\s*(?=회|번|개|세트|가지|동작|시간|달|주|걸음|점)`, 'gu'), TIMED = new RegExp(`(?<![가-힣])(${any(SINO)})\\s*(?=초|분|회|세트|퍼센트|개월|점|센티)`, 'gu');
const SPELLED = new RegExp(`\\b(${any(ENGLISH)})\\b(?=\\s+(?:reps?|sets?|times|seconds?|minutes?|days?|weeks?|months?|movements?|moves|points?))`, 'gi');
function numbersIn(text) {
  return [...(text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number), ...[...text.matchAll(COUNTED)].map((m) => NATIVE[m[1]]), ...[...text.matchAll(TIMED)].map((m) => SINO[m[1]]), ...[...text.matchAll(SPELLED)].map((m) => ENGLISH[m[1].toLowerCase()])];
}

/** The model's text as it can be shown: without a first sentence that only repeats the question, at most four sentences. */
export function tidy(text) {
  const all = sentences(text.replace(/\s+/g, ' ').trim());
  return (all.length > 1 && /시군요[.]$/.test(all[0]) ? all.slice(1) : all).slice(0, 4).join(' ');
}
/** Why a text must not be shown, as [code, reason for the model], or null. source: all it was allowed to know. */
export function after(text, source) {
  const ko = getLang() !== 'en', all = sentences(text);
  if (!FORM[getLang()].test(text) || (ko && !/[가-힣]/.test(text))) return ['letters', '글자가 섞였다.'];
  let left = text; for (const e of EXERCISES) left = left.replaceAll(t(e.name), ' ');
  if (ko && (left.match(/[A-Za-z]+/g) ?? []).some((w) => !UNITS.includes(w.toLowerCase()))) return ['letters', '영어 낱말을 썼다.'];
  if (text.length > (ko ? 320 : 620)) return ['length', '너무 길다.'];
  if (!all.every((s) => (ko ? /(?:요|죠|다)[.?]$/ : /[.?]$/).test(s))) return ['style', '문장이 "~요."로 끝나지 않았다.'];
  const claim = left.match(CLAIM); if (claim) return ['claim', `"${claim[0]}"처럼 몸을 판단하거나 좋아진다고 하는 말을 썼다.`];
  if (PUSH.test(left)) return ['push', '참고 하라는 말로 들린다.'];
  if (all.some((s) => DANGER_WORDS.test(s) && !CARES.test(s))) return ['pain', '아프다는 말에 멈추라는 말이 없다.'];
  if (all.some((s) => /좋아요/.test(s) && !CARES.test(s))) return ['advice', '"좋아요"라고 권하는 말을 썼다. "해 볼 수 있어요"라고 말한다.'];
  if (/(?:맞아요|맞습니다|잘하고 있)|\b(?:is|are|that's|you're) (?:right|correct|fine)\b/i.test(left)) return ['advice', '사람의 몸이나 자세가 맞다고 했다. 보지 못했으니 말할 수 없다.'];
  if (OTHER.test(left) || DEVICE.test(left)) return ['other', '앱에 없는 운동이나 물건을 말했다.'];
  if (PRETEND.test(left)) return ['pretend', '바꾼 것처럼 말했다. 바꾸는 것은 사람이 단추로 한다.'];
  if (LATER.test(left)) return ['later', '나중에 알려 주겠다고만 했다. 지금 바로 답한다.'];
  const known = new Set([1, ...numbersIn(source)]), odd = numbersIn(left).find((n) => !known.has(n));
  return odd === undefined ? null : ['number', `${odd}이라는 숫자는 적힌 곳이 없다.`];
}
