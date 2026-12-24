// One visit: where it feels bad today, a look at how you stand, the movements, the same look again, how it feels now.
import { plansOn } from '../../../shared/calendar.mjs';
import { AREAS, EXERCISE } from '../../../shared/exercises.mjs';
import { cleanGoals, goalsDue } from '../../../shared/goals.mjs';
import { t } from '../../../shared/i18n.mjs';
import { framing } from '../../../shared/landmarks.mjs';
import { usualByDay } from '../../../shared/coach-rules.mjs';
import { RED_FLAGS, askFirst, loadToday, mayBeOld, painDecision, recordsFor } from '../../../shared/plan.mjs';
import { STEPS, buildSteps } from '../../../shared/protocols.mjs';
import { siteName } from '../../../shared/source.mjs';
import { routinePlan, todaysPlan } from '../../../shared/today.mjs';
import { syncClock } from '../api.js';
import { bodyPicker } from '../bodypick.js';
import { lightCheck, lightHint } from '../camera.js';
import { measureStep } from '../capture.js';
import { cameraCounts, introduce, nameOf, runExercise } from '../coach.js';
import { createControl } from '../control.js';
import { covered, onCover } from '../cover.js';
import { ask } from '../dialog.js';
import { stepGuide } from '../guide.js';
import { el, round } from '../lib.js';
import { dial } from '../parts.js';
import { openRig } from '../rig.js';
import { flagAdvice, flagList, painDial } from '../scores.js';
import { createSecond } from '../second.js';
import { createSession } from '../session.js';
import { createStage } from '../stage.js';
import { switchPicture } from '../camera.js';

/** What the address may ask for besides the whole visit: '#/run?only=measure&kind=daily', '#/run?only=neck_turn', '#/run?routine=r_…', '#/run?plan=p_…|2026-12-28'. */
const KINDS = ['glance', 'short', 'daily', 'weekly', 'baseline', 'strength'];

/** The routine an address names: { routine, plan } to do it, { plan } for the plan the app makes, { gone } when there is none any more, null when none was named. */
function askedFor(book, { plan: key, routine: id }, date) {
  if (key) { const [of] = key.split('|'), rule = [...book.rules, ...book.once].find((r) => r.id === of); if (!rule) return { gone: true }; id = rule.routine; if (id === 'auto') return { plan: { key, routine: id } }; } else if (!id) return null;
  const routine = book.routines.find((r) => r.id === id); if (!routine?.items.some((x) => EXERCISE[x.id])) return { gone: true };
  key ??= plansOn(book, date).find((p) => p.routine === id && !p.skip && !book.marks[p.key])?.key ?? ''; return { routine, plan: { key, routine: id } }; // started by its name on a day it is planned for: that is this day's
}

export function mount(root, ctx) {
  const { api, audio, phone, config } = ctx, wish = ctx.route.query, only = wish.only ?? null, alone = EXERCISE[only] ?? null, asked = askedFor(ctx.book.now, wish, ctx.today());
  let alive = true, rig = null, opening = null, stage = null, session = null, second = null, clearKeys = () => {}, clearCamera = () => {}, clearCover = () => {}, cancelPage = () => {}, busy = false, resting = false;
  const teach = new Set(); // movements the camera is to be shown again
  const control = createControl(), screen = el('div.run'), now = { part: '', phase: 'pre', pain: null, end: null, why: '', standing: undefined, told: false, advice: null }; root.replaceChildren(screen);

  // ---- pages beside the stage: a large figure, few words, one main button ----
  /** fill(words, done) draws the page and returns a cleanup. Resolves with what `done` was given, or null when the screen is left. */
  const page = (fill) => new Promise((resolve) => {
    const words = el('div.question-words'), body = el('div.question-body'), quit = el('button.icon-btn.question-quit', { type: 'button', onclick: () => ctx.navigate('#/') }, t`나가기`);
    let clean = null;
    const done = (v) => { document.removeEventListener('keydown', onKey); clean?.(); cancelPage = () => {}; resolve(v); };
    const onKey = (e) => { if (e.key !== 'Enter' || e.repeat || e.isComposing || e.target.closest('button,a')) return; e.preventDefault(); words.querySelector('[data-next]')?.click(); };
    document.addEventListener('keydown', onKey); cancelPage = () => done(null);
    screen.replaceChildren(el('section.question', {}, body, words, quit)); clean = fill(words, done, body) ?? null; words.querySelector('h1')?.focus({ preventScroll: true });
  });
  const title = (text) => el('h1', { text, tabindex: '-1' });
  const go = (text, act, kind = '.main') => el(`button.btn.big${kind}`, { type: 'button', 'data-next': kind === '.main' ? true : null, onclick: act }, text);

  /** Where and how much. picked: areas; pain: 0-10. The body is the question; the words only appear once something is chosen. */
  function feelingPage({ head, none, next, picked = [], before = null }) {
    return page((words, done, body) => {
      const on = new Set(picked); let pain = before;
      const list = el('p.question-list', { 'aria-live': 'polite' }), scale = el('div.question-scale'), button = go('', () => done({ places: [...on], pain: on.size || before ? pain ?? 0 : 0 }));
      const odd = el('button.btn.question-odd', { type: 'button', onclick: async () => { const f = await flagsAsked(); if (f.length) done({ places: [...on], pain, flags: f }); } }, t`저리거나 어지럽거나 숨이 차요`);
      const paint = () => {
        list.textContent = [...on].map((a) => t(AREAS[a])).join(', ') || t`있으면 몸에서 눌러 주세요`; button.textContent = on.size || before ? next : none;
        if ((on.size || before) && !scale.firstChild) { pain ??= 3; scale.append(painDial({ value: pain, before, onpick: (v) => { pain = v; } })); }
        if (!on.size && !before) { scale.replaceChildren(); pain = null; }
      };
      const picker = bodyPicker(body, { picked: [...on], pad: [.4, .1, .06, .1], invite: true, tap: (a) => { if (!on.delete(a)) on.add(a); picker.set({ picked: [...on] }); paint(); } });
      words.append(title(head), list, scale, button, odd); paint();
      return () => picker.free();
    });
  }
  /** Movements the person wants back, once a week, each on its own line. */
  const goalsPage = (goals) => page((words, done) => {
    const said = new Map(goals.map((g) => [g, 5])); // what the dial shows counts, touched or not
    words.classList.add('wide'); words.append(title(t`이번 주에는 얼마나 돼요?`), el('div.question-goals', {}, goals.map((g) => el('div', {}, el('strong', { text: g }), dial({ label: g, value: 5, values: Array.from({ length: 11 }, (_, i) => [i, i === 0 ? t`안 돼요` : i === 10 ? t`예전처럼` : '']), oninput: (v) => said.set(g, v), onpick: (v) => said.set(g, v) })))), go(t`다음`, () => done([...said].map(([text, v]) => ({ text, v })))));
  });
  const flagsAsked = async () => { const list = flagList(RED_FLAGS), value = () => list.value; return (await ask({ title: t`어떤 느낌이에요?`, far: true, body: list.node, actions: [{ label: t`확인`, primary: true, value }], escape: value })) ?? []; };

  const fail = (e) => {
    if (!alive) return;
    const help = e?.help ?? { title: t`문제가 생겼어요`, steps: [e?.message ?? String(e)] }, open = help.settings && window.shell && (() => void window.shell.openPrivacySettings('camera')); // the list itself is one press away
    screen.replaceChildren(el('section.trouble', { role: 'alert' }, el('h1', { text: help.title }), el('ul', {}, help.steps.filter(Boolean).map((s) => el('li', { text: s }))), el('div.row', {}, open && go(t`설정 열기`, open), help.over ? null : go(t`다시 해 보기`, () => ctx.navigate(ctx.route.hash, true), open ? '' : '.main'), go(t`나가기`, () => ctx.navigate('#/'), help.over ? '.main' : '.bare')), help.settings && switchPicture()));
  };

  // ---- keys, phone, camera while the stage is open ----
  let covering = false, startOver = false; // held because nobody can see the window; the movement has to begin again when the run goes on
  function bindKeys() {
    let tapped = -Infinity, begun = -Infinity;
    const onKey = (e) => {
      if (document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const waiting = !stage?.node.querySelector('.btn.main')?.hidden;
      const type = { ' ': waiting ? 'next' : 'pause', Enter: waiting ? 'next' : null, Escape: 'stopask', ArrowRight: 'skip', '+': 'more', '=': 'more', '-': 'less', r: 'redo', R: 'redo', 'ㄱ': 'redo', p: 'pain', P: 'pain', 'ㅔ': 'pain', m: 'mute', M: 'mute', 'ㅡ': 'mute', v: 'video', V: 'video', 'ㅍ': 'video' }[e.key];
      if (!type || (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter'))) return;
      e.preventDefault(); const at = performance.now();
      if (type === 'next') { begun = at; if (now.exercise?.does === 'count') tapped = at; }
      // One press too many after counting by hand, or one for a start that came by itself a moment before, does not hold what comes next.
      else if (e.key === ' ' && type === 'pause' && (at - tapped < 1500 || (at - stage.wentAt < 600 && stage.wentAt - begun > 200))) return;
      handle(type);
    };
    document.addEventListener('keydown', onKey);
    const offPhone = phone.onAction((a, value) => handle(a === 'stop' ? 'stopask' : a, value));
    const offControl = control.on((type, value) => {
      if (type === 'stopask' || type === 'pain') handle(type, value);
      if (type === 'paused') { stage?.paused(true); audio.hush(); }
      if (type === 'teach' && control.paused && now.exercise) { teach.add(now.exercise.id); control.press('redo', { reason: 'teach' }); return; } // while it is held; before the start the page of the movement takes it
      if (['skip', 'redo', 'stop'].includes(type)) startOver = false;
      if (type !== 'resumed') return;
      stage?.paused(false); if (covering) { covering = false; stage?.hint(''); } // the reason on the screen goes when the run goes on
      if (startOver) setTimeout(() => { if (startOver) control.press('redo', { reason: 'camera' }); }, 0); else void backInSight(); // after skip and stop had their say
    });
    clearKeys = () => { document.removeEventListener('keydown', onKey); offPhone(); offControl(); clearKeys = () => {}; };
  }
  function bindCover() {
    // Nobody can be guided from a covered window: hold everything, and let go of the camera when it stays covered.
    let away = 0;
    const cover = (hidden) => {
      clearTimeout(away);
      if (hidden && !rig && now.exercise?.own && now.exercise.source?.kind === 'link') return; // its video plays in another window, and the clock runs beside it
      if (!hidden) { void backInSight(); return; }
      if (!control.paused) { control.setPaused(true); covering = true; stage.hint(t`화면이 가려져서 멈췄어요`, 'warn'); void audio.say(t`화면이 가려져서 멈췄어요`, { interrupt: true }); }
      away = setTimeout(rest, 3000);
    };
    const offCover = onCover(cover); if (covered()) cover(true); // it may have been covered while the camera was opening
    clearCover = () => { clearTimeout(away); offCover(); clearCover = () => {}; };
  }
  const rest = () => { resting = true; rig?.rest(); second?.rest(); };
  /** The camera that was let go comes back, and what was running starts over. With a question open it waits for the answer. */
  async function backInSight() {
    if (!rig) { if (!covered()) resting = false; if (covering && !busy && !covered()) control.setPaused(false); return; } // nothing was let go: it goes on where it was
    if (!resting || busy || covered()) return;
    resting = false; busy = true; let gone = false;
    try {
      await rig.reopen();
      if (second) try { await second.reopen(); await lookFromBeside(); } catch { withoutSecond(); }
      if (covered()) rest(); else if (!alive) return; else if (control.paused && !covering) startOver = true; else control.press('redo', { reason: 'camera' }); // covered again meanwhile; or paused by the person, who goes on when ready
    } catch { if (covered()) resting = true; else gone = alive; } finally { busy = false; }
    if (gone) void cameraLost();
  }
  /** What the second camera looks for. It has one task for the whole visit. */
  const lookFromBeside = () => { const view = config.secondView ?? 'right'; return second.tracker.setTask({ kind: 'body', view, need: { right: 'sideR', left: 'sideL', back: 'fullbody' }[view], average: false }); };
  function withoutSecond() { second?.close(); second = null; ctx.toast(t`두 번째 카메라는 빼고 할게요`, 'warn'); }
  /** A stopped camera must not pass for a person standing still: three seconds without a picture, or a lost device, and the run holds. */
  function watchCamera() {
    let seen = -1, silent = 0;
    const timer = setInterval(() => {
      if (!rig || busy || control.paused || covered() || !rig.tracker.task) { silent = 0; return; }
      const n = rig.tracker.count; silent = n === seen ? silent + 1 : 0; seen = n;
      if (silent >= 6 || rig.camera.ended) { silent = 0; void cameraLost(); }
    }, 500);
    return () => clearInterval(timer);
  }
  async function cameraLost() {
    busy = true; control.setPaused(true); session.event('camera_lost'); audio.warn();
    let help = rig.tracker.failing ? { title: t`움직임을 읽다가 멈췄어요`, steps: [] } : { title: t`카메라가 멈췄어요`, steps: [t`선과 덮개를 보고, 카메라를 쓰는 다른 앱을 닫아 주세요.`] };
    void audio.say(help.title, { interrupt: true });
    try {
      while (alive) {
        const again = await ask({ title: help.title, far: true, body: help.steps.length ? el('ul', {}, help.steps.filter(Boolean).map((x) => el('li', { text: x }))) : null, actions: [{ label: t`다시 켜기`, primary: true, value: true }, { label: t`여기서 끝내기`, value: false }] });
        if (!alive || again === null) continue;
        if (!again) { now.end = 'all'; session.event('stop', 'camera'); control.press('stop', { reason: 'camera' }); return; }
        try {
          await rig.reopen(); resting = false;
          if (second?.camera.ended) try { await second.reopen(); await lookFromBeside(); } catch { withoutSecond(); }
          control.press('redo', { reason: 'camera' }); return;
        } catch (e) { if (alive) help = e.help ?? { title: t`카메라가 다시 켜지지 않아요`, steps: [e.message] }; }
      }
    } finally { busy = false; }
  }

  /** Returns true when it was taken, 'busy' while a question is open on the screen or nobody can see it. The phone passes this on to the person. */
  function handle(type, value) { if (busy || (covered() && !['pain', 'stopask', 'mute'].includes(type))) return 'busy'; void act(type, value); return true; }
  async function act(type, value) {
    if (type === 'mute') { void ctx.setConfig({ muted: !audio.muted }); ctx.toast(audio.muted ? t`소리를 껐어요` : t`소리를 켰어요`); return; }
    if (type === 'video') { stage?.toggleVideo(); return; }
    if (['next', 'pause', 'skip', 'redo', 'more', 'less'].includes(type)) { control.press(type); return; }
    if (type === 'stopask' && !begun) { ctx.navigate('#/'); return; } // nothing has begun: the camera is still opening
    const was = control.paused; busy = true;
    try {
      control.setPaused(true);
      if (type === 'pain') await painCheck(value); else if (type === 'stopask') await stopCheck();
      if (!was) control.setPaused(false);
    } finally { busy = false; if (covered() && stage) { covering ||= !was; control.setPaused(true); } void backInSight(); } // an answer from the phone does not start anything behind a covered window
  }
  /** It hurts: how much, and then what. */
  async function painCheck(given) {
    const before = session.doc.scores.pre?.pain ?? 0, ex = now.exercise, small = ex?.easier ? t(ex.easier) : '';
    const words = { go: small ? t`더 작게 이어서 하기` : t`이어서 하기`, skip: t`다음 동작으로`, stop: t`오늘은 여기까지` }, choice = (v) => painDecision({ before, now: v }).action;
    let v = Number.isInteger(given) ? given : Math.max(3, before), action = choice(v), odd = [];
    if (!Number.isInteger(given)) {
      const keys = {}, tip = el('p.quiet-text'); // the number decides which answer stands out, the person what happens. Each one keeps its place.
      const paint = (n) => { v = n; action = choice(n); tip.textContent = action === 'go' ? small : ''; for (const [k, b] of Object.entries(keys)) b.classList.toggle('primary', k === action); keys.go.disabled = action !== 'go' && n > 4; };
      const scale = painDial({ value: v, onpick: paint, oninput: paint }), asked = ask({ title: t`얼마나 아파요?`, far: true, focus: scale.querySelector('input'), body: el('div', {}, scale, tip), escape: null,
        actions: [...['go', 'skip', 'stop'].map((k) => ({ label: words[k], value: k, ref: (b) => { keys[k] = b; } })), { label: t`저리거나 힘이 빠져요`, value: 'odd', quiet: true }] });
      paint(v); const r = await asked;
      if (r === null) return; // closed without an answer: a slip of the key
      if (r === 'odd') { odd = await flagsAsked(); if (odd.length) return redFlag(odd); }
      action = r === 'odd' ? 'go' : r;
    }
    now.pain = Math.max(now.pain ?? 0, v); session.event('pain', String(v)); void session.save();
    if (action === 'go') { if (small) { now.advice = { text: small, until: control.time() + 12000 }; stage?.hint(small); void audio.say(small, { interrupt: true }); } return; }
    if (action === 'stop') { now.end = 'all'; now.why = painDecision({ before, now: v }).after ?? ''; session.setScores('post', { pain: v }); } // looking again would mean more movements, and how it feels now has just been said
    await audio.say(action === 'skip' ? t`다음 동작으로 갈게요` : t`오늘은 여기까지 해요`, { interrupt: true }); // to the end: what comes next speaks at once
    control.press(action, { reason: `pain:${v}` });
  }
  async function stopCheck() {
    const r = await ask({ title: t`여기서 끝낼까요?`, far: true, escape: 'go', actions: [{ label: t`계속하기`, primary: true, value: 'go' }, ...(now.part === 'exercise' && !alone ? [{ label: t`마지막 모습 보고 끝내기`, value: 'exercise' }] : []), { label: t`끝내기`, value: 'all' }, { label: t`저리거나 어지럽거나 숨이 차요`, value: 'odd', quiet: true }] });
    if (r === 'odd') { const f = await flagsAsked(); if (f.length) await redFlag(f); return; }
    if (r === 'go') return;
    now.end = r; session.event('stop', now.part === 'measure' && now.phase === 'post' ? 'after' : r); control.press('stop', { reason: 'user' }); // the movements were done
  }
  async function redFlag(ids) {
    for (const id of ids) session.event('redflag', id);
    void session.save(); // at once: it decides about today and tomorrow, even if nothing has been measured yet
    now.end = 'all'; if (alive) { audio.warn(); void audio.say(t`멈출게요. 화면을 봐 주세요.`, { interrupt: true }); await ask({ title: t`운동을 멈췄어요`, far: true, body: flagAdvice(RED_FLAGS.filter((f) => ids.includes(f.id))), actions: [{ label: t`확인`, primary: true, value: true }] }); }
    control.press('stop', { reason: `redflag:${ids.join(',')}` });
  }

  // ---- the stage ----
  let begun = false;
  async function open(camera) {
    stage = createStage(screen, { control, video: config.showVideo === true, mirror: (words) => phone.show(words) }); void window.shell?.keepAwake(true); bindKeys(); stage.big(t`준비하고 있어요`);
    if (camera) { void stage.guide(stepGuide('static_front')); if (!(await openCamera({ beside: true }))) return false; }
    await syncClock().catch(() => {});
    if (!alive) return false;
    begun = true; bindCover(); return true;
  }
  /** Also in the middle of a visit that began without one, when the person wants the camera to count. Returns the tracker, or null when the screen was left. */
  function openCamera({ beside = false } = {}) { return rig ? Promise.resolve(rig.tracker) : opening ??= wakeCamera(beside).finally(() => { opening = null; }); }
  async function wakeCamera(beside) {
    const next = await openRig({ config });
    if (!alive || !stage) { next.close(); return null; }
    rig = next;
    if (beside && config.secondCameraId) {
      try { second = await openRig({ config, second: true }); await lookFromBeside(); } catch { withoutSecond(); }
    }
    if (!alive || !stage) return null;
    Object.assign(session.doc.app, { model: `pose_${rig.vision.model}`, delegate: rig.vision.delegate });
    Object.assign(session.doc.env, { cameraLabel: rig.camera.label, secondCamera: second?.camera.label ?? '', frame: { w: rig.camera.width, h: rig.camera.height } });
    stage.attach(rig.tracker); clearCamera = watchCamera(); return rig.tracker;
  }
  /** How the video of a movement is reached, and what the person allowed. */
  const film = (ex) => ({ key: `${ex.id} ${JSON.stringify(ex.source)}`, source: ex.source, file: ex.source.kind === 'file' ? api.moveFile(ex.id, 'video') : null, allowed: config.youtube === true, site: t(siteName(ex.source)), allow: () => void ctx.setConfig({ youtube: true }), open: ctx.openLink, onHalt: () => { if (!busy) control.setPaused(true); } });
  /** What the camera was shown stays with the movement, so that the next time it counts at once. */
  async function learn(ex, learned) { const move = ctx.book.now.moves.find((m) => m.id === ex.id); if (move) await ctx.book.change({ do: 'move', move: { ...move, learned } }); }
  const env = () => ({ tracker: rig?.tracker ?? null, camera: () => openCamera().catch((e) => { if (alive) ctx.toast(e.help?.title ?? e.message, 'warn', 7000); return null; }), film, learn, teach: false, second: createSecond({ rig: second, phone, config }), control, stage, audio, session, phone, phase: now.phase, firstSide: config.firstSide ?? 'R', average: config.average !== false, usePhoneSensor: config.usePhoneSensor !== false && phone.state.mode === 'sensor',
    keep: { landmarks: config.saveLandmarks !== false }, standing: now.standing, get told() { return now.told; }, set told(v) { now.told = v; }, get advice() { return now.advice; }, cameraMoved: () => rig?.watch.check().moved ?? false, ...(config.saveVideo ? { clip: () => rig.clip() } : {}) });
  function close() { begun = false; clearKeys(); clearCover(); clearCamera(); clearCamera = () => {}; if (stage) { phone.show(null); void window.shell?.keepAwake(false); } stage?.destroy(); stage = null; rig?.close(); rig = null; second?.close(); second = null; }

  /** The line at the bottom: everything of this visit in order, so the end is always in sight. */
  const course = { names: [], at: 0, show(i) { this.at = i; stage.progress(this.names, i); } };

  async function measure(phase, items, from = 0) {
    now.part = 'measure'; now.phase = phase; now.exercise = null; const e = env();
    for (let i = 0; i < items.length; i++) {
      const item = items[i], step = STEPS[item.id]; course.show(from + i); stage.draw({}); stage.rest(false);
      try {
        await measureStep(item, step, e);
        if (i === 0) { const f = rig.tracker.recent(300).findLast((x) => x.lm); rig.watch.set(f?.lm ?? null); if (phase === 'pre') { sameLight(); if (f && step.need === 'fullbody' && step.kind !== 'heel') samePlace(f.lm); } }
        now.standing = e.standing;
      } catch (sig) {
        if (sig?.type === 'redo') { audio.hush(); i--; continue; }
        if (sig?.type === 'skip') { audio.hush(); session.event('skip', item.id); continue; }
        if (sig?.type === 'stop') return false;
        throw sig;
      }
    }
    if (rig.watch.check().moved) session.event('camera_moved');
    return true;
  }
  function sameLight() {
    const l = lightCheck(rig.video), hint = lightHint(l); session.doc.env.light = { mean: Math.round(l.mean), uneven: round(l.uneven) };
    if (hint) ctx.toast(hint, 'warn', 6000);
  }
  /** Is the picture framed as it was when this place was set up? Different framing makes different numbers. */
  function samePlace(lm) {
    const ref = config.frameRef?.[config.place ?? '']; if (!ref) return;
    const f = framing(lm), off = { x: round(f.x - ref.x), foot: round(f.foot - ref.foot), size: round(f.size / ref.size - 1) }, ok = Math.abs(off.x) < 0.07 && Math.abs(off.foot) < 0.07 && Math.abs(off.size) < 0.1;
    session.doc.env.setupCheck = { ...off, ok };
  }

  async function exercise(list, sessions, from) {
    now.part = 'exercise';
    for (let i = 0; i < list.length; i++) {
      const ex = now.exercise = EXERCISE[list[i].id]; course.show(from + i); now.pain = now.advice = null;
      try {
        const e = env(); e.teach = teach.delete(ex.id); if (!e.teach) await introduce(ex, list[i].sets, e);
        const entry = await runExercise(ex, { sets: list[i].sets, sensitivity: config.sensitivity?.[ex.id] ?? 1, speakShare: config.speakShare ?? 1, stopRule: config.stopRule ?? 'repeat', firstSide: config.firstSide ?? 'R', usual: usualByDay(sessions, ex.id) }, e);
        entry.pain = now.pain;
      } catch (sig) {
        const last = session.doc.exercises.at(-1); if (last?.exerciseId === ex.id && now.pain !== null) last.pain = now.pain;
        if (sig?.type === 'redo') { audio.hush(); i--; continue; }
        if (sig?.type === 'skip') { audio.hush(); session.event('skip', ex.id); continue; }
        if (sig?.type === 'stop') return now.end !== 'all';
        throw sig;
      }
    }
    return true;
  }

  // ---- the visit ----
  async function flow() {
    if (asked?.gone) return goneRoutine();
    const date = ctx.today(), [{ sessions }, { reactions }] = await Promise.all([api.sessions(), api.reactions()]);
    if (!alive || (askFirst(config) && !(await doctorPage()))) return;
    const whole = !only, goals = (whole || only === 'measure') && goalsDue(sessions, config.goals, date) ? cleanGoals(config.goals) : [];
    const pre = whole ? await feelingPage({ head: t`오늘 불편한 곳이 있나요?`, none: t`없어요`, next: t`시작`, picked: config.usualPlaces ?? [] }) : { places: [], pain: null };
    if (!pre) return;
    const told = goals.length ? await goalsPage(goals) : []; if (!told) return;
    await audio.unlock(); if (whole) void ctx.setConfig({ usualPlaces: pre.places });
    const scores = { ...(pre.pain === null ? {} : { pain: pre.pain }), places: pre.places, ...(told.length ? { goals: told } : {}) };

    const { plan: full, reaction } = todaysPlan({ date, sessions, reactions, config, pre: scores });
    let plan = asked?.routine ? routinePlan({ date, sessions, reactions, pre: scores, routine: asked.routine }) : full;
    if (only === 'measure') plan = { ...full, kind: KINDS.includes(wish.kind) ? wish.kind : 'look', protocol: KINDS.includes(wish.kind) ? wish.kind : 'look', exercises: [] };
    if (alone) plan = { ...full, kind: 'free', protocol: 'glance', exercises: [{ id: alone.id, sets: alone.own ? alone.sets : Math.min(2, alone.sets) }] };
    if (plan.exercises.length && plan.exercises.every((x) => EXERCISE[x.id].own)) plan = { ...plan, protocol: null }; // the app knows nothing about them that a look before and after could show
    const load = pre.flags?.length ? { level: 'stop', why: [] } : loadToday({ reaction, pre: scores, ...recordsFor(sessions, date) }), resting = load.level === 'stop' || load.level === 'rest';
    session = createSession({ kind: plan.kind, protocol: plan.protocol, plan: asked?.plan ? { ...asked.plan, of: new Set(plan.exercises.map((x) => x.id)).size || undefined } : null, app: {}, // `of`: how many it sets out with, so that the day can say later how much of it was done
      env: { place: config.place ?? '', cameraLabel: '', secondCamera: '', light: null, frame: {}, setupCheck: {} },
      onSaveError: (e) => ctx.toast(t`저장하지 못했어요. ${e.message}`, 'warn', 8000), onDeleted: () => ctx.toast(t`다른 창에서 지운 기록이에요`, 'warn', 8000) });
    ctx.session = session; session.doc.scores.pre = scores; /* kept with the first picture: stopped before that, nothing is worth keeping */ for (const id of pre.flags ?? []) session.event('redflag', id);
    // On a day of warning signs or strong pain nothing is moved.
    if (resting) { await restPage(load); void session.save(); await session.settled(); session.closed = true; if (alive) ctx.navigate('#/'); return; }

    const { protocol } = plan, sees = Boolean(protocol) || plan.exercises.some((x) => cameraCounts(EXERCISE[x.id]));
    if (!(await open(sees))) { session.closed = true; return; }
    const order = { off: protocol === 'strength' ? [] : config.stepsOff ?? [], first: config.firstSide };
    const first = !protocol ? [] : buildSteps(protocol, 'pre', { ...order, phone: phone.state.connected }).steps, last = protocol && plan.exercises.length ? buildSteps(protocol, 'post', order).steps : [];
    const step = (s) => t(STEPS[s.id].name); course.names = [...first.map(step), ...plan.exercises.map((x) => nameOf(EXERCISE[x.id])), ...last.map(step)];

    let on = true;
    if (load.level === 'light' && plan.exercises.length) { ctx.toast(`${t`오늘은 가볍게 해요`}. ${t(load.why[0] ?? '')}`, '', 7000); on = await announce(t`오늘은 가볍게 해요`); }
    if (on && first.length) on = await measure('pre', first);
    if (on && plan.exercises.length) on = await exercise(plan.exercises, sessions, first.length);
    if (on && last.length) { now.end = null; if (await announce(t`다 했어요. 마지막으로 한 번 더 볼게요.`)) await measure('post', last, first.length + plan.exercises.length); }
    if (!alive) { if (session.doc.captures.length || session.doc.exercises.length) void session.save(); session.closed = true; return; }
    if (rig && first.length) { const own = rig.tracker.body; void ctx.setConfig({ body: { shoulderCm: own.shoulderCm, trunkCm: own.trunkCm } }); }
    close(); ctx.clearToasts();

    // how it feels now. Said aloud: the last step may have been on a chair away from the screen.
    const did = session.doc.exercises.length > 0, seen = session.doc.captures.length > 0, hurt = session.doc.events.some((e) => e.type === 'redflag' || e.type === 'pain');
    const asks = did && !session.doc.events.some((e) => e.type === 'redflag') && !Number.isFinite(session.doc.scores.post.pain); // who stopped because of it has said how it feels
    if (!did && !seen && !hurt) { session.closed = true; if (alive) ctx.navigate('#/'); return; } // stopped before anything happened: nothing worth keeping
    void audio.say(asks ? t`끝났어요. 지금 몸이 어떤지 알려 주세요.` : t`끝났어요.`, { interrupt: true });
    if (asks) {
      const post = await feelingPage({ head: t`지금은 어때요?`, none: t`괜찮아요`, next: t`다 됐어요`, picked: pre.places, before: pre.pain || null });
      if (post) { session.setScores('post', { pain: post.pain, places: post.places }); if (post.flags?.length) session.setAfterFlags(post.flags); }
    }
    void session.save(); await session.settled();
    if (session.failed) return notSaved();
    session.closed = true; if (alive) ctx.navigate(session.deleted ? '#/' : `#/result/${session.doc.id}`);
  }
  /** A routine that was deleted meanwhile, or a plan of another day that is no longer there. */
  const goneRoutine = () => { screen.replaceChildren(el('section.trouble', { role: 'alert' }, el('h1', { text: t`이 루틴은 지워졌어요` }), el('div.row', {}, go(t`달력 보기`, () => ctx.navigate('#/plan')), go(t`나가기`, () => ctx.navigate('#/'), '.bare')))); };
  /** Said to the end, because what follows speaks at once. Skipping cuts it short; false when the visit is ended meanwhile. */
  async function announce(text) {
    stage.title(''); stage.big(''); stage.hint(text);
    try { await control.race(Promise.all([audio.say(text, { interrupt: true }), new Promise((r) => setTimeout(r, 1500))])); } catch (sig) { if (sig?.type === 'stop') return false; if (!sig?.type) throw sig; audio.hush(); }
    return true;
  }
  /** A figure beside the words of a page. Returns its cleanup. */
  function beside(body, move) {
    const canvas = el('canvas.question-figure', { 'aria-hidden': 'true' }); body.append(canvas); let figure = null, gone = false;
    void import('../parts.js').then((m) => m.showFigureWhenSized(canvas, { move, pad: [.4, .1, .06, .12], line: true })).then((f) => { if (gone) f?.free(); else figure = f; });
    return () => { gone = true; figure?.free(); };
  }
  /** Reasons to see a doctor first were named at the start, and nobody has been asked yet. */
  const doctorPage = () => page((words, done, body) => {
    const say = (asked) => { void ctx.setConfig({ safety: { ...config.safety, asked } }); if (asked === 'same') ctx.toast(t`평소보다 심해지면 멈추고 병원에 가세요.`); done(true); };
    words.append(title(t`먼저 의사에게 물어보세요`), el('p.sub', { text: t`동작을 구경하는 건 언제든 괜찮아요.` }), el('div.question-two', {}, go(t`병원에 물어봤어요`, () => say(true)), mayBeOld(config) && go(t`오래전부터 그대로예요`, () => say('same'), ''), go(t`운동 보기`, () => { ctx.navigate('#/moves'); done(null); }, '')));
    return beside(body, 'breath_seated');
  });
  const restPage = (load) => page((words, done, body) => {
    words.append(title(t`오늘은 쉬어요`), el('p.sub', { text: load.why[0] ? t(load.why[0]) : t`느낌이 이어지면 병원에 가 보세요.` }), go(t`알겠어요`, () => done(true)));
    return beside(body, 'breath_lying');
  });
  function notSaved() {
    fail({ help: { title: t`저장하지 못했어요`, steps: [t`이 화면을 닫으면 이번 기록이 사라져요.`] } });
    screen.querySelector('.row')?.prepend(el('button.btn.main', { type: 'button', onclick: async () => { void session.save(); await session.settled(); if (!session.failed) { session.closed = true; ctx.navigate(`#/result/${session.doc.id}`); } } }, t`다시 저장`));
  }
  flow().catch(async (e) => { close(); if (alive) fail(e); if (!session) return; if (session.doc.captures.length || session.doc.exercises.length) { void session.save(); await session.settled(); } session.closed = !session.failed; }); // nothing runs any more, so the window need not be held

  return () => { alive = false; now.end = 'all'; cancelPage(); try { control.press('stop', { reason: 'left' }); } catch { /* nothing is waiting */ } close(); audio.hush(); };
}
