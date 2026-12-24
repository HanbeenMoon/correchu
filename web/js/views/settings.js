// Settings: one group at a time, a name and its control on each row. Every change is saved at once.
import { BRAND } from '../../../shared/brand.mjs';
import { GEAR } from '../../../shared/exercises.mjs';
import { GOAL, cleanGoals } from '../../../shared/goals.mjs';
import { t } from '../../../shared/i18n.mjs';
import { PLACE_LETTERS, addPlace, dropPlace, readPlaces, renamePlace } from '../../../shared/places.mjs';
import { DEFAULT_GEAR, DEFAULT_LENGTH, LENGTHS } from '../../../shared/plan.mjs';
import { listCameras } from '../camera.js';
import { ask } from '../dialog.js';
import { icon } from '../icons.js';
import { el, feet, josa } from '../lib.js';
import { modelWizard } from '../modelwizard.js';
import { dial } from '../parts.js';

const GROUPS = { me: '나', device: '기기', models: '모델', privacy: '개인정보', about: '앱 정보' };
const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : n >= 1e6 ? `${Math.round(n / 1e6)}MB` : `${Math.ceil(n / 1e3)}KB`);

export function mount(root, ctx) {
  const { api, config, audio } = ctx, name = GROUPS[ctx.route.params[0]] ? ctx.route.params[0] : 'me';
  let alive = true, off = null, newVersion = null;
  const shell = window.shell;
  const nav = el('nav.set-nav'), pane = el('div.set-pane');
  root.replaceChildren(el('section.set', {}, nav, pane));
  const paintNav = () => nav.replaceChildren(el('h1', { text: t`설정` }), ...Object.entries(GROUPS).map(([k, v]) => el('a', { href: `#/settings/${k}`, 'aria-current': k === name && 'page', text: t(v) })),
    ...(newVersion ? [el('p.set-new', {}, el('span', { text: t`새 버전이 있어요: ${newVersion}` }), button(t`받으러 가기`, () => attempt(() => api.openLink(BRAND.releases))))] : []));
  /** The top bar hears of it as well. */
  function learn(version) {
    newVersion = version;
    window.dispatchEvent(new CustomEvent('correchu:update', { detail: { version } }));
    if (alive) paintNav();
  }
  const save = (patch) => ctx.setConfig(patch);

  const row = (label, control, hint) => el('div.set-row', {}, el('div.set-name', {}, el('span', { text: label }), hint ? el('small', { text: hint }) : null), el('div.set-control', {}, control));
  /** One of a few. items: [value, word] */
  function choose(label, items, value, pick) {
    const group = el('div.chips', { role: 'group', 'aria-label': label }, items.map(([v, word]) => el('button.chip', {
      type: 'button', 'aria-pressed': String(v === value), text: word,
      onclick: (e) => { for (const c of group.children) c.setAttribute('aria-pressed', String(c === e.currentTarget)); void pick(v); },
    })));
    return group;
  }
  /** Any of several. */
  function several(label, items, chosen, pick) {
    const on = new Set(chosen);
    return el('div.chips.set-several', { role: 'group', 'aria-label': label }, items.map(([v, word]) => el('button.chip', {
      type: 'button', 'aria-pressed': String(on.has(v)), text: word,
      onclick: (e) => { if (!on.delete(v)) on.add(v); e.currentTarget.setAttribute('aria-pressed', String(on.has(v))); void pick(items.map(([x]) => x).filter((x) => on.has(x))); },
    })));
  }
  function toggle(label, on, pick, { before } = {}) {
    const b = el('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': label, onclick: async () => {
      const next = b.getAttribute('aria-checked') !== 'true';
      if (before && !(await before(next))) return;
      b.setAttribute('aria-checked', String(next)); void pick(next);
    } }, el('i'));
    return b;
  }
  const button = (text, onclick, spec = 'button.btn') => el(spec, { type: 'button', onclick, text });
  const link = (text, href, extra = {}) => el('a.btn', { href, text, ...extra });
  const attempt = async (work) => { try { await work(); return true; } catch (e) { ctx.toast(e.message, 'warn'); return false; } };

  function height() {
    const unit = el('span.set-unit'), say = () => { unit.textContent = ['cm', feet(config.heightCm)].filter(Boolean).join(', '); }; say();
    const input = el('input.field.set-number', { type: 'number', min: 120, max: 230, inputmode: 'numeric', 'aria-label': t`키`, value: config.heightCm ?? '', onchange: () => {
      const v = Number(input.value);
      if (input.value !== '' && !(v >= 120 && v <= 230)) { ctx.toast(t`120에서 230 사이로 적어 주세요.`, 'warn'); input.value = config.heightCm ?? ''; return; }
      void save({ heightCm: input.value === '' ? null : v }); say();
    } });
    return [input, unit];
  }

  /** Short fields that appear one by one: a new empty one as soon as the last is filled. */
  function goals() {
    const list = el('div.set-goals');
    const field = (value) => {
      const input = el('input.field', { type: 'text', maxlength: GOAL.letters, value, 'aria-label': t`되찾고 싶은 동작`, placeholder: list.children.length ? '' : t`예: 바닥에서 일어나기`, onchange: () => {
        if (!input.value.trim() && input !== list.lastChild) input.remove();
        void save({ goals: cleanGoals([...list.children].map((x) => x.value)) });
        grow();
      } });
      return input;
    };
    const grow = () => { if (list.children.length < GOAL.max && (!list.lastChild || list.lastChild.value.trim())) list.append(field('')); };
    for (const g of cleanGoals(config.goals)) list.append(field(g));
    grow();
    return list;
  }

  /** What Today and the phone greet with. */
  function nick() {
    const input = el('input.field.set-nick', { type: 'text', maxlength: 20, autocomplete: 'off', 'aria-label': t`별명`, value: config.nick ?? '', onchange: () => { input.value = input.value.trim(); void save({ nick: input.value }); } });
    return input;
  }

  /** What the camera can measure before and after. Standing is always looked at; strength has a button of its own. */
  const MEASURED = [['squat', t`앉았다 일어서기`, ['squat']], ['single', t`한 발 서기`, ['single_r', 'single_l']], ['bend', t`앞으로 숙이기`, ['bend_side', 'bend_phone', 'bend_phone_low']], ['neck', t`고개 돌리기`, ['neck_turn']], ['trunk', t`몸통 돌리기`, ['trunk_turn']], ['breath', t`숨`, ['breath', 'breath_deep']], ['jaw', t`턱`, ['jaw_closed', 'jaw_open']]];
  function measured() {
    const off = new Set(config.stepsOff ?? []), on = MEASURED.filter(([, , ids]) => !ids.every((id) => off.has(id))).map(([k]) => k);
    let before = new Set(on);
    return several(t`재는 것`, MEASURED, on, (now) => {
      // Only what was tapped changes: a part that was half off elsewhere stays as it is.
      const steps = new Set(config.stepsOff ?? []), after = new Set(now);
      for (const [k, , ids] of MEASURED) if (before.has(k) !== after.has(k)) for (const id of ids) if (after.has(k)) steps.delete(id); else steps.add(id);
      before = after; return save({ stepsOff: [...steps] });
    });
  }

  /** One line for each place: its name, whether the person is there now, and away with it. The last line adds one. */
  function places() {
    const { list, place } = readPlaces(config), box = el('div.set-places');
    const again = async (patch, focus) => { if (!patch) return; await save(patch); if (!alive) return; await render(); pane.querySelector(focus)?.focus(); };
    const here = (id, name) => el('button.chip', { type: 'button', 'data-here': id, 'aria-pressed': String(id === place), 'aria-label': t`지금 ${name}에 있어요`, text: t`여기`, onclick: () => {
      for (const c of box.querySelectorAll('[data-here]')) c.setAttribute('aria-pressed', String(c.dataset.here === id)); void save({ place: id });
    } });
    for (const { id, name } of list) {
      const input = el('input.field', { type: 'text', maxlength: PLACE_LETTERS, value: name, 'aria-label': t`장소 이름`, onchange: () => {
        const patch = renamePlace(config, id, input.value), known = readPlaces(config).list.find((p) => p.id === id)?.name;
        if (!patch) { input.value = known ?? ''; return; }
        void save(patch); const now = input.value.trim(); input.value = now; out.setAttribute('aria-label', t`${now} 지우기`);
      } });
      const out = el('button.icon-btn', { type: 'button', 'aria-label': t`${name} 지우기`, onclick: async () => {
        const now = readPlaces(config).list.find((p) => p.id === id)?.name ?? name;
        if (await ask({ title: t`${now}${josa(now, '을', '를')} 지울까요?`, text: t`이곳의 카메라 자리만 잊어요. 기록은 남아요.`, actions: [{ label: t`그대로 두기`, primary: true, value: false }, { label: t`지우기`, danger: true, value: true }] })) void again(dropPlace(config, id), '.set-add input');
      } }, icon('wrong', 18));
      box.append(el('div.set-place', {}, input, list.length > 1 ? here(id, name) : null, out));
    }
    const fresh = el('input.field', { type: 'text', maxlength: PLACE_LETTERS, placeholder: t`예: 집, 사무실`, 'aria-label': t`새 장소`, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } } });
    const add = () => void again(addPlace(config, fresh.value), '.set-add input');
    box.append(el('div.set-place.set-add', {}, fresh, button(t`더하기`, add)));
    return box;
  }

  function me() {
    return [
      row(t`별명`, nick(), t`안 적어도 돼요. 인사할 때 쓰고, 카드에는 켤 때만 넣어요`),
      row(t`키`, height(), t`화면 속 길이를 cm로 바꿀 때 써요`),
      row(t`하루에 얼마나`, dial({ label: t`하루에 얼마나`, value: Number(config.length ?? DEFAULT_LENGTH), values: Object.keys(LENGTHS).map((m) => [Number(m), t`${m}분`]), onpick: (v) => void save({ length: v }) })),
      row(t`돌볼 곳`, several(t`돌볼 곳`, [['neck', t`목과 어깨`], ['back', t`등과 가슴`], ['core', t`배와 허리`], ['hip', t`엉덩이와 다리`], ['breath', t`숨`]], config.care ?? [], (v) => save({ care: v }))),
      row(t`가진 것`, several(t`가진 것`, Object.entries(GEAR).map(([k, v]) => [k, t(v)]), config.gear ?? DEFAULT_GEAR, (v) => save({ gear: v }))),
      row(t`난이도`, choose(t`난이도`, [[1, t`쉽게`], [2, t`어렵게`]], Math.min(2, config.level ?? 1), (v) => save({ level: v, levelAsked: ctx.today() }))),
      row(t`먼저 할 쪽`, choose(t`먼저 할 쪽`, [['R', t`오른쪽`], ['L', t`왼쪽`]], config.firstSide ?? 'R', (v) => save({ firstSide: v }))),
      row(t`재는 정도`, choose(t`재는 정도`, [['glance', t`4초만`], ['short', t`짧게`], ['daily', t`자세히`]], config.measure ?? 'glance', (v) => save({ measure: v })), t`카메라로 내 몸을 재는 시간`),
      el('details.set-more', {}, el('summary', { text: t`재는 것 고르기` }), el('div.set-row', {}, el('div.set-control', {}, measured()))),
      row(t`되찾고 싶은 동작`, goals(), t`가끔 얼마나 되는지 물어봐요`),
      row(t`건강 질문`, link(t`다시 답하기`, '#/start?page=safety'), !config.safety?.flags?.length ? t`조심할 일이 없다고 했어요` : config.safety.asked === 'same' ? t`오래전부터 그대로라고 했어요` : config.safety.asked ? t`병원에 물어봤다고 했어요` : t`병원에 물어보기 전까지 운동은 쉬어요`),
    ];
  }

  /** Whether the Mac lets the app use the camera, and the one thing to do about it. */
  async function allowed() {
    const status = await shell?.cameraStatus();
    if (!status || status === 'unknown') return null;
    const say = (text) => el('span', { text });
    const control = status === 'granted' ? say(t`쓸 수 있어요`)
      : status === 'not-determined' ? [say(t`아직 묻지 않았어요`), button(t`허용하기`, async () => { if (await attempt(() => shell.askCamera())) void render(); })]
        : [say(t`막혀 있어요`), button(t`맥 설정 열기`, () => attempt(() => shell.openPrivacySettings('camera')))];
    return row(t`카메라 허용`, control);
  }

  async function device() {
    const cams = (await listCameras().catch(() => [])).filter((c) => c.id);
    const select = (label, items, value, pick) => el('select.field', { 'aria-label': label, onchange: (e) => void pick(e.target.value) }, items.map(([v, word]) => el('option', { value: v, text: word, selected: v === value })));
    const camOptions = (none) => [['', none], ...cams.map((c) => [c.id, c.label])];
    const voices = audio.voices();
    const listen = async () => { await audio.unlock(); audio.start(); void audio.say(t`이 목소리로 알려 드릴게요`, { interrupt: true }); };
    return [
      await allowed(),
      cams.length ? row(t`카메라`, select(t`카메라`, camOptions(t`알아서 고르기`), config.cameraId ?? '', (v) => save({ cameraId: v }))) : null,
      cams.length > 1 ? row(t`두 번째 카메라`, select(t`두 번째 카메라`, camOptions(t`쓰지 않기`), config.secondCameraId ?? '', (v) => save({ secondCameraId: v }))) : null,
      cams.length > 1 ? row(t`두 번째 카메라 자리`, choose(t`두 번째 카메라 자리`, [['right', t`오른쪽 옆`], ['left', t`왼쪽 옆`], ['back', t`뒤`]], config.secondView ?? 'right', (v) => save({ secondView: v }))) : null,
      row(t`카메라 자리`, link(t`다시 맞추기`, '#/start?page=camera')),
      row(t`장소`, places(), t`곳마다 카메라 자리를 따로 기억해요`),
      row(t`운동할 때 내 모습`, toggle(t`운동할 때 내 모습`, config.showVideo === true, (v) => save({ showVideo: v })), t`카메라 화면도 함께 보여요`),
      el('details.set-more', {}, el('summary', { text: t`자세한 설정` }),
        row(t`자세 읽기`, choose(t`자세 읽기`, [['full', t`정확하게`], ['lite', t`가볍게`]], config.model ?? 'full', (v) => save({ model: v })), t`화면이 끊기면 가볍게`),
        row(t`두 번 보고 평균`, toggle(t`두 번 보고 평균`, config.average !== false, (v) => save({ average: v })), t`좌우를 뒤집어 한 번 더 봐요`),
        row(t`폰 센서도 쓰기`, toggle(t`폰 센서도 쓰기`, config.usePhoneSensor !== false, (v) => save({ usePhoneSensor: v })), t`폰을 몸에 대고 있을 때`)),
      el('div.set-gap'),
      row(t`소리`, toggle(t`소리`, !config.muted, (v) => save({ muted: !v }))),
      row(t`말로 알려 주기`, toggle(t`말로 알려 주기`, config.speak !== false, (v) => save({ speak: v })), audio.hasVoice ? null : t`쓸 수 있는 목소리가 없어 삐 소리만 나요`),
      audio.hasVoice ? row(t`목소리`, [voices.length ? select(t`목소리`, [['', t`코렉추 목소리`], ...voices.map((v) => [v, v])], audio.voice, async (v) => { await save({ voice: v || null }); void listen(); }) : null, button(t`들어 보기`, listen)]) : null,
      row(t`소리 크기`, choose(t`소리 크기`, [[.25, t`아주 작게`], [.5, t`작게`], [1, t`크게`]], config.volume ?? 1, (v) => save({ volume: v }))),
      audio.hasVoice ? row(t`말하는 횟수`, choose(t`말하는 횟수`, [[1, t`매번`], [.5, t`두 번에 한 번`], [0, t`화면에만`]], config.speakShare ?? 1, (v) => save({ speakShare: v }))) : null,
      row(t`자세가 무너질 때`, choose(t`자세가 무너질 때`, [['repeat', t`거듭되면 멈춤`], ['first', t`바로 멈춤`], ['off', t`알려만 주기`]], config.stopRule ?? 'repeat', (v) => save({ stopRule: v }))),
      el('div.set-gap'),
      row(t`폰`, link(t`연결하기`, '#/phone')),
    ];
  }

  const videoWarning = (next) => (next ? ask({ title: t`영상도 저장할까요?`, text: t`몸이 드러난 영상이 이 컴퓨터에 쌓여요. 컴퓨터를 함께 쓰는 사람이나 백업을 통해 새어 나갈 수 있어요.`, escape: false, actions: [{ label: t`저장하지 않기`, primary: true, value: false }, { label: t`알고 켜기`, danger: true, value: true }] }) : true);

  async function wipeVideo() {
    if (!(await ask({ title: t`저장한 영상을 지울까요?`, text: t`영상만 지우고 기록은 남겨요. 되돌릴 수 없어요.`, escape: false, actions: [{ label: t`그대로 두기`, primary: true, value: false }, { label: t`영상 지우기`, danger: true, value: true }] }))) return;
    if (await attempt(() => api.wipeVideo())) { ctx.toast(t`영상을 지웠어요`); void render(); }
  }
  /** The videos of the person's own movements. The movements stay; the server throws away the files of one that has no file any more. */
  const ownVideos = () => ctx.book.now.moves.filter((m) => m.source?.kind === 'file');
  async function wipeOwn() {
    if (!(await ask({ title: t`내가 넣은 영상을 지울까요?`, text: t`앱에 복사해 둔 영상만 지워요. 운동과 기록, 원래 파일은 남아요. 되돌릴 수 없어요.`, escape: false, actions: [{ label: t`그대로 두기`, primary: true, value: false }, { label: t`영상 지우기`, danger: true, value: true }] }))) return;
    const acts = ownVideos().map((m) => ({ do: 'move', move: { ...m, source: null } }));
    for (let i = 0; i < acts.length; i += 100) if (!(await ctx.book.change(...acts.slice(i, i + 100)))) break;
    if (alive) { if (!ownVideos().length) ctx.toast(t`영상을 지웠어요`); void render(); }
  }
  async function wipe() {
    const phrase = t`모두 삭제`, input = el('input.field', { type: 'text', 'aria-label': t`확인 글자`, autocomplete: 'off', placeholder: phrase });
    const typed = await ask({ title: t`모든 기록을 지울까요?`, text: t`기록과 내 답을 모두 지우고 처음으로 돌아가요. 되돌릴 수 없어요. 지우려면 "${phrase}"라고 적어 주세요.`, body: input, focus: input, escape: null, actions: [{ label: t`그만두기`, primary: true, value: null }, { label: t`지우기`, danger: true, value: () => input.value.trim() }] });
    if (typed === null) return;
    if (typed !== phrase) { ctx.toast(t`글자가 달라서 지우지 않았어요`, 'warn'); return; }
    if (await attempt(() => api.wipe())) { location.hash = '#/start'; location.reload(); }
  }

  async function privacy() {
    const [state] = await Promise.all([api.state(), ctx.book.load()]), own = ownVideos();
    const csv = [['metrics', t`잰 값`], ['scores', t`몸 느낌`], ['exercises', t`운동`], ['reactions', t`다음 날 느낌`]];
    return [
      el('p.set-lead', { text: t`기록은 내 기기 안에만 있어요.` }),
      row(t`영상 저장`, toggle(t`영상 저장`, Boolean(config.saveVideo), async (v) => { await save({ saveVideo: v }); void render(); }, { before: videoWarning })),
      state.videoBytes ? row(t`저장한 영상`, button(t`영상 지우기`, wipeVideo), size(state.videoBytes)) : null,
      own.length ? row(t`내가 넣은 영상`, button(t`영상 지우기`, wipeOwn), t`${own.length}개, ${size(own.reduce((sum, m) => sum + m.source.bytes, 0))}`) : null,
      row(t`유튜브 영상 틀기`, toggle(t`유튜브 영상 틀기`, config.youtube === true, (v) => save({ youtube: v })), t`틀면 유튜브가 인터넷 주소와 본 영상을 알게 돼요`),
      row(t`몸 좌표 저장`, toggle(t`몸 좌표 저장`, config.saveLandmarks !== false, (v) => save({ saveLandmarks: v })), t`영상 없이 관절 위치만 남겨요`),
      row(t`기록`, button(t`폴더 열기`, () => attempt(() => api.openDataDir())), t`기록 ${state.counts.sessions}개, ${size(state.bytes ?? 0)}`),
      row(t`모두 내보내기`, link(t`파일 하나로`, api.exportUrl({ format: 'json' }), { download: true }), t`보관하거나 다른 프로그램에 넣을 때 써요`),
      row(t`표로 내보내기`, el('div.set-tables', {}, csv.map(([table, word]) => link(word, api.exportUrl({ format: 'csv', table }), { download: true }))), t`엑셀이나 넘버스에서 열려요`),
      el('div.set-gap'),
      row(t`모든 기록`, button(t`지우기`, wipe, 'button.btn.danger'), t`기록과 내 답을 모두 지워요. 되돌릴 수 없어요`),
    ];
  }

  function updates() {
    const answer = el('span', { role: 'status' });
    const check = button(t`지금 확인`, async () => {
      check.disabled = true;
      await attempt(async () => {
        const { version, failed } = await shell.checkForUpdate();
        learn(version);
        answer.textContent = version ? '' : failed ? t`지금은 확인할 수 없어요` : t`최신이에요`;
      });
      check.disabled = false;
    });
    return row(t`새 버전 확인`, [answer, check, toggle(t`새 버전 확인`, Boolean(config.checkUpdates), (v) => save({ checkUpdates: v }))], t`켜면 새 버전이 있는지 GitHub에 물어봐요`);
  }

  async function about() {
    const state = await api.state();
    return [
      row(t`버전`, el('span', { text: state.version })),
      row(t`화면`, choose(t`화면`, [['light', t`밝게`], ['dark', t`어둡게`], [null, t`시스템대로`]], config.look ?? null, (v) => save({ look: v }))),
      row(t`언어`, choose(t`언어`, [['ko', '한국어'], ['en', 'English'], [null, t`시스템대로`]], config.lang ?? null, async (v) => { await save({ lang: v }); if (alive) { paintNav(); await render(); pane.querySelector(`[aria-label="${t`언어`}"] [aria-pressed=true]`)?.focus(); } })),
      shell ? updates() : null,
      row(t`라이선스`, [el('span', { text: 'AGPL-3.0-or-later' }),
        // The Mac app carries the texts; a browser reads them in the repository.
        button(t`라이선스 보기`, () => attempt(() => (shell ? shell.openLicences() : api.openLink(`${BRAND.repo}/blob/main/THIRD_PARTY.md`)))),
        button(t`소스 보기`, () => attempt(() => api.openLink(BRAND.repo)))]),
      el('p.set-note', { text: t`의료기기가 아니에요.` }),
    ];
  }

  async function render() {
    if (name === 'models') { off?.(); off = modelWizard(pane, ctx); return; }
    const rows = await { me, device, privacy, about }[name]();
    if (alive) pane.replaceChildren(...rows.filter(Boolean));
  }
  const fail = (e) => { if (alive) pane.replaceChildren(el('p.set-lead', { role: 'alert', text: e.message })); };
  paintNav(); render().catch(fail);
  void shell?.updateState().then((known) => { if (alive && known.version) learn(known.version); });
  // Coming back from System Settings, the camera line must say what holds now.
  const onFocus = () => void render().catch(fail);
  if (name === 'device' && shell) window.addEventListener('focus', onFocus);
  // Chrome reports the voices of the computer a moment after the page opens.
  const onVoices = () => void render().catch(fail);
  if (name === 'device' && !audio.voices().length) window.speechSynthesis?.addEventListener('voiceschanged', onVoices, { once: true });
  return () => { alive = false; off?.(); window.removeEventListener('focus', onFocus); window.speechSynthesis?.removeEventListener('voiceschanged', onVoices); };
}
