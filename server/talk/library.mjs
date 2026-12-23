// What the app knows without a model: every movement, every value, and short answers about the app itself, with a search over them.
import { EVIDENCE } from '../../shared/evidence.mjs';
import { AREAS, EXERCISE, EXERCISES, GEAR, PLACES, suits } from '../../shared/exercises.mjs';
import { getLang, t } from '../../shared/i18n.mjs';
import { METRICS } from '../../shared/metric-defs.mjs';
import { DEFAULT_GEAR } from '../../shared/plan.mjs';
import { VIDEOS } from '../../shared/videos.mjs';

export const PAGES = Object.freeze({
  today: '오늘 운동', moves: '모든 동작', body: '내 몸', numbers: '모든 숫자', photo: '등 사진', health: '걸음과 수면', phone: '폰 연결',
  camera: '카메라 자리', me: '설정, 나', device: '설정, 기기', models: '설정, 모델', privacy: '설정, 개인정보', about: '설정, 앱 정보',
});
const page = (id) => ({ kind: 'page', id }), move = (id) => ({ kind: 'move', id });
/** The particle that fits the last letter of a word. The page has its own in web/js/lib.js; the server does not load files of the page. */
export const josa = (word, withFinal, without) => { if (getLang() !== 'ko') return ''; const c = word.charCodeAt(word.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? withFinal : without; };
const be = (word) => josa(word, '이에요', '예요');

/** Short questions about the app: id, question, answer, where it leads, and other words people use for it. */
const about = () => [
  ['phone_connect', t`폰은 어떻게 연결해요?`, t`맥과 폰을 같은 와이파이에 연결하고, 폰 연결 화면의 QR을 폰 카메라로 비추세요. 맥이 로컬 네트워크 접근을 물으면 허용하세요. 폰에 앱을 깔지 않아도 돼요.`, 'phone', '핸드폰 휴대폰 아이폰 갤럭시 연결 방법 큐알'],
  ['phone_fail', t`폰이 연결되지 않으면 어떻게 해요?`, t`맥과 폰이 같은 와이파이에 있는지 보세요. 맥이 로컬 네트워크 접근을 물었을 때 허용했는지도 확인하세요. 그래도 안 되면 주추를 껐다 켜고 QR을 다시 비추세요.`, 'phone', '핸드폰 휴대폰 연결 안 돼 안돼 끊겨 실패'],
  ['phone_use', t`폰으로 무엇을 할 수 있어요?`, t`폰은 옆에서 보는 카메라, 몸에 대고 재는 각도기, 리모컨으로 쓸 수 있어요. 카메라로 쓸 때도 영상이 아니라 관절 위치만 맥으로 가요.`, 'phone', '핸드폰 휴대폰 리모컨 각도기 옆모습 쓸모'],
  ['place', t`맥은 어디에 두나요?`, t`온몸이 화면에 들어오게 2.5m쯤 떨어진 곳에 두세요. 늘 같은 자리에 두면 지난 기록과 비교하기 쉬워요.`, 'camera', '맥북 노트북 컴퓨터 놓 위치 거리 자리 멀리 설치 카메라'],
  ['light', t`방의 밝기와 옷은 어떻게 하나요?`, t`방을 밝게 하고, 창을 등지지 마세요. 한쪽만 밝으면 창을 가려 주세요. 옷이 달라지면 값도 조금 달라질 수 있으니, 잴 때는 비슷한 옷을 입으세요.`, 'camera', '조명 불 어두워 어두운 창문 햇빛 입어 헐렁한 옷차림'],
  ['lost', t`카메라가 나를 못 찾으면 어떻게 해요?`, t`머리부터 발까지 화면에 들어오는지 보고, 한 걸음 뒤로 가 보세요. 방이 어두우면 불을 켜 주세요. 카메라 자리를 다시 맞출 수도 있어요.`, 'camera', '인식 안 돼 안돼 안 잡혀 못 잡아 몸이 안 보여 나가면 나가요 꺼져 고장'],
  ['stored', t`내 기록은 어디에 있어요?`, t`운동 기록과 잰 값, 몸 느낌은 이 컴퓨터 안에만 있어요. 만든 사람도 볼 수 없고, 계정도 없어요. 설정의 개인정보에서 폴더를 열어 볼 수 있어요.`, 'privacy', '저장 보관 데이터 서버 업로드 유출 밖으로 보내 전송 개인정보 안전 얼마나 오래 남아 언제까지'],
  ['video', t`영상도 저장되나요?`, t`영상은 이 컴퓨터 밖으로 나가지 않아요. 처음에는 저장도 꺼져 있고, 설정의 개인정보에서 켰을 때만 이 컴퓨터에 남아요. 저장한 영상만 따로 지울 수도 있어요.`, 'privacy', '녹화 촬영 동영상 카메라 화면 찍혀 비디오'],
  ['videos', t`따라 할 영상도 있어요?`, t`동작 화면의 영상으로 보기에 다른 곳에서 만든 영상이 있어요. 누르면 인터넷 브라우저에서 열려요.`, 'moves', '유튜브 시범 보여 볼 수 있어 어디서 봐 watch youtube'],
  ['delete', t`기록은 어떻게 지워요?`, t`설정의 개인정보에서 모든 기록을 지울 수 있어요. 하루의 기록은 전과 후 화면의 메모와 지우기에서 지워요. 지운 기록은 되돌릴 수 없어요.`, 'privacy', '삭제 없애 초기화 지우기 지우고 get rid of remove erase my records'],
  ['uninstall', t`앱을 지우면 기록도 없어져요?`, t`앱을 지워도 기록은 이 컴퓨터에 남아요. 기록까지 없애려면 앱을 지우기 전에 설정의 개인정보에서 모든 기록을 지우세요. 받은 모델은 설정의 모델에서 지워요.`, 'privacy', '앱 삭제 제거 언인스톨 없어지 사라지 남아 uninstall go away delete the app'],
  ['correct', t`잘못 적은 것을 고칠 수 있어요?`, t`키와 되찾고 싶은 동작은 설정의 나에서 언제든 고칠 수 있어요. 이미 잰 값과 날짜는 고칠 수 없고, 그날 기록을 지울 수는 있어요.`, 'me', '고쳐 고치 수정 정정 틀리게 입력 키 몸무게 날짜 기록 바꿔 correct edit wrong date'],
  ['export', t`기록을 내보낼 수 있어요?`, t`설정의 개인정보에서 JSON 파일이나 CSV 표로 받을 수 있어요. 받은 파일은 따로 지워야 해요.`, 'privacy', '엑셀 백업 파일 다운로드 옮기 꺼내'],
  ['offline', t`인터넷 없이도 되나요?`, t`운동하고, 재고, 여기서 물어보는 것은 인터넷 없이 돼요. 모델 받기, 새 버전 확인, 영상 링크, 폰 화면 받기에만 인터넷을 써요.`, 'privacy', '오프라인 와이파이 없이 비행기 네트워크 run offline without internet'],
  ['asked', t`여기서 물은 말은 어디로 가요?`, t`물은 말은 이 컴퓨터 밖으로 나가지 않아요. 답도 이 컴퓨터 안에서 찾아요. 이 창을 닫으면 물은 말은 남지 않아요.`, 'privacy', '질문 대화 저장 기록 남아 채팅'],
  ['plan', t`오늘 운동은 어떻게 정해요?`, t`쓸 시간, 돌볼 곳, 가진 도구, 난이도, 지난번 뒤의 몸 상태로 정해요. 오래 쉰 곳이 먼저 나오고, 돌볼 곳으로 고른 곳은 더 자주 나와요. 정하는 것은 모델이 아니라 정해 둔 규칙이에요.`, 'today', '계획 순서 고르 추천 기준 누가 짜 구성'],
  ['light_day', t`왜 어떤 날은 운동이 가벼워요?`, t`지난번 뒤에 더 불편했다고 답했거나 통증이 5점 이상이면 가볍게 해요. 저리거나 힘이 빠졌다고 답했거나 통증이 7점 이상이면 쉬어요. 조심하려고 정해 둔 규칙이에요.`, 'today', '적어 적은 줄었 쉬는 날 쉬라고 짧아'],
  ['often', t`얼마나 자주 해야 해요?`, t`며칠마다 해야 한다는 규칙은 없어요. 앱은 어제 한 동작을 되도록 피해서 오늘 것을 골라요. 몸이 편한 만큼 이어 가세요.`, 'today', '매일 일주일 몇 번 하루 두 번 빈도 주기'],
  ['missed', t`며칠 쉬었으면 어떻게 해요?`, t`밀린 날은 채우지 않아도 돼요. 오늘 것만 하면 돼요.`, 'today', '못 했 빠졌 오랜만 밀린 건너뛴 쉬었'],
  ['change_when', t`얼마나 하면 달라져요?`, t`언제 달라진다고 약속할 수 있는 사람은 없어요. 사람마다 달라요. 몇 주에 걸쳐 내 전과 후를 나란히 놓고 스스로 비교해 보세요.`, 'body', '언제쯤 언제부터 몇 주 몇 달 기간 좋아져 좋아질까 변화 효과'],
  ['error', t`오차는 무슨 뜻이에요?`, t`가만히 서 있어도 잴 때마다 값이 조금씩 달라요. 그 흔들리는 폭이 오차예요. 그보다 작은 차이는 달라졌다고 말하지 않아요.`, 'numbers', '띠 폭 범위 평소 흔들리는 정확 정확도 믿을'],
  ['spread', t`왜 날마다 숫자가 달라요?`, t`선 자리, 카메라 위치, 옷, 그날의 몸에 따라 값이 조금씩 달라져요. 하루 값보다 여러 날이 같은 쪽으로 이어지는지 보세요. 세 번 이어지면 달라진 것으로 봐요.`, 'numbers', '값 매일 들쭉날쭉 측정 다르게 나와 어제랑'],
  ['bent', t`왜 내 몸이 삐뚤게 보여요?`, t`잰 값대로 그린 그림이에요. 기울기를 3배로 보기를 켜면 작은 차이가 보이도록 실제보다 더 기울게 그려요. 그림 옆 버튼으로 실제 모습으로 돌아갈 수 있어요.`, 'body', '비뚤 삐뚤 휘어 기울어 틀어져 그림 과장 이상하게 내 몸 그림 crooked bent'],
  ['outline', t`화면에 보이는 윤곽은 뭐예요?`, t`카메라로 본 내 모습을 윤곽으로 그린 거예요. 카메라 화면 자체는 따로 켤 때만 보여요.`, 'camera', '그림자 실루엣 테두리 사람 모양 선 회색'],
  ['sides', t`오른쪽과 왼쪽은 누구 기준이에요?`, t`모두 내 몸 기준이에요. 서거나 앉아서 할 때 그림은 거울처럼 움직이니 보이는 대로 따라 하면 돼요.`, 'moves', '좌우 반대 거울 방향 헷갈려'],
  ['controls', t`운동 중에 멈추거나 넘기려면 어떻게 해요?`, t`스페이스 키로 멈추고, 오른쪽 화살표 키로 건너뛰고, R 키로 다시 해요. 끝내려면 Esc 키를 누르세요. 폰을 리모컨으로 써도 돼요.`, 'phone', '일시정지 건너뛰기 다음 단축키 키보드 정지 중단'],
  ['sound', t`소리와 목소리는 어디서 바꿔요?`, t`설정의 기기에서 목소리, 크기, 말하는 횟수를 바꿔요. 위쪽 소리 버튼으로 바로 끌 수도 있어요.`, 'device', '음성 음량 볼륨 커 크게 작게 시끄러 조용 음소거 말하는 안내 소리 꺼'],
  ['language', t`언어는 어디서 바꿔요?`, t`설정의 앱 정보에서 한국어와 영어 가운데 고를 수 있어요.`, 'about', '영어 한국어 English language 번역'],
  ['look', t`어두운 화면으로 바꿀 수 있어요?`, t`설정의 앱 정보에서 밝게, 어둡게, 시스템대로 가운데 골라요.`, 'about', '다크 모드 테마 색 밝은 눈부셔'],
  ['models', t`모델은 무엇이고 꼭 필요해요?`, t`모델은 묻는 말에 더 자유롭게 답하게 해 주는 파일이에요. 없어도 운동은 모두 되고, 여기서도 앱에 적어 둔 답을 찾아 드려요. 받은 모델은 이 컴퓨터 안에서만 돌아요.`, 'models', '인공지능 AI 언어 모델 지능 챗봇 받아야'],
  ['which_model', t`어떤 모델을 받으면 좋아요?`, t`컴퓨터의 메모리에 따라 달라요. 설정의 모델에서 이 컴퓨터에 맞는 것을 알려 드려요. 안 쓰게 되면 같은 곳에서 지울 수 있어요.`, 'models', '작은 모델 보통 큰 모델 용량 메모리 크기 다운로드 느려'],
  ['remove_move', t`하기 싫은 동작은 어떻게 빼요?`, t`오늘 화면에서 동작 위의 X를 누르거나, 그 동작의 화면 맨 아래에서 이 동작 빼기를 누르세요. 그 화면에서 언제든 다시 넣을 수 있어요.`, 'moves', '제외 안 나오게 싫어 빼고 바꾸 교체 대신 get rid of a movement exclude'],
  ['length', t`운동 시간은 어디서 바꿔요?`, t`오늘 화면에서 추를 끌어 10분, 15분, 20분, 30분 가운데 골라요. 재는 시간까지 들어간 시간이에요.`, 'today', '짧게 길게 분 시간이 없 오래 걸려'],
  ['level', t`난이도는 언제 올려요?`, t`지금 동작이 편하고 자세가 잘 지켜지면 한 단계 올려 보세요. 설정의 나에서 언제든 다시 내릴 수 있어요.`, 'me', '어렵게 쉽게 레벨 단계 강도 올리'],
  ['hard', t`동작이 너무 어려우면 어떻게 해요?`, t`동작마다 더 쉽게 하는 방법이 화면 아래쪽에 있어요. 그래도 힘들면 건너뛰어도 되고, 오늘 운동에서 뺄 수도 있어요.`, 'moves', '힘들 힘들어요 버거 어려워 벅차 hard difficult'],
  ['enough', t`하루에 몇 분이면 충분해요?`, t`정해진 답은 없어요. 10분, 15분, 20분, 30분 가운데 고르면 그 시간에 맞춰 동작을 골라 드려요.`, 'today', '10분이면 15분이면 충분 적당 짧아도'],
  ['things', t`도구가 없으면 어떻게 해요?`, t`설정의 나에서 가진 것만 골라 두면 그것으로 할 수 있는 동작만 나와요. 도구 없이 하는 동작도 있어요.`, 'me', '필요 필요해 준비물 준비 도구 장비 꼭 있어야 무엇이 뭐가 필요'],
  ['goals', t`되찾고 싶은 동작은 무엇이에요?`, t`바닥에서 일어나기처럼 다시 잘하고 싶은 움직임을 내 말로 적는 곳이에요. 일주일에 한 번쯤 얼마나 되는지 물어봐요.`, 'me', '목표 적는 설정 되찾'],
  ['height', t`키는 왜 적어요?`, t`화면 속 길이를 cm로 바꿀 때 써요. 적은 키는 이 컴퓨터에만 있어요.`, 'me', '신장 센티 입력'],
  ['measure', t`전과 후는 어떻게 재요?`, t`운동 전과 후에 카메라 앞에 잠깐 서면 어깨, 골반, 머리의 위치를 어림해요. 설정의 나에서 4초만, 짧게, 자세히 가운데 고를 수 있어요.`, 'me', '측정 자세 비교 카메라로 재는 방법'],
  ['blind', t`카메라가 못 보는 것도 있어요?`, t`있어요. 앞에서 보는 카메라는 허리가 젖혀지는 정도나 어느 근육에 힘이 들어가는지 볼 수 없어요. 동작마다 못 보는 것을 따로 적어 두었어요.`, 'moves', '한계 카메라 정확 근육 뼈 안 보이는'],
  ['photo', t`등 사진은 무엇에 써요?`, t`등을 찍고 어깨와 허리에 점을 맞추면 양쪽 높이를 비교할 수 있어요. 사진은 저장하지 않고 점의 위치와 값만 남겨요. 일주일에 한 번쯤이면 돼요.`, 'photo', '얼굴 사진 찍 점 맞추 뒷모습'],
  ['health', t`걸음과 수면은 어떻게 가져와요?`, t`아이폰 건강 앱에서 내보낸 파일을 고르면 걸음, 잠, 몸무게를 하루 한 줄로 남겨요. 심박이나 진료 기록은 남기지 않아요.`, 'health', '건강 앱 애플 워치 만보기 체중 잠 올려 넣어 불러 import upload health data'],
  ['device', t`의료기기인가요?`, t`의료기기가 아니에요. 병이 있는지 알아보거나 고쳐 주지 않아요. 운동을 따라 하고 내 전과 후를 비교해 보는 앱이에요.`, 'about', '의사 병원 앱 정체 무슨 앱 주추 뭐야'],
  ['doctor', t`언제 병원에 가야 해요?`, t`갑자기 심해지거나, 저리거나, 힘이 빠지거나, 몇 주가 지나도 그대로면 병원에 가세요. 가슴이 아프거나 숨쉬기가 몹시 힘들면 바로 119에 전화하세요.`, null, '의사 진료 상담 심하면 응급'],
  ['free', t`돈을 내야 하나요?`, t`무료예요. 광고도 계정도 없어요.`, 'about', '가격 요금 구독 결제 유료 광고 회원가입 로그인'],
  ['update', t`새 버전은 어떻게 받아요?`, t`설정의 앱 정보에서 새 버전 확인을 켜면, 새 버전이 있는지 GitHub에 물어봐요. 처음에는 꺼져 있어요.`, 'about', '업데이트 최신 버전'],
  ['other', t`수영이나 요가 같은 다른 운동은요?`, t`다른 운동은 이 앱에 적어 둔 것이 없어서 말씀드리기 어려워요. 앱에 있는 동작 가운데서는 함께 골라 드릴 수 있어요.`, 'moves', ''],
  ['can', t`무엇을 물어볼 수 있어요?`, t`동작 하는 법, 내 기록, 오늘 운동, 앱 쓰는 법을 물어보세요. 운동 시간이나 돌볼 곳도 여기서 바꿀 수 있어요.`, 'moves', '안녕 도와줘 뭘 할 수 있어 기능 사용법 너는 누구'],
].map(([id, title, say, to, keys]) => ({ id, kind: 'app', title, keys, text: say, say, show: to ? [page(to)] : [] }));

const PROOF = {
  none: '이 동작을 따로 본 연구는 찾지 못했어요.', little: '비슷한 운동을 본 연구가 있어요. 이 동작만 따로 본 것은 아니에요.', some: '이 동작과 가까운 운동을 본 연구가 있어요.',
};
/** Other names people use for the movements of the app. */
const ALIAS = {
  tall_stand: '바르게 서기, 바른 자세', box_squat: '스쿼트, 스쾃, squat', hip_hinge: '힙힌지, 힌지, hinge', one_leg: '한 발 서기, 외발', arm_raise: '만세', half_kneel_front: '장요근, 고관절 스트레칭',
  neck_turn: '목 돌리기', trunk_turn: '허리 돌리기, 몸통 비틀기', shoulder_down: '으쓱', jaw_straight: '입 벌리기', band_row: '로우, 로잉', bird_dog: '버드독, 버드도그, bird dog', side_plank: '플랭크, plank',
  dead_bug: '데드버그, dead bug', glute_bridge: '브릿지, 브리지, bridge', child_reach: '아기 자세, 차일드', open_book: '오픈북, open book', chin_nod: '친턱, 턱 당기기, chin tuck', roller_chest: '폼롤러', breath_lying: '복식호흡, 누워서 숨', knee_pushup_plus: '푸시업, 푸쉬업, 팔굽혀펴기, push-up, pushup',
};
const list = (words) => words.map((w) => t(w)).join(', ');
const span = (s) => (s % 60 ? t`${s}초` : t`${s / 60}분`);
const dose = (e) => t`한 번에 ${e.mode === 'turn' ? t`${e.cycles}번` : e.reps ? t`${e.reps}번` : span(e.holdSec)}, ${e.sets}세트`;
const proof = (e) => [t(PROOF[e.proof.level]), ...e.proof.refs.map((r) => `${t(EVIDENCE[r].who)}: ${t(EVIDENCE[r].says)}`)].join(' ');

/** One part of a movement in ready sentences. Without a part: what it is and how it goes. */
export function moveSay(id, part = null) {
  const e = EXERCISE[id], how = e.how.map((x) => t(x)).join(' '), stop = e.stop ? ' ' + t(e.stop) : '';
  switch (part) {
    case 'why': return t(e.why);
    case 'watch': return t`이것만 조심하세요. ${t(e.dont)}.` + stop;
    case 'easier': return e.easier ? t`더 쉽게는 이렇게 해요. ${t(e.easier)}.` : t`더 쉬운 방법은 따로 없어요. 편한 만큼만 작게 움직이세요.`;
    case 'harder': return e.harder ? t`더 어렵게는 이렇게 해요. ${t(e.harder)}.` : t`더 어려운 방법은 따로 없어요.`;
    case 'gear': { const names = list(e.gear.map((g) => GEAR[g])); return names ? t`필요한 것은 ${names}${be(names)}.` : t`준비물 없이 할 수 있어요.`; }
    case 'proof': return proof(e);
    case 'dose': return t`${dose(e)}예요.` + (e.sides === 'each' ? ' ' + t`한쪽씩 해요.` : '');
    case 'camera': return t`카메라가 보는 것은 ${t(e.sees)}. 못 보는 것은 ${t(e.blind)}.`;
    case 'video': return (VIDEOS[id] ?? []).length ? t`이 동작의 화면에 있는 영상으로 보기에서 열 수 있어요.` : t`이 동작은 골라 둔 영상이 없어요.`;
    case 'how': return how;
    default: return `${t(e.why)} ${e.how.slice(0, 2).map((x) => t(x)).join(' ')}`;
  }
}
const PARTS = [
  ['harder', /어렵게|더 힘들게|더 세게|시시|너무 쉬|쉬워|\b(?:harder|too easy)\b/i], ['easier', /쉽게|쉬운|힘들|어려|못 하겠|못하겠|안 돼|안돼|\b(?:easier|too hard|can't do)\b/i],
  ['watch', /주의|조심|틀리|틀린|실수|잘못|하면 안|\b(?:careful|mistakes?|wrong|avoid)\b/i], ['gear', /준비물|필요|없으면|없는데|없이|대신|\b(?:need|without|instead)\b/i],
  ['proof', /근거|연구|효과|논문|과학|정말|\b(?:evidence|study|studies|proof|work)\b/i], ['dose', /몇\s*(?:번|세트|초|분|회)|얼마나|횟수|오래|\b(?:how (?:many|long|often)|sets|reps)\b/i],
  ['watch', /맞아|맞나|맞는 ?(?:거|건|지)|이래도 ?(?:돼|되)|\b(?:am i doing (?:it|this) right|is (?:this|that|it) (?:right|normal))\b/i], // a doubt, when nothing else is asked
  ['camera', /카메라|인식|\bcamera\b/i], ['video', /영상|유튜브|\b(?:videos?|youtube)\b/i], ['why', /왜|이유|어디에 좋|뭐가 좋|뭐에 좋|무슨 도움|\b(?:why|good for)\b/i], ['how', /어떻게|방법|하는 법|알려|보여|설명|\b(?:how|show me|explain)\b/i],
];
/** "Say it simply", "shorter, please": about the answer, not about the movement or the plan. The question without such words. */
export const plainly = (question) => question.replace(/(?:쉽게|쉬운 말로|짧게|길게|자세히|자세하게|간단히|간단하게|천천히)\s*(?=(?:(?:좀|더|다시|한 ?번만?)\s*)*(?:말|설명|알려|풀어|얘기|이야기|답|가르쳐|요약|정리))/g, '')
  .replace(/\b(?:explain|tell|say|describe|put|answer)\b((?:\s+(?:it|this|that|me|us|to|to me))*)\s+(?:more\s+|a (?:bit|little)\s+)*(?:simply|simpler|easier|shorter|briefly|in short|in (?:simple|simpler|plain) (?:words|terms|language))\b/gi, 'explain$1');
/** "짧게 설명해 줘", "explain it more simply": how to say it, and nothing about what. */
export const onlyManner = (question) => plainly(question) !== question && !words(plainly(question).replace(/설명|말씀|말|요약|정리|얘기|이야기|가르쳐|풀어|답|부탁|다시|\b(?:again|could|would|to)\b/gi, ' ')).some((w) => !EMPTY.test(w) && !/^(?:해|해주|해줘|해주세|하|드려|요)$/.test(w));
export const partOf = (asked) => { const question = plainly(asked); return PARTS.find(([, pattern]) => pattern.test(question))?.[0] ?? null; };

function moveText(e) {
  return [t(e.why), t`하는 법:` + ' ' + e.how.map((x) => t(x)).join(' '), t`조심할 것:` + ' ' + t(e.dont) + '.', e.easier && t`더 쉽게:` + ' ' + t(e.easier) + '.', e.harder && t`더 어렵게:` + ' ' + t(e.harder) + '.',
    e.stop && t(e.stop), moveSay(e.id, 'gear'), dose(e) + '.', moveSay(e.id, 'camera'), proof(e)].filter(Boolean).join(' ');
}
const moves = () => EXERCISES.map((e) => ({
  id: e.id, kind: 'move', title: t(e.name), keys: `${ALIAS[e.id] ?? ''} ${list(e.areas.map((a) => AREAS[a]))} ${t(PLACES[e.place])} ${list(e.gear.map((g) => GEAR[g]))}`,
  text: moveText(e), say: moveSay(e.id), show: [move(e.id)],
}));
const metrics = () => Object.entries(METRICS).filter(([, d]) => d.tier !== 'C').map(([id, d]) => {
  const what = t`${t(d.label)}: ${t(d.how)}.`, usual = t`잴 때마다 ${d.mdc0}${t(d.unit)}쯤은 다르게 나올 수 있어요.`, caution = d.caution ? ' ' + t(d.caution) : '';
  return { id, kind: 'metric', title: t(d.label), keys: '값 숫자 재는 측정', text: `${what}${caution} ${usual}`, say: `${what}${caution} ${usual}`, show: [{ kind: 'metric', id }] };
});

// ---- search ---------------------------------------------------------------------------------------------------------
const ENDINGS = /(?:에서는|에서|으로|까지|부터|이나|에는|한테|은|는|이|가|을|를|에|도|로|의|와|과|만|요)$/;
const EMPTY = /^(?:방법|설명|설명해|설명해줘|설명해주세|말해|말해줘|말해주세|가르쳐|가르쳐줘|궁금|궁금해|tell|explain|please|about|you|that|오늘|지금|요즘|너무|어디|이거|그거|저거|이건|그건|이|그|저|좀|더|뭐|뭐야|뭔가|뭐예|왜|어떻게|어떤|무슨|알려줘|알려|알려주세|주세|줘|해|해요|하나|할|하는|하면|하고|돼|되나|되|있어|있나|있는|나|내|제|수|것|거|게|건|법|좋아|좋을까|싶어|싶은데|운동|동작|the|a|an|is|are|do|does|i|my|to|it|this|of|in|can|what|how|for|me)$/i;
const SAME = [
  [/뻐근|결리|결림|결려|뭉치|뭉친|뭉침|뭉쳤|뻣뻣|찌뿌둥/, '늘려요 풀어요 늘리기'], [/승모/, '어깨'], [/거북목|일자목/, '목 고개 머리 앞으로'], [/굽은 등|라운드 ?숄더|구부정/, '윗등 가슴 펴기'], [/호흡/, '숨쉬기'],
  [/복근|코어|뱃살/, '배 허리'], [/날개뼈|견갑/, '날개뼈 어깨 윗등'], [/종아리|발바닥/, '발목 발'], [/하체/, '다리 허벅지 엉덩이'], [/사무실|회사|책상/, '앉아 의자'], [/핸드폰|휴대폰|스마트폰/, '폰'], [/노트북|맥북/, '맥'],
];
const words = (text) => text.toLowerCase().normalize('NFC').split(/[^\p{L}\p{N}]+/u).map((w) => { const bare = w.replace(ENDINGS, ''); return bare || w; }).filter(Boolean);
/** Pairs of neighbouring letters, four at a time in Latin words. A shorter word (목, 등, 숨) counts whole. */
const pairs = (text) => new Set(words(text).flatMap((w) => { const n = /^[a-z]/.test(w) ? 4 : 2; return w.length < n ? [w] : Array.from({ length: w.length - n + 1 }, (_, i) => w.slice(i, i + n)); }));

let shelf = null;
/** Everything there is, in the present language. */
export function library() {
  if (shelf?.lang === getLang()) return shelf;
  const entries = [...moves(), ...about(), ...metrics()].map((e) => ({ ...e, head: pairs(`${e.title} ${e.keys}`), body: pairs(e.text) })), seen = new Map();
  for (const e of entries) for (const p of new Set([...e.head, ...e.body])) seen.set(p, (seen.get(p) ?? 0) + 1);
  const rare = (p) => Math.log((entries.length + 1) / ((seen.get(p) ?? 0) + .5));
  return shelf = { lang: getLang(), entries, rare, of: (kind, id) => entries.find((e) => e.kind === kind && e.id === id) };
}

/** The closest entries, best first, each with a score from 0 to 1: how much of what was asked for it answers. */
export function search(question, { limit = 5 } = {}) {
  const { entries, rare } = library(), asked = words(question).filter((w) => !EMPTY.test(w)).join(' ');
  const own = [...pairs(asked)], more = [...pairs(SAME.filter(([p]) => p.test(question)).map(([, w]) => w).join(' '))].filter((p) => !own.includes(p));
  const all = own.reduce((n, p) => n + rare(p), 0) || 1;
  const hit = (e, p) => (e.head.has(p) ? 1 : e.body.has(p) ? .4 : 0) * rare(p);
  return entries.filter((e) => e.id !== 'other').map((e) => ({ entry: e, score: Math.min(1, (own.reduce((n, p) => n + hit(e, p), 0) + .5 * more.reduce((n, p) => n + hit(e, p), 0)) / all) }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Whether a text can be about one of these movements: no other description fits it clearly better. */
export function fitsMove(text, ids) {
  const { entries, rare } = library(), said = [...pairs(text)], near = (e) => said.reduce((n, p) => n + (e.head.has(p) || e.body.has(p) ? rare(p) : 0), 0), all = entries.filter((e) => e.kind === 'move');
  return Math.max(...all.filter((e) => ids.includes(e.id)).map(near)) >= .7 * Math.max(...all.map(near));
}

// ---- what a question is about ---------------------------------------------------------------------------------------
const AREA_WORDS = {
  jaw: /턱|\bjaw\b/i, neck: /(?<![가-힣])(?:뒷)?목(?![적표요소숨])|거북목|일자목|고개|\bneck\b/i, shoulder: /어깨|승모|\bshoulders?\b/i, chest: /가슴|\bchest\b/i,
  upperBack: /윗등|날개뼈|굽은 등|(?<![가-힣])등(?=이|을|은|도|에|과|\s|$|운동)|\bupper back\b/i, ribs: /갈비|옆구리|\bribs?\b/i, belly: /복근|뱃살|코어|(?<![가-힣])배(?=를|가|에|도|와|\s|$)|\b(?:belly|abs|core)\b/i,
  lowerBack: /허리|(?<!upper )\bback\b/i, hip: /골반|엉덩이|고관절|\b(?:hips?|pelvis|glutes?)\b/i, thigh: /허벅지|다리(?!미)|하체|\b(?:thighs?|legs?)\b/i, knee: /무릎|\bknees?\b/i, foot: /발목|발바닥|종아리|(?<![가-힣])발(?=이|을|도|\s)|\b(?:foot|feet|ankles?|cal(?:f|ves))\b/i,
};
export const areasIn = (text) => Object.keys(AREA_WORDS).filter((a) => AREA_WORDS[a].test(text));
export const withoutAreas = (text) => Object.values(AREA_WORDS).reduce((rest, word) => rest.replace(new RegExp(word.source, 'gi'), ' '), text);
export const GEAR_WORDS = { chair: /의자|\bchair\b/i, band: /밴드|\bbands?\b/i, roller: /롤러|\broller\b/i, towel: /수건|\btowel\b/i, cushion: /방석|쿠션|\bcushion\b/i };
const PLACE_WORDS = { sit: /앉아(?! ?있)|앉은 ?채|사무실|회사|책상|\b(?:sitting|seated|desk|office)\b/i, stand: /서서|선 채|\bstanding\b/i, mat: /누워|눕|매트|바닥에서|\b(?:lying|mat|floor)\b/i };
/** The things a question says are not there: "밴드 없는데 의자로…", "without a chair or a band". */
export function missing(question) {
  const before = question.match(/^(.*?)(?:없|말고)/)?.[1].split(/있는데|있고|있지만|있어서|있으니/).pop() ?? '', after = question.match(/\b(?:without|no|(?:don['’]?t|do not) have)\b(.*?)(?:\b(?:but|with|using|only|just)\b|[,.;]|$)/i)?.[1] ?? '';
  return Object.keys(GEAR_WORDS).filter((g) => GEAR_WORDS[g].test(after) || (GEAR_WORDS[g].test(before) && !new RegExp(`(?:${GEAR_WORDS[g].source})(?:으로|로)`, 'i').test(before)));
}
const squeeze = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Movements that a text calls by their name, or by another name people use. */
export function movesNamed(text, { alias = true } = {}) {
  const flat = squeeze(text);
  return EXERCISES.filter((e) => flat.includes(squeeze(t(e.name))) || (alias && (ALIAS[e.id] ?? '').split(', ').some((w) => w && flat.includes(squeeze(w))))).map((e) => e.id);
}

/** Whether a movement may be suggested to this person: not taken out, and nothing they told about their health speaks against it. */
export const suggests = (config = {}) => (id) => !(config.exercisesOff ?? []).includes(id) && suits(EXERCISE[id], config.safety?.flags);

/** Movements for a part of the body, a place or a thing, those the person can do first; null when the question names none of these. */
export function movesFor(question, config = {}) {
  const areas = areasIn(question), places = Object.keys(PLACE_WORDS).filter((p) => PLACE_WORDS[p].test(question)), breath = /호흡|숨/.test(question) || /\bbreath/i.test(question);
  const lacks = missing(question), gear = Object.keys(GEAR_WORDS).filter((g) => GEAR_WORDS[g].test(question) && !lacks.includes(g) && (g !== 'chair' || !places.includes('sit')));
  if (!areas.length && !places.length && !gear.length && !breath) return null;
  const has = config.gear ?? DEFAULT_GEAR, may = suggests(config), can = (e) => e.gear.every((g) => has.includes(g)) && e.level <= (config.level ?? 1);
  const fits = EXERCISES.filter((e) => may(e.id) && (!areas.length || e.areas.some((a) => areas.includes(a))) && (!places.length || places.includes(e.place)) && (!gear.length || gear.some((g) => e.gear.includes(g))) && (!breath || e.pattern === 'breath') && !e.gear.some((g) => lacks.includes(g)));
  const near = (e) => { const i = e.areas.findIndex((a) => areas.includes(a)); return i < 0 ? 9 : i; };
  const flat = /누워|누운|눕|\blying\b|\bon my back\b/i.test(question) ? fits.filter((e) => e.name.includes('누워')) : []; // the mat also holds kneeling, which is no lying
  return (flat.length ? flat : fits).sort((a, b) => can(b) - can(a) || near(a) - near(b)).map((e) => e.id);
}
