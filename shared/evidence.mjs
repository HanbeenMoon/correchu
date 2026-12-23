// Studies behind the exercises. who: who was studied. says: what was found, never a promise. Each PubMed number was checked
// against its Europe PMC record on 2026-12-23 (title, year, abstract). proof.level in exercises.mjs says how close a study is.
const pubmed = (id) => `https://pubmed.ncbi.nlm.nih.gov/${id}/`;

export const EVIDENCE = Object.freeze({
  strength_balance_2014: { who: '운동하는 사람 26,610명의 시험 모음', says: '근력 운동과 균형 운동을 한 쪽은 운동하다 다치는 일이 적은 편이었고, 스트레칭은 차이가 없었어요.', year: 2014, url: pubmed(24100287) },
  neck_strength_2015: { who: '목이 아픈 어른의 시험 모음', says: '목, 어깨, 날개뼈 둘레의 근력 운동이 목 아픔과 움직임에 도움이 될 수 있었지만, 근거가 아주 확실하지는 않았어요.', year: 2015, url: pubmed(25629215) },
  back_exercise_2021: { who: '석 달 넘게 허리가 아픈 어른의 시험 모음', says: '여러 운동을 한 쪽이 안 한 쪽보다 덜 아팠고, 움직임의 차이는 작았어요.', year: 2021, url: pubmed(34580864) },
  pushup_plus_2019: { who: '연구 19개, 356명', says: '팔굽혀펴기 끝에 한 번 더 미는 동작에서 날개뼈를 잡아 주는 앞톱니근이 많이 일했어요.', year: 2019, url: pubmed(31584855) },
  hip_flexor_2021: { who: '건강한 남자 23명', says: '골반 앞쪽을 한 번 늘인 바로 뒤에 골반 기울기가 1도쯤 줄었고, 허리 곡선은 그대로였어요.', year: 2021, url: pubmed(34090549) },
  neck_breath_2025: { who: '목이 오래 아프거나 머리가 앞으로 나온 사람의 시험 모음', says: '숨 연습을 함께 한 쪽은 머리 위치가 나아졌지만 아픔 차이는 작았고, 근거는 아주 약했어요.', year: 2025, url: pubmed(41007191) },
  neck_flexor_2018: { who: '목이 오래 아픈 사람의 연구 모음', says: '목 앞 깊은 근육을 연습한 뒤 그 근육을 맞춰 쓰는 능력과 머리, 목의 자세가 나아졌어요.', year: 2018, url: pubmed(30486819) },
  forward_head_2018: { who: '머리가 앞으로 나온 사람 627명', says: '운동을 한 쪽은 머리 위치가 나아지고 목이 덜 아팠어요.', year: 2018, url: pubmed(30107937) },
  jaw_guideline_2023: { who: '턱이 석 달 넘게 아픈 사람을 위한 권고', says: '전문가가 봐 주는 턱 운동을 강하게 권했고, 집에서 하는 운동은 평소 관리의 하나로 권했어요.', year: 2023, url: pubmed(38101929) },
});
