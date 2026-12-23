// Registry of every number the app records: label, unit, sign meaning, trust tier, provisional error.
//
// Sign rule for the whole app: plus = towards the person's own right (or "right side lower" for a tilt line,
// "turned to the right" for a rotation, "right side higher" for the back in a forward bend, "forward" for sagittal).
//
// tier  A: used to judge change over days, once the change is larger than the personal error
//       B: usable only against the same step on another day; shown, not judged alone
//       C: experimental (depth or mesh estimate); direction hint only, never judged
// mdc0  provisional smallest change worth believing, used until personal repeats exist (see SPEC.md, RESEARCH.md 8)
// better 'higher' | 'lower' | 'none'. Asymmetry values are 'none': closer to zero is not proven to be better for this person.

const T = (o) => Object.freeze({ digits: 1, signed: true, better: 'none', caution: '', ...o });

export const METRICS = Object.freeze({
  // --- standing alignment -------------------------------------------------------------------------------------------
  head_tilt: T({ label: '머리 기울기', unit: '°', tier: 'B', group: '서기', mdc0: 3,
    plus: '머리가 오른쪽으로 기울어짐', minus: '머리가 왼쪽으로 기울어짐', zero: '머리가 수평',
    how: '양쪽 귀를 잇는 선의 기울기. 정면과 후면을 평균해 카메라 기울기를 없앰' }),
  shoulder_tilt: T({ label: '어깨 기울기', unit: '°', tier: 'A', group: '서기', mdc0: 2.5,
    plus: '오른쪽 어깨가 낮음', minus: '왼쪽 어깨가 낮음', zero: '어깨가 수평',
    how: '양쪽 어깨 점을 잇는 선의 기울기. 정면과 후면 평균' }),
  pelvis_tilt: T({ label: '골반 기울기', unit: '°', tier: 'B', group: '서기', mdc0: 3,
    plus: '오른쪽 골반이 낮음', minus: '왼쪽 골반이 낮음', zero: '골반이 수평',
    how: '양쪽 엉덩관절 추정점을 잇는 선의 기울기. 정면과 후면 평균',
    caution: '골반뼈 능선이 아니라 엉덩관절 추정점이에요. 건강한 사람도 2° 안팎은 흔해요.' }),
  trunk_lean: T({ label: '몸통 기울기', unit: '°', tier: 'A', group: '서기', mdc0: 2,
    plus: '몸통이 오른쪽으로 기울어짐', minus: '몸통이 왼쪽으로 기울어짐', zero: '몸통이 수직',
    how: '골반 가운데에서 어깨 가운데로 가는 선과 수직선의 각도. 정면과 후면 평균' }),
  trunk_shift: T({ label: '몸통 치우침', unit: 'cm', tier: 'A', group: '서기', mdc0: 2,
    plus: '어깨가 골반보다 오른쪽', minus: '어깨가 골반보다 왼쪽', zero: '어깨가 골반 바로 위',
    how: '어깨 가운데와 골반 가운데의 좌우 거리. 키로 환산한 약 cm. 정면과 후면 평균',
    caution: 'cm는 키와 눈-발목 비율로 환산한 어림값이에요.' }),
  head_shift: T({ label: '머리 치우침', unit: 'cm', tier: 'B', group: '서기', mdc0: 2,
    plus: '머리가 어깨 가운데보다 오른쪽', minus: '머리가 어깨 가운데보다 왼쪽', zero: '머리가 어깨 가운데 위',
    how: '두 귀 가운데와 어깨 가운데의 좌우 거리. 약 cm. 정면과 후면 평균' }),
  pelvis_shift: T({ label: '골반 치우침', unit: 'cm', tier: 'A', group: '서기', mdc0: 2.5,
    plus: '골반이 발보다 오른쪽', minus: '골반이 발보다 왼쪽', zero: '골반이 두 발 가운데 위',
    how: '골반 가운데와 두 발목 가운데의 좌우 거리. 약 cm. 정면과 후면 평균' }),
  arm_gap: T({ label: '팔과 몸 사이 차이', unit: 'cm', tier: 'B', group: '서기', mdc0: 3,
    plus: '오른팔이 몸에서 더 떨어짐', minus: '왼팔이 몸에서 더 떨어짐', zero: '양쪽 간격이 같음',
    how: '손목과 엉덩관절의 좌우 거리를 오른쪽에서 왼쪽을 뺀 값. 약 cm' }),
  twist: T({ label: '어깨와 골반의 비틀림', unit: '°', tier: 'C', group: '서기', mdc0: 10,
    plus: '어깨가 골반보다 오른쪽으로 돌아감', minus: '어깨가 골반보다 왼쪽으로 돌아감', zero: '어깨와 골반이 나란함',
    how: '모델이 추정한 깊이로 계산한 어깨 회전에서 골반 회전을 뺀 값', caution: '카메라 한 대의 깊이 추정이라 방향만 참고해요. 척추뼈 회전이 아니에요.' }),
  shoulder_yaw: T({ label: '어깨 회전', unit: '°', tier: 'C', group: '서기', mdc0: 10,
    plus: '어깨가 오른쪽으로 돌아감', minus: '어깨가 왼쪽으로 돌아감', zero: '어깨가 정면', how: '모델이 추정한 깊이로 계산',
    caution: '카메라 한 대의 깊이 추정이라 방향만 참고해요.' }),
  pelvis_yaw: T({ label: '골반 회전', unit: '°', tier: 'C', group: '서기', mdc0: 10,
    plus: '골반이 오른쪽으로 돌아감', minus: '골반이 왼쪽으로 돌아감', zero: '골반이 정면', how: '모델이 추정한 깊이로 계산',
    caution: '카메라 한 대의 깊이 추정이라 방향만 참고해요.' }),
  knee_dev_r: T({ label: '오른무릎 안쪽 정도', unit: '°', tier: 'B', group: '서기', mdc0: 6,
    plus: '오른무릎이 안쪽', minus: '오른무릎이 바깥쪽', zero: '오른다리가 곧음', how: '엉덩관절-무릎-발목이 정면에서 꺾인 각도' }),
  knee_dev_l: T({ label: '왼무릎 안쪽 정도', unit: '°', tier: 'B', group: '서기', mdc0: 6,
    plus: '왼무릎이 안쪽', minus: '왼무릎이 바깥쪽', zero: '왼다리가 곧음', how: '엉덩관절-무릎-발목이 정면에서 꺾인 각도' }),
  stance_width: T({ label: '발 너비', unit: 'cm', signed: false, tier: 'B', group: '서기', mdc0: 3, how: '두 발목 가운데의 좌우 거리. 약 cm',
    caution: '발 너비가 달라지면 골반과 다리 값도 달라져요. 발 표시에 맞춰 서세요.' }),
  foot_out_r: T({ label: '오른발 끝 방향', unit: '°', digits: 0, tier: 'C', group: '서기', mdc0: 10,
    plus: '오른발 끝이 바깥쪽', minus: '오른발 끝이 안쪽', zero: '오른발 끝이 정면', how: '정면에서 발목과 발끝의 좌우 거리로 어림한 각도',
    caution: '앞에서 본 어림값이라 방향만 참고해요.' }),
  foot_out_l: T({ label: '왼발 끝 방향', unit: '°', digits: 0, tier: 'C', group: '서기', mdc0: 10,
    plus: '왼발 끝이 바깥쪽', minus: '왼발 끝이 안쪽', zero: '왼발 끝이 정면', how: '정면에서 발목과 발끝의 좌우 거리로 어림한 각도',
    caution: '앞에서 본 어림값이라 방향만 참고해요.' }),
  camera_roll: T({ label: '카메라 기울기 추정', unit: '°', tier: 'C', group: '점검', mdc0: 1,
    plus: '화면이 시계 방향으로 기울어짐', minus: '화면이 반시계 방향으로 기울어짐', zero: '카메라가 수평',
    how: '정면과 후면 기울기 차이의 절반. 몸이 아니라 카메라 상태를 봐요' }),

  // --- side view ----------------------------------------------------------------------------------------------------
  head_forward: T({ label: '머리 앞으로 나온 정도', unit: '°', tier: 'B', group: '옆모습', mdc0: 5,
    plus: '머리가 어깨보다 앞', minus: '머리가 어깨보다 뒤', zero: '귀가 어깨 바로 위', how: '어깨에서 귀로 가는 선과 수직선의 각도' }),
  trunk_forward: T({ label: '몸통 앞뒤 기울기', unit: '°', tier: 'B', group: '옆모습', mdc0: 3,
    plus: '몸통이 앞으로 기울어짐', minus: '몸통이 뒤로 기울어짐', zero: '몸통이 수직', how: '골반에서 어깨로 가는 선과 수직선의 각도' }),
  pelvis_forward: T({ label: '골반 앞뒤 위치', unit: 'cm', tier: 'B', group: '옆모습', mdc0: 3,
    plus: '골반이 발목보다 앞', minus: '골반이 발목보다 뒤', zero: '골반이 발목 바로 위', how: '엉덩관절과 발목의 앞뒤 거리. 약 cm' }),

  // --- side view from the second camera: another place, another tilt, so never mixed with the values above ---
  head_forward_2: T({ label: '머리 앞으로 나온 정도(두 번째 카메라)', unit: '°', tier: 'B', group: '옆모습', mdc0: 5,
    plus: '머리가 어깨보다 앞', minus: '머리가 어깨보다 뒤', zero: '귀가 어깨 위', how: '앞모습을 재는 동안 옆 카메라로 본 같은 각도' }),
  trunk_forward_2: T({ label: '몸통 앞뒤 기울기(두 번째 카메라)', unit: '°', tier: 'B', group: '옆모습', mdc0: 3,
    plus: '몸통이 앞으로 기울어짐', minus: '몸통이 뒤로 기울어짐', zero: '몸통이 곧음', how: '앞모습을 재는 동안 옆 카메라로 본 같은 각도' }),
  pelvis_forward_2: T({ label: '골반 앞뒤 위치(두 번째 카메라)', unit: 'cm', tier: 'B', group: '옆모습', mdc0: 3,
    plus: '골반이 발목보다 앞', minus: '골반이 발목보다 뒤', zero: '골반이 발목 위', how: '앞모습을 재는 동안 옆 카메라로 본 같은 거리' }),

  // --- squat --------------------------------------------------------------------------------------------------------
  sq_reps: T({ label: '스쿼트 횟수', unit: '회', digits: 0, signed: false, tier: 'B', group: '스쿼트', mdc0: 1, how: '골반 높이가 내려갔다 올라온 횟수' }),
  sq_depth: T({ label: '스쿼트 깊이', unit: '%', digits: 0, signed: false, tier: 'B', group: '스쿼트', mdc0: 10,
    how: '골반이 내려간 거리를 서 있을 때 골반 높이로 나눈 값' }),
  sq_up_time: T({ label: '일어나는 시간', unit: '초', signed: false, tier: 'B', group: '스쿼트', mdc0: 0.5, how: '바닥에서 다시 선 자세까지 걸린 시간' }),
  sq_shift_up: T({ label: '일어날 때 골반 쏠림', unit: 'cm', tier: 'A', group: '스쿼트', mdc0: 2.5,
    plus: '골반이 오른쪽으로 쏠림', minus: '골반이 왼쪽으로 쏠림', zero: '골반이 가운데로 올라옴',
    how: '일어나는 동안 골반 가운데가 시작 자세보다 좌우로 가장 멀리 간 거리. 반복 평균' }),
  sq_shift_down: T({ label: '앉을 때 골반 쏠림', unit: 'cm', tier: 'B', group: '스쿼트', mdc0: 2.5,
    plus: '앉을 때 골반이 오른쪽으로 쏠림', minus: '앉을 때 골반이 왼쪽으로 쏠림', zero: '골반이 가운데로 내려감', how: '앉는 동안 같은 계산' }),
  sq_yaw_up: T({ label: '일어날 때 골반 회전(카메라)', unit: '°', tier: 'C', group: '스쿼트', mdc0: 10,
    plus: '골반이 오른쪽으로 돌아감', minus: '골반이 왼쪽으로 돌아감', zero: '골반이 정면을 유지',
    how: '모델이 추정한 깊이로 계산한 변화', caution: '방향만 참고해요. 정확히 보려면 폰을 골반에 붙인 측정을 쓰세요.' }),
  sq_yaw_up_imu: T({ label: '일어날 때 골반 회전(폰)', unit: '°', tier: 'A', group: '스쿼트', mdc0: 5,
    plus: '골반이 오른쪽으로 돌아감', minus: '골반이 왼쪽으로 돌아감', zero: '골반이 정면을 유지',
    how: '골반 뒤에 붙인 아이폰의 회전 센서로 잰 변화. 시작 자세 기준' }),
  sq_tilt_up: T({ label: '일어날 때 골반 기울기 변화', unit: '°', tier: 'B', group: '스쿼트', mdc0: 4,
    plus: '오른쪽 골반이 더 내려감', minus: '왼쪽 골반이 더 내려감', zero: '기울기 변화 없음', how: '시작 자세와의 차이가 가장 큰 값' }),
  sq_lean_up: T({ label: '일어날 때 몸통 기울기 변화', unit: '°', tier: 'B', group: '스쿼트', mdc0: 4,
    plus: '몸통이 오른쪽으로 더 기울어짐', minus: '몸통이 왼쪽으로 더 기울어짐', zero: '몸통 변화 없음', how: '시작 자세와의 차이가 가장 큰 값' }),
  sq_knee_r: T({ label: '스쿼트 오른무릎 쏠림', unit: '°', tier: 'B', group: '스쿼트', mdc0: 8,
    plus: '오른무릎이 안쪽으로 들어감', minus: '오른무릎이 바깥으로 벌어짐', zero: '변화 없음', how: '시작 자세와 비교한 가장 큰 변화' }),
  sq_knee_l: T({ label: '스쿼트 왼무릎 쏠림', unit: '°', tier: 'B', group: '스쿼트', mdc0: 8,
    plus: '왼무릎이 안쪽으로 들어감', minus: '왼무릎이 바깥으로 벌어짐', zero: '변화 없음', how: '시작 자세와 비교한 가장 큰 변화' }),

  // --- seated turning -----------------------------------------------------------------------------------------------
  neck_yaw_r: T({ label: '목 오른쪽 돌리기', unit: '°', digits: 0, signed: false, better: 'higher', tier: 'A', group: '돌리기', mdc0: 8,
    how: '앉아서 오른쪽을 볼 때 머리가 돌아간 각도. 반복 중 안정된 최댓값', caution: '45°를 넘으면 얼굴 추적이 약해져 참고값으로 표시해요.' }),
  neck_yaw_l: T({ label: '목 왼쪽 돌리기', unit: '°', digits: 0, signed: false, better: 'higher', tier: 'A', group: '돌리기', mdc0: 8,
    how: '앉아서 왼쪽을 볼 때 머리가 돌아간 각도. 반복 중 안정된 최댓값', caution: '45°를 넘으면 얼굴 추적이 약해져 참고값으로 표시해요.' }),
  neck_yaw_diff: T({ label: '목 돌리기 좌우 차이', unit: '°', digits: 0, tier: 'A', group: '돌리기', mdc0: 8,
    plus: '오른쪽으로 더 돌아감', minus: '왼쪽으로 더 돌아감', zero: '양쪽이 같음', how: '오른쪽 각도에서 왼쪽 각도를 뺀 값' }),
  turn_shift_r: T({ label: '오른쪽 볼 때 몸 쏠림', unit: 'cm', tier: 'A', group: '돌리기', mdc0: 2.5,
    plus: '몸이 오른쪽으로 쏠림', minus: '몸이 왼쪽으로 쏠림', zero: '몸이 가운데 유지', how: '오른쪽을 보는 동안 어깨 가운데가 시작 위치에서 움직인 좌우 거리' }),
  turn_shift_l: T({ label: '왼쪽 볼 때 몸 쏠림', unit: 'cm', tier: 'A', group: '돌리기', mdc0: 2.5,
    plus: '몸이 오른쪽으로 쏠림', minus: '몸이 왼쪽으로 쏠림', zero: '몸이 가운데 유지', how: '왼쪽을 보는 동안 어깨 가운데가 시작 위치에서 움직인 좌우 거리' }),
  trunk_yaw_r: T({ label: '몸통 오른쪽 돌리기(카메라)', unit: '°', digits: 0, signed: false, better: 'higher', tier: 'C', group: '돌리기', mdc0: 12,
    how: '모델이 추정한 깊이로 계산한 어깨 회전', caution: '방향만 참고해요. 폰을 가슴에 댄 측정이 더 정확해요.' }),
  trunk_yaw_l: T({ label: '몸통 왼쪽 돌리기(카메라)', unit: '°', digits: 0, signed: false, better: 'higher', tier: 'C', group: '돌리기', mdc0: 12,
    how: '모델이 추정한 깊이로 계산한 어깨 회전', caution: '방향만 참고해요. 폰을 가슴에 댄 측정이 더 정확해요.' }),
  trunk_yaw_r_imu: T({ label: '몸통 오른쪽 돌리기(폰)', unit: '°', digits: 0, signed: false, better: 'higher', tier: 'A', group: '돌리기', mdc0: 10,
    how: '가슴에 댄 아이폰의 회전 센서로 잰 각도' }),
  trunk_yaw_l_imu: T({ label: '몸통 왼쪽 돌리기(폰)', unit: '°', digits: 0, signed: false, better: 'higher', tier: 'A', group: '돌리기', mdc0: 10,
    how: '가슴에 댄 아이폰의 회전 센서로 잰 각도' }),

  // --- single-leg stance --------------------------------------------------------------------------------------------
  sl_r_time: T({ label: '오른발로 선 시간', unit: '초', signed: false, better: 'higher', tier: 'B', group: '한발 서기', mdc0: 5, how: '들어 올린 발이 내려올 때까지의 시간. 정한 시간에서 멈춤' }),
  sl_l_time: T({ label: '왼발로 선 시간', unit: '초', signed: false, better: 'higher', tier: 'B', group: '한발 서기', mdc0: 5, how: '들어 올린 발이 내려올 때까지의 시간. 정한 시간에서 멈춤' }),
  sl_r_sway: T({ label: '오른발 서기 흔들림', unit: 'cm/초', signed: false, better: 'lower', tier: 'B', group: '한발 서기', mdc0: 1, how: '골반 가운데가 움직인 평균 속도' }),
  sl_l_sway: T({ label: '왼발 서기 흔들림', unit: 'cm/초', signed: false, better: 'lower', tier: 'B', group: '한발 서기', mdc0: 1, how: '골반 가운데가 움직인 평균 속도' }),
  sl_r_drop: T({ label: '오른발 서기 골반 처짐', unit: '°', tier: 'B', group: '한발 서기', mdc0: 4,
    plus: '들어 올린 왼쪽 골반이 처짐', minus: '들어 올린 왼쪽 골반이 올라감', zero: '골반 높이 유지', how: '두 발로 섰을 때와의 차이. 다리를 들면 모델이 그쪽 골반을 높게 읽어서 2.5°를 더해요' }),
  sl_l_drop: T({ label: '왼발 서기 골반 처짐', unit: '°', tier: 'B', group: '한발 서기', mdc0: 4,
    plus: '들어 올린 오른쪽 골반이 처짐', minus: '들어 올린 오른쪽 골반이 올라감', zero: '골반 높이 유지', how: '두 발로 섰을 때와의 차이. 다리를 들면 모델이 그쪽 골반을 높게 읽어서 2.5°를 더해요' }),
  sl_r_lean: T({ label: '오른발 서기 몸통 기울기', unit: '°', tier: 'B', group: '한발 서기', mdc0: 4,
    plus: '몸통이 디딘 오른쪽으로 기울어짐', minus: '몸통이 왼쪽으로 기울어짐', zero: '몸통 유지', how: '두 발로 섰을 때와의 차이. 디딘 쪽이 +' }),
  sl_l_lean: T({ label: '왼발 서기 몸통 기울기', unit: '°', tier: 'B', group: '한발 서기', mdc0: 4,
    plus: '몸통이 디딘 왼쪽으로 기울어짐', minus: '몸통이 오른쪽으로 기울어짐', zero: '몸통 유지', how: '두 발로 섰을 때와의 차이. 디딘 쪽이 +' }),

  // --- heel raises on one leg ---------------------------------------------------------------------------------------
  hr_r_reps: T({ label: '오른발 뒤꿈치 들기', unit: '회', digits: 0, signed: false, better: 'higher', tier: 'B', group: '뒤꿈치 들기', mdc0: 7, how: '오른발로만 서서 뒤꿈치를 끝까지 올렸다 내린 횟수. 25회에서 멈춤',
    caution: '종아리 한 곳의 힘과 버티는 힘이에요. 처음 한두 번은 요령이 늘어 횟수가 늘 수 있어요.' }),
  hr_l_reps: T({ label: '왼발 뒤꿈치 들기', unit: '회', digits: 0, signed: false, better: 'higher', tier: 'B', group: '뒤꿈치 들기', mdc0: 7, how: '왼발로만 서서 뒤꿈치를 끝까지 올렸다 내린 횟수. 25회에서 멈춤',
    caution: '종아리 한 곳의 힘과 버티는 힘이에요. 처음 한두 번은 요령이 늘어 횟수가 늘 수 있어요.' }),
  hr_diff: T({ label: '뒤꿈치 들기 좌우 차이', unit: '회', digits: 0, tier: 'B', group: '뒤꿈치 들기', mdc0: 9,
    plus: '오른발이 더 많음', minus: '왼발이 더 많음', zero: '두 발이 비슷함', how: '오른발 횟수에서 왼발 횟수를 뺀 값',
    caution: '두 발은 시간을 두고 따로 재요. 하루의 차이가 6회보다 작으면 힘이 같은 다리에서도 흔히 나와요.' }),
  hr_r_height: T({ label: '오른발 뒤꿈치 높이', unit: 'cm', signed: false, better: 'higher', tier: 'B', group: '뒤꿈치 들기', mdc0: 2.5, how: '한 번에 골반과 발목이 함께 올라간 높이의 평균. 약 cm' }),
  hr_l_height: T({ label: '왼발 뒤꿈치 높이', unit: 'cm', signed: false, better: 'higher', tier: 'B', group: '뒤꿈치 들기', mdc0: 2.5, how: '한 번에 골반과 발목이 함께 올라간 높이의 평균. 약 cm' }),

  // --- forward bend -------------------------------------------------------------------------------------------------
  bend_angle: T({ label: '앞으로 숙인 각도', unit: '°', digits: 0, signed: false, tier: 'B', group: '숙이기', mdc0: 10, how: '옆에서 본 몸통 선이 수직선에서 앞으로 간 최대 각도' }),
  atr_upper: T({ label: '숙일 때 등 위쪽 기울기', unit: '°', tier: 'A', group: '숙이기', mdc0: 5,
    plus: '오른쪽 등이 높음', minus: '왼쪽 등이 높음', zero: '양쪽 높이가 같음', how: '날개뼈 높이에 가로로 붙인 아이폰의 기울기. 선 자세의 부착 오차를 뺌',
    caution: '병원에서 재는 값과 달라요. 붙이는 위치가 바뀌면 값도 바뀌어요.' }),
  atr_low: T({ label: '숙일 때 허리 기울기', unit: '°', tier: 'A', group: '숙이기', mdc0: 5,
    plus: '오른쪽 허리가 높음', minus: '왼쪽 허리가 높음', zero: '양쪽 높이가 같음', how: '허리 높이에 가로로 붙인 아이폰의 기울기. 선 자세의 부착 오차를 뺌',
    caution: '병원에서 재는 값과 달라요. 붙이는 위치가 바뀌면 값도 바뀌어요.' }),

  // --- breathing ----------------------------------------------------------------------------------------------------
  br_rate: T({ label: '호흡 수', unit: '회/분', signed: false, tier: 'A', group: '호흡', mdc0: 4, how: '가슴과 어깨 움직임의 주기' }),
  br_shoulder: T({ label: '숨 쉴 때 어깨 들림', unit: 'cm', digits: 2, signed: false, better: 'lower', tier: 'B', group: '호흡', mdc0: 0.4, how: '들숨마다 어깨 가운데가 올라간 높이의 가운데값' }),
  br_chest: T({ label: '숨 쉴 때 가슴 움직임', unit: 'cm', digits: 2, signed: false, tier: 'B', group: '호흡', mdc0: 0.4, how: '들숨마다 가슴 앞면이 화면에서 위로 움직인 높이의 가운데값. 숨의 양이 아니에요' }),
  br_lr: T({ label: '가슴 움직임 좌우 차이', unit: '%', digits: 0, tier: 'B', group: '호흡', mdc0: 20,
    plus: '오른쪽 가슴이 더 움직임', minus: '왼쪽 가슴이 더 움직임', zero: '양쪽이 같음', how: '오른쪽과 왼쪽 가슴이 위아래로 움직인 크기의 차이를 두 쪽 평균으로 나눈 값',
    caution: '이 값으로 척추가 휜 방향을 알 수 없어요.' }),
  bd_chest: T({ label: '깊은 숨 가슴 움직임', unit: 'cm', digits: 1, signed: false, tier: 'B', group: '호흡', mdc0: 0.8, how: '끝까지 들이쉴 때 가슴 앞면이 화면에서 위로 움직인 높이. 세 번의 가운데값',
    caution: '숨의 양이 아니에요. 가슴이 앞이나 옆으로 벌어지는 것은 이 값에 안 들어가요.' }),
  bd_shoulder: T({ label: '깊은 숨 어깨 들림', unit: 'cm', digits: 1, signed: false, tier: 'B', group: '호흡', mdc0: 0.8, how: '끝까지 들이쉴 때 어깨 가운데가 올라간 높이. 세 번의 가운데값',
    caution: '끝까지 들이쉴 때는 누구나 어깨가 조금 올라가요.' }),
  bd_lr: T({ label: '깊은 숨 좌우 차이', unit: '%', digits: 0, tier: 'B', group: '호흡', mdc0: 20,
    plus: '오른쪽 가슴이 더 움직임', minus: '왼쪽 가슴이 더 움직임', zero: '양쪽이 같음', how: '끝까지 들이쉴 때 오른쪽과 왼쪽 가슴이 올라간 높이의 차이를 두 쪽 평균으로 나눈 값',
    caution: '이 값으로 척추가 휜 방향을 알 수 없어요.' }),

  // --- face and jaw -------------------------------------------------------------------------------------------------
  jaw_dev: T({ label: '턱 끝 치우침', unit: 'mm', tier: 'B', group: '턱', mdc0: 2,
    plus: '턱 끝이 오른쪽', minus: '턱 끝이 왼쪽', zero: '턱 끝이 가운데', how: '눈, 눈썹, 콧방울로 만든 얼굴 중심면에서 턱 끝까지의 거리. 고개가 돌아간 만큼은 뺌. 홍채 지름 11.7mm로 환산한 어림값',
    caution: '얼굴 모델이 좌우를 비슷하게 맞추려 해서 실제의 절반보다도 작게 나올 수 있어요. 어른 102명의 사진에서는 95%가 2.8mm 안이었어요. 크기는 얼굴 사진으로 재세요.' }),
  jaw_angle: T({ label: '턱 중심선 각도', unit: '°', tier: 'B', group: '턱', mdc0: 2,
    plus: '턱이 오른쪽으로 꺾임', minus: '턱이 왼쪽으로 꺾임', zero: '턱이 가운데', how: '얼굴 중심선과 코뿌리-턱 끝 선의 각도. 고개가 돌아간 만큼은 뺌' }),
  mouth_tilt: T({ label: '입꼬리 기울기', unit: '°', tier: 'B', group: '턱', mdc0: 2,
    plus: '오른쪽 입꼬리가 낮음', minus: '왼쪽 입꼬리가 낮음', zero: '입꼬리가 수평', how: '눈 선과 비교한 입꼬리 선의 기울기' }),
  jaw_open: T({ label: '입 벌린 크기', unit: 'mm', digits: 0, signed: false, tier: 'B', group: '턱', mdc0: 5, how: '위아래 입술 안쪽 점 사이의 최대 거리. 홍채로 환산' }),
  jaw_open_dev: T({ label: '입 벌릴 때 턱 이동', unit: 'mm', tier: 'B', group: '턱', mdc0: 2.5,
    plus: '벌릴 때 턱이 오른쪽으로 감', minus: '벌릴 때 턱이 왼쪽으로 감', zero: '턱이 곧게 내려감', how: '가장 크게 벌렸을 때 턱 끝이 다문 자세보다 좌우로 간 거리' }),
  jaw_open_path: T({ label: '입 벌리는 길의 최대 치우침', unit: 'mm', tier: 'B', group: '턱', mdc0: 2.5,
    plus: '도중에 오른쪽으로 가장 멀리 감', minus: '도중에 왼쪽으로 가장 멀리 감', zero: '치우침 없음', how: '벌리고 닫는 동안 턱 끝이 가장 멀리 벗어난 거리' }),

  // --- back photo with hand-placed points -----------------------------------------------------------------------------
  bp_shoulder: T({ label: '등 사진 어깨 높이', unit: '°', tier: 'A', group: '등 사진', mdc0: 2.5,
    plus: '오른쪽 어깨가 낮음', minus: '왼쪽 어깨가 낮음', zero: '어깨가 수평', how: '직접 찍은 양쪽 어깨 끝점을 잇는 선' }),
  bp_axilla: T({ label: '등 사진 겨드랑이 높이', unit: '°', tier: 'A', group: '등 사진', mdc0: 2.5,
    plus: '오른쪽 겨드랑이가 낮음', minus: '왼쪽 겨드랑이가 낮음', zero: '겨드랑이가 수평', how: '직접 찍은 양쪽 겨드랑이 주름 윗점을 잇는 선' }),
  bp_waist: T({ label: '등 사진 허리 높이', unit: '°', tier: 'A', group: '등 사진', mdc0: 2.5,
    plus: '오른쪽 허리가 낮음', minus: '왼쪽 허리가 낮음', zero: '허리가 수평', how: '직접 찍은 양쪽 허리 가장 들어간 점을 잇는 선' }),
  bp_waist_angle: T({ label: '등 사진 허리선 각도 차이', unit: '°', tier: 'A', group: '등 사진', mdc0: 3.6,
    plus: '오른쪽 허리가 더 깊이 들어감', minus: '왼쪽 허리가 더 깊이 들어감', zero: '양쪽 허리선이 같음', how: '겨드랑이-허리-골반 바깥점이 만드는 꺾임을 오른쪽에서 왼쪽을 뺀 값' }),
  bp_c7_shift: T({ label: '골반에서 본 목 위치', unit: 'cm', tier: 'A', group: '등 사진', mdc0: 1.5,
    plus: '목 아래 뼈가 엉덩이 가운데보다 오른쪽', minus: '목 아래 뼈가 엉덩이 가운데보다 왼쪽', zero: '수직으로 맞음', how: '목 아래 튀어나온 뼈에서 엉덩이 골 시작점까지의 좌우 거리. 약 cm' }),
  bp_potsi: T({ label: '등 좌우 차이 점수', unit: '점', digits: 0, signed: false, tier: 'B', group: '등 사진', mdc0: 10, how: '목, 겨드랑이, 허리의 좌우 차이 여섯 개를 더한 값이에요(POTSI). 0이면 양쪽이 같아요' }),

  // --- face photo with a hand-placed chin ------------------------------------------------------------------------------
  fp_jaw: T({ label: '얼굴 사진 턱 끝 치우침', unit: 'mm', tier: 'A', group: '얼굴 사진', mdc0: 2,
    plus: '턱 끝이 오른쪽', minus: '턱 끝이 왼쪽', zero: '턱 끝이 가운데', how: '두 눈동자를 잇는 선의 가운데에서 곧게 내린 선과 직접 맞춘 턱 끝의 거리. 고개가 돌아간 만큼은 뺌. 홍채로 환산한 약 mm',
    caution: '어른 102명의 사진에서는 95%가 4mm 안이었어요. 겉모습을 잰 값이고 턱관절을 본 것이 아니에요.' }),
  fp_mouth: T({ label: '얼굴 사진 입꼬리 기울기', unit: '°', tier: 'A', group: '얼굴 사진', mdc0: 2.5,
    plus: '오른쪽 입꼬리가 낮음', minus: '왼쪽 입꼬리가 낮음', zero: '입꼬리가 수평', how: '두 눈동자를 잇는 선과 직접 맞춘 두 입꼬리를 잇는 선의 각도' }),

  // --- written down by hand, all optional ---------------------------------------------------------------------------
  weight: T({ label: '체중', unit: 'kg', signed: false, tier: 'B', group: '직접 적은 값', mdc0: 2, how: '체중계에서 읽은 값',
    caution: '물과 식사로도 하루 사이에 달라져요. 아침처럼 늘 같은 때에 재세요.' }),
  load_diff: T({ label: '두 발에 실린 무게 차이', unit: '%', digits: 0, tier: 'B', group: '직접 적은 값', mdc0: 9,
    plus: '오른발에 더 실림', minus: '왼발에 더 실림', zero: '두 발에 같게 실림', how: '같은 체중계 두 개에 한 발씩 올라서서, 오른쪽에서 왼쪽을 뺀 무게를 둘의 합으로 나눈 값' }),
  chest_expand: T({ label: '숨 쉴 때 가슴둘레 변화', unit: 'cm', signed: false, tier: 'B', group: '직접 적은 값', mdc0: 1.7,
    how: '줄자로 잰 들숨 끝 가슴둘레에서 날숨 끝 가슴둘레를 뺀 값', caution: '폐활량이 아니에요. 줄자를 늘 같은 높이에 두르세요.' }),
  sleep_h: T({ label: '지난밤 잔 시간', unit: '시간', signed: false, tier: 'B', group: '직접 적은 값', mdc0: 1, how: '적은 값' }),
  steps_prev: T({ label: '어제 걸음 수', unit: '걸음', digits: 0, signed: false, tier: 'B', group: '직접 적은 값', mdc0: 2000, how: '휴대폰 건강 앱에서 읽은 값' }),
  gait_asym: T({ label: '걸을 때 좌우 비대칭', unit: '%', signed: false, tier: 'B', group: '직접 적은 값', mdc0: 5, how: '아이폰 건강 앱의 보행 비대칭에서 읽은 값',
    caution: '애플이 계산한 값이에요. 어느 쪽이 느린지는 나오지 않고, 얼마나 흔들리는 값인지 확인한 연구를 찾지 못했어요.' }),
});

/** Optional numbers the person types in before a session. */
export const BY_HAND = Object.freeze([
  { id: 'weight', label: '체중', unit: 'kg', min: 30, max: 250, step: 0.1, daily: true },
  { id: 'sleep', label: '지난밤 잔 시간', unit: '시간', min: 0, max: 24, step: 0.5, daily: true },
  { id: 'loadL', label: '왼발 체중계', unit: 'kg', min: 5, max: 200, step: 0.1, hint: '체중계 두 개에 한 발씩 올라섰을 때' },
  { id: 'loadR', label: '오른발 체중계', unit: 'kg', min: 5, max: 200, step: 0.1 },
  { id: 'chestIn', label: '가슴둘레, 숨을 다 들이쉬고', unit: 'cm', min: 50, max: 200, step: 0.1, hint: '줄자를 명치 높이에 두르고' },
  { id: 'chestOut', label: '가슴둘레, 숨을 다 내쉬고', unit: 'cm', min: 50, max: 200, step: 0.1 },
  { id: 'steps', label: '어제 걸음 수', unit: '걸음', min: 0, max: 100000, step: 1 },
  { id: 'gait', label: '걸을 때 좌우 비대칭', unit: '%', min: 0, max: 100, step: 0.1, hint: '아이폰 건강 앱의 보행 비대칭' },
]);

/** Metrics that come from typed numbers. A record with nothing else was never measured. */
export const HAND_KEYS = Object.freeze(Object.keys(METRICS).filter((k) => METRICS[k].group === '직접 적은 값'));

/** Subjective scores, 0-10. */
export const SCORES = Object.freeze({
  pain: { label: '통증', low: '없음', high: '가장 심함', better: 'lower' },
  neck: { label: '목·어깨 뭉침', low: '없음', high: '가장 심함', better: 'lower' },
  stiff: { label: '뻣뻣함·답답함', low: '없음', high: '가장 심함', better: 'lower' },
  breath: { label: '깊은 숨 쉬기 힘듦', low: '편함', high: '아주 힘듦', better: 'lower' },
  energy: { label: '몸 상태', low: '바닥', high: '아주 좋음', better: 'higher' },
});
/** Asked before, right after and the next day, so the three can be put side by side. */
export const REACTION_KEYS = Object.freeze(['pain', 'neck', 'stiff', 'breath']);

export const PLACES = Object.freeze({
  right_neck: '오른쪽 목', left_neck: '왼쪽 목', right_trap: '오른쪽 어깨 위', left_trap: '왼쪽 어깨 위', upper_back: '등 위쪽', low_back: '허리',
  right_pelvis: '오른쪽 골반', left_pelvis: '왼쪽 골반', right_leg: '오른다리', left_leg: '왼다리', jaw: '턱', chest: '가슴',
});

export function metricLabel(key) { return METRICS[key]?.label ?? key; }

export function formatNumber(key, v) {
  const d = METRICS[key];
  if (v == null || Number.isNaN(v)) return '–';
  const digits = d?.digits ?? 1;
  const r = Number(v).toFixed(digits);
  return Number(r) === 0 ? (0).toFixed(digits) : r;
}

/** What a value may be used for, in the words the screens use. */
export const TIER_TEXT = Object.freeze({ A: '변화를 판단하는 값', B: '참고하는 값', C: '방향만 보는 값' });

