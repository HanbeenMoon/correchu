// A visit with the phone alone: how much it hurts, then movement after movement with a ring for the time or a ring to tap, then how it feels now.
import { routinesOf } from '../shared/book.mjs';
import { weekOf } from '../shared/calendar.mjs';
import { mayShare } from '../shared/card.mjs';
import { EXERCISE, STOP_RULE } from '../shared/exercises.mjs';
import { t } from '../shared/i18n.mjs';
import { RED_FLAGS } from '../shared/plan.mjs';
import { askYoutube, createPlayer, linkCard, TROUBLE } from '../web/js/player.js';
import { clock, el } from '../web/js/lib.js';
import { icon } from '../web/js/icons.js';
import { markOf } from './art.mjs';
import { beep, ios } from './device.mjs';
import { painScale } from './pain.mjs';
import { planFor } from './plans.mjs';
import { createRun, newRun, visitOf } from './run.mjs';
import { button, heading, repaint, round, sheet, siteText, weekdayName } from './screen.mjs';
import { figureOf, stage } from './stage.mjs';

const NS = 'http://www.w3.org/2000/svg', AROUND = 2 * Math.PI * 46, RESTS = ['rest', 'stop', 'ask'];
function ringSign() {
  const root = document.createElementNS(NS, 'svg'), circles = ['ring-way', 'ring-done'].map((name) => { const c = document.createElementNS(NS, 'circle'); for (const [k, v] of Object.entries({ class: name, cx: 50, cy: 50, r: 46 })) c.setAttribute(k, v); return c; });
  root.setAttribute('viewBox', '0 0 100 100'); root.setAttribute('aria-hidden', 'true'); circles[1].setAttribute('stroke-dasharray', String(AROUND)); root.append(...circles); return { root, fill(part) { circles[1].setAttribute('stroke-dashoffset', String(AROUND * (1 - Math.max(0, Math.min(1, part))))); } };
}

/** args: { resume } or { routine, key, only }. key: the day of the calendar this fulfils; only: one movement by itself. */
export function mount(host, ctx, entry) {
  const { args } = entry, { notebook, tabs } = ctx; let run = null, part = '', free = () => {}, asleep = () => {}, live = null, alive = true;
  const put = (name, ...children) => { free(); free = () => {}; live = null; part = name; host.replaceChildren(el(`section.visit.visit-${name}`, {}, ...children)); host.scrollTop = 0; host.querySelector('h1[tabindex]')?.focus({ preventScroll: true }); ctx.awake(); };
  const words = (title, text = '', small = '') => el('div.visit-words', {}, heading(title), text && el('p.sub', { text }), small && el('p.sub.small', { text: small })), actions = (...list) => el('div.visit-actions', {}, ...list);
  const leave = () => tabs.back({ ask: false });

  /** The scale with its words. done(value) gets a number; other: a quiet second way out. */
  function hurt(name, { title, text = '', small = '', label, done, other }) {
    const node = el('div.pain-host'), ok = button(label, () => { if (scale.value === null) { scale.input.focus(); return; } done(scale.value); }, 'big main', { 'aria-disabled': 'true', 'aria-describedby': 'visit-word' });
    const scale = painScale(node, { label: title, id: 'visit-word', changed: () => ok.removeAttribute('aria-disabled') });
    put(name, node, words(title, text, small), actions(ok, button(...other, 'bare')));
  }

  function before() {
    const day = planFor(notebook, ctx.today(), args.routine ?? 'auto'); if (RESTS.includes(day.level)) return rest(day); if (!(args.only ? [{ id: args.only }] : day.items).some((x) => EXERCISE[x.id])) return nothing();
    hurt('before', {
      title: t`지금 얼마나 아파요?`, text: ctx.config.told ? '' : t(STOP_RULE), small: ios && !ctx.config.silent ? t`폰이 무음이면 신호음이 안 들려요.` : '', label: t`시작하기`, other: [t`나중에`, leave],
      done(value) {
        ctx.set('told', true); if (ios) ctx.set('silent', true); if (ctx.run.close()) ctx.toast(t`지난번에 하던 운동을 기록해 뒀어요`); // the one put aside: there is room for one
        const plan = args.only ? { ...planFor(notebook, ctx.today(), 'auto', value), items: [{ id: args.only }] } : planFor(notebook, ctx.today(), args.routine ?? 'auto', value);
        const s = newRun({ date: ctx.today(), plan: args.key ? { key: args.key, routine: args.routine } : null, before: value, items: RESTS.includes(plan.level) ? [] : plan.items });
        if (RESTS.includes(plan.level)) { const doc = visitOf({ ...s, ended: true }); if (doc) notebook.visit(doc); return rest(plan); } if (!s.steps.length) return nothing();
        begin(createRun(s));
      },
    });
  }
  function rest(day) {
    const canvas = el('canvas.visit-figure', { 'aria-hidden': 'true' }), figure = stage(canvas, { line: true });
    put('rest', canvas, words(day.level === 'ask' ? t`먼저 의사에게 물어보세요` : t`오늘은 쉬어요`, day.level === 'ask' ? t`맥에서 답하면 여기에도 운동이 나와요.` : t(day.why[0] ?? '오늘은 몸을 쉬게 해 주세요.')), actions(button(t`확인`, leave, 'big main'))); figure.show('breath_seated'); free = () => figure.free();
  }
  /** Nothing to begin with: it says so and leads to where movements come from. */
  function nothing() {
    const own = routinesOf(notebook.book).some((r) => r.id === args.routine); put('rest', words(own ? t`아직 넣은 동작이 없어요` : t`할 수 있는 동작이 없어요`, own ? '' : t`맥에서 빼 둔 동작을 다시 넣어 주세요.`), actions(own ? button(t`동작 넣기`, () => tabs.swap('routine', { id: args.routine }), 'big main') : null, button(t`돌아가기`, leave, own ? 'bare' : 'big main')));
  }
  function begin(next) { run = next; const { phase } = run.now; ctx.run.keep(run.now); if (phase === 'after') after(); else if (phase === 'done') done(); else move(args.resume); }

  // ---- movement after movement ----------------------------------------------------------------------------------------
  function move(held = false) {
    let paused = held, last = performance.now(), saved = 0, shownStep = -1, video = null, plain = false, quiet = true, figure = null;
    const canvas = el('canvas.visit-figure', { 'aria-hidden': 'true' }), frame = el('div.visit-video', { hidden: true }), dots = el('div.visit-dots', { 'aria-hidden': 'true' }), sound = round('mute', t`소리 켜기`, () => { quiet = !quiet; video?.player?.mute(quiet); paintSound(); }, { hidden: true });
    const name = heading('', { role: 'status' }), about = el('p.sub'), ring = ringSign(), number = el('b'), under = el('small'), dial = el('button.ring', { type: 'button', onclick: tap }, ring.root, el('span', {}, number, under)), main = el('div.visit-main');
    const pause = button('', () => (paused ? void tabs.back() : hold())), skip = button(t`건너뛰기`, () => heard(run.skip())), ouch = button(t`아파요`, () => { hold(); during(); });
    put('move', el('div.topbar', {}, round('wrong', t`그만하기`, () => void tabs.back()), dots, sound), canvas, frame, el('div.visit-now', {}, dial, el('div', {}, name, about)), main, el('div.visit-row', {}, pause, skip, ouch));
    figure = stage(canvas);

    function paintSound() { sound.replaceChildren(icon(quiet ? 'mute' : 'sound', 24)); sound.setAttribute('aria-label', quiet ? t`소리 켜기` : t`소리 끄기`); }
    /** The video of a movement of one's own, or what stands in for it. waits: the clock stands still until the person has answered or the video runs. */
    function watch() {
      const x = run.step, film = ctx.film(x.source), source = film ?? x.source; video?.player?.free(); video = null; plain = false; frame.replaceChildren(); frame.className = 'visit-video'; let place = false;
      if (film || source?.kind === 'youtube') {
        if (!film && !navigator.onLine) video = { note: t(TROUBLE.offline) };
        else if (!film && !ctx.config.youtube) { place = true; video = { waits: true }; frame.append(askYoutube(source, { yes: () => { ctx.set('youtube', true); watch(); paint(); }, open: ctx.openLink })); }
        else {
          place = true; const pl = el('div.pl', source.tall ? { 'data-tall': true } : {}); frame.append(pl); video = { waits: true, note: '' };
          const mine = video; mine.player = createPlayer(pl, source, { file: film?.file, onChange: (n) => {
            if (video !== mine) return; pl.toggleAttribute('data-tall', n.tall); mine.waits = !['playing', 'trouble'].includes(n.state); mine.note = n.state === 'trouble' ? t(TROUBLE[n.trouble] ?? TROUBLE.offline) : n.state === 'tap' ? t`영상을 한 번 눌러 주세요` : ''; paint();
          } }); mine.player.mute(quiet);
        }
      } else if (source?.kind === 'link') { place = true; video = {}; frame.append(linkCard(source, { site: siteText(source), open: ctx.openLink })); } else if (source?.kind === 'file') video = { note: t`이 영상은 맥에 있어요.` };
      frame.hidden = !place; canvas.hidden = place; sound.hidden = !video?.player; paintSound();
      if (place) figure.show(null);
    }
    /** Without the video: the figure of its place, and the clock runs. */
    function without() { plain = true; video?.player?.free(); video = {}; frame.replaceChildren(); frame.hidden = sound.hidden = true; canvas.hidden = false; paint(); }
    const waits = () => !plain && Boolean(video?.waits) && (run.now.phase === 'work' ? Boolean(video.player) : !video.player);
    function paint() {
      const s = run.now, x = run.step; if (!x || part !== 'move') return;
      const w = s.phase === 'work', counting = w && Boolean(x.count), side = run.side && (run.side === 'right' ? t`오른쪽` : t`왼쪽`);
      if (shownStep !== s.at) { shownStep = s.at; name.textContent = t(x.name); dots.replaceChildren(...s.steps.map((_, i) => el('i', { 'data-on': i <= s.at }))); watch(); }
      if (frame.hidden) { figure.show(figureOf(x), run.side); figure.rest(paused); }
      if (video?.player) { const play = w && !paused; if (play !== video.on) { video.on = play; if (play) video.player.play(); else video.player.pause(); } }
      const set = x.sets > 1 ? t`${x.sets}세트 중 ${Math.min(s.set + 1, x.sets)}` : '';
      const text = paused ? t`멈췄어요` : (w && video?.note) || (w ? counting && !s.count ? t`할 때마다 동그라미를 누르세요` : '' : s.phase === 'rest' ? t`쉬어요` : t`준비하세요`), line = [text, side, set, !counting && x.reps && !x.own ? t`${x.reps}번 천천히` : ''].filter(Boolean).join(', '); if (about.textContent !== line) about.textContent = line;
      dial.toggleAttribute('data-count', counting); dial.disabled = !counting || paused; dial.toggleAttribute('data-work', w);
      number.textContent = counting ? s.count : !w || x.sec < 100 ? Math.ceil(Math.max(0, s.left)) : clock(Math.ceil(s.left)); under.textContent = counting ? `/ ${x.count}` : '';
      dial.setAttribute('aria-label', counting ? t`하나 했어요. ${s.count} / ${x.count}` : t`${number.textContent}초`);
      ring.fill(counting ? s.count / x.count : w ? 1 - s.left / x.sec : 0);
      const key = paused ? 'paused' : waits() ? 'waits' : counting ? 'count' : w ? '' : 'go';
      if (main.dataset.key !== key) { main.dataset.key = key; repaint(main, key === 'paused' ? button(t`이어서 하기`, carryOn, 'big main') : key === 'go' ? button(t`바로 하기`, () => heard(run.go()), 'big main') : key === 'waits' ? button(t`영상 없이 하기`, without, 'big') : key === 'count' ? button(t`세트 끝`, () => heard(run.enough()), 'big') : null); }
      const label = paused ? t`그만하기` : t`잠깐 멈춤`; if (pause.textContent !== label) pause.textContent = label;
    }
    function heard(x) {
      if (!x || !alive) return; if (x === 'one') { beep(1, 560); paint(); return; }
      ctx.run.keep(run.now); beep(x === 'go' ? 1 : x === 'over' ? 2 : 3); if (x !== 'go') navigator.vibrate?.(x === 'end' ? [200, 120, 200] : 200);
      if (run.now.phase === 'after') after(); else if (run.now.phase === 'done') done(); else paint();
    }
    function tap() { if (!paused) heard(run.tap()); }
    function hold() { if (paused) return; paused = true; ctx.run.keep(run.now); ctx.awake(); paint(); }
    function carryOn() { paused = false; last = performance.now(); ctx.awake(); paint(); }
    const timer = setInterval(() => {
      const at = performance.now(), sec = Math.min(1, (at - last) / 1000); last = at; if (paused || document.hidden || waits()) return; // the time a sleeping page misses is not exercise
      const x = run.tick(sec); if (x) heard(x); else { paint(); if (at - saved > 4000) { saved = at; ctx.run.keep(run.now); } }
    }, 100);
    const away = () => { if (document.hidden) hold(); }; document.addEventListener('visibilitychange', away); addEventListener('pagehide', hold);
    free = () => { clearInterval(timer); document.removeEventListener('visibilitychange', away); removeEventListener('pagehide', hold); video?.player?.free(); video = null; figure.free(); };
    live = { hold, get paused() { return paused; } }; ctx.awake(); paint(); // put() asked too early: only now it is known that a movement runs
  }
  asleep = () => part === 'move' && live && !live.paused;

  function during() {
    hurt('during', { title: t`얼마나 아파요?`, label: t`알리기`, done(value) { run.pain(value); ctx.run.keep(run.now); if (run.now.phase === 'done') done(t`많이 아플 때는 쉬는 게 좋아요.`); else if (run.now.phase === 'after') after(); else move(); }, other: [t`저리거나 어지럽거나 숨이 차요`, warnings] });
    host.firstChild.prepend(el('div.topbar', {}, round('back', t`돌아가기`, () => move(true))));
  }
  function warnings() {
    put('odd', el('div.topbar', {}, round('back', t`돌아가기`, during)), words(t`어떤 느낌이에요?`), el('div.visit-signs', {}, RED_FLAGS.map((f) => button(t(f.text), () => { run.flag(f.id); ctx.run.keep(run.now); beep(3); done(t(f.now), t`운동을 멈췄어요`); }))));
  }
  const after = () => hurt('after', { title: t`지금은 어때요?`, label: t`마치기`, done(value) { run.felt(value); done(); }, other: [t`답하지 않고 마치기`, () => { run.felt(null); done(); }] });

  // ---- the end --------------------------------------------------------------------------------------------------------
  function done(text = '', title = '') {
    const s = run.now, doc = visitOf(s), kept = doc && notebook.visit(doc); ctx.run.clear(); if (!doc) { ctx.toast(t`한 동작이 없어서 기록하지 않았어요`); leave(); return; }
    const today = ctx.today(), { days } = weekOf({ book: notebook.book, sessions: notebook.visits, date: today, today, first: ctx.first }), canvas = el('canvas.visit-figure', { 'aria-hidden': 'true' }), figure = stage(canvas, { line: true, pad: [.06, .14, .06, .06] }), moves = doc.moves.length, min = Math.max(1, Math.round(doc.moves.reduce((n, m) => n + m.ms, 0) / 60_000));
    const record = notebook.visits.find((v) => v.id === doc.id); // a visit with a warning sign or much pain is nothing to show around
    put('done', canvas, words(title || (s.ended ? t`오늘은 여기까지 해요` : t`다 했어요`), text || [t`동작 ${moves}가지, 움직인 시간 ${t`${min}분`}`, kept ? '' : t`저장하지 못했어요`].filter(Boolean).join('. ')),
      el('div.week-dots', { role: 'img', 'aria-label': t`이번 주에 ${days.filter((d) => d.state === 'done' || d.state === 'part').length}일 했어요` }, days.map((d) => el('span', { 'data-today': d.date === today }, el('b', {}, markOf(notebook.book, (d.plans.find((p) => p.state === d.state) ?? d.extra[0]?.plan ?? d.plans[0])?.routine ?? 'auto', d.state)), weekdayName(((new Date(`${d.date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1, 'narrow')))), actions(button(t`확인`, leave, 'big main'), record && mayShare(record) ? button(t`카드 만들기`, () => tabs.swap('card', { visit: doc.id }), 'bare card-make') : null));
    figure.show('arm_raise'); free = () => figure.free();
  }

  if (args.resume && ctx.run.kept) begin(createRun(ctx.run.kept)); else before();
  return {
    bare: true, get busy() { return part !== 'done' && part !== 'rest' && part !== 'before'; }, awake: () => Boolean(asleep()),
    async leave() {
      if (part !== 'move' && part !== 'after') { if (part === 'during' || part === 'odd') { move(true); return false; } return true; }
      if (part === 'after') { run.felt(null); done(); return false; }
      live.hold(); const x = await sheet({ title: t`여기서 끝낼까요?`, buttons: [[t`계속하기`, 'go', 'main'], [t`끝내기`, 'end', ''], [t`나중에 이어서 하기`, 'later', '']] });
      if (x === 'later') return true; if (x === 'end') { run.end(); if (run.now.phase === 'after') after(); else done(); } return false;
    },
    free() { alive = false; if (part === 'move' && ctx.run.kept) ctx.run.keep(run.now); free(); },
  };
}
