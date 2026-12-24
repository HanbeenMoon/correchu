// The calendar and routines. Tools: app.browser.mjs.
import { weekday } from '../../shared/calendar.mjs';

export default ({ FITS, KNOWN, assert, wait, today, addDays, scene, press, key, title, asks, words, seed, everySize, nothing, visit, result }) => {
  const BACK = { id: 'r_back0001', name: '등 펴기', color: 0, items: [{ id: 'bird_dog', sets: 1 }, { id: 'breath_lying' }] };
  const act = (app, ...acts) => fetch(`${app.base}/api/book`, { method: 'POST', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ acts }) }).then((r) => { assert.ok(r.ok, `book: ${r.status}`); return r.json(); });
  const rule = (more = {}) => ({ do: 'rule', rule: { id: 'p_back0001', routine: BACK.id, start: addDays(today(), -7), until: null, every: 1, time: null, cue: '', ...more } });
  const book = (app) => app.get('/api/book'), chips = (p, date) => p.eval(`[...document.querySelectorAll('[data-date="${date}"] .cal-chip')].map((c) => c.textContent + ':' + c.dataset.state)`);
  const day = (p, date) => p.eval(`document.querySelector('[data-date="${date}"]').click()`), on = (p, sel, label) => p.waitFor(`document.querySelector(${JSON.stringify(sel)})`, { label });
  const type = (p, sel, text) => p.eval(`(() => { const f = document.querySelector(${JSON.stringify(sel)}); f.focus(); f.value = ${JSON.stringify(text)}; for (const e of ['input', 'change']) f.dispatchEvent(new Event(e, { bubbles: true })); })()`);
  const pressed = (p) => p.eval(`[...document.querySelectorAll('.days [aria-pressed=true]')].map((b) => b.getAttribute('aria-label')).sort()`);
  const NAMES = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];

  return {
    /** Somebody who never planned anything: the days are pressed, stand in the month at once, and are kept. */
    calendar_first_days: scene({ config: KNOWN }, async (app) => {
      const p = await app.page({ sim: false }), later = addDays(today(), 1); await p.open('#/'); await press(p, '달력'); await on(p, '.cal-begin', 'the question which days'); await app.shot(p, 'calendar-first');
      const name = NAMES[weekday(later) - 1], was = await p.eval(`document.querySelector('.days [aria-label="${name}"]').getAttribute('aria-pressed')`); if (was === 'false') await press(p, name);
      assert.deepEqual(await chips(p, later), ['앱이 짠 운동:later']); assert.equal((await book(app)).rules.length, 0); // only thought about so far
      await press(p, '달력에 넣기'); await p.waitFor(`!document.querySelector('.cal-begin')`, { label: 'the plan is kept' }); const kept = (await book(app)).rules; assert.equal(kept.length, 1); assert.equal(kept[0].routine, 'auto'); assert.ok(kept[0].days.includes(weekday(later)));
      await p.open('#/'); await p.waitFor(`document.querySelector('.today-words h1')`); const w = await p.eval(`document.querySelector('.today-week').getAttribute('aria-label')`); assert.match(w, /^(이번 주 \d번 남았어요, )?달력 보기$/);
      if (kept[0].days.includes(weekday(today()))) assert.match(await p.eval(`(document.querySelector('[data-start]').click(), location.hash)`), /^#\/run\?plan=p_/); else await title(p, '오늘은 쉬는 날');
      app.clean();
    }),
    /** A routine is put together from pictures, gets its days, and is what the first screen starts. */
    calendar_routine: scene({ config: KNOWN }, async (app) => {
      const p = await app.page({ sim: false }); await p.open('#/plan'); await press(p, '내 루틴 만들기'); await on(p, '.rout-name', 'the name of a new routine');
      await press(p, '저장'); await p.waitFor(`document.body.innerText.includes('이름을 적어 주세요')`); await type(p, '.rout-name', '아침 몸풀기');
      await press(p, '저장'); await p.waitFor(`document.body.innerText.includes('동작을 하나 이상')`); await press(p, '키 크게 서기 넣기'); await press(p, '한발로 서기 넣기'); await press(p, '매트에서'); await press(p, '누워 숨쉬기 넣기');
      const order = () => p.eval(`[...document.querySelectorAll('.rout-item .rout-show>span:last-child')].map((x) => x.textContent)`); assert.deepEqual(await order(), ['키 크게 서기', '한발로 서기', '누워 숨쉬기']);
      await p.eval(`document.querySelector('[data-at="2"] [aria-label="앞으로"]').click()`); assert.deepEqual(await order(), ['키 크게 서기', '누워 숨쉬기', '한발로 서기']);
      await p.eval(`document.querySelector('[data-at="0"] [aria-label="세트 늘리기"]').click()`); const sets = await p.eval(`document.querySelector('[data-at="0"] .rout-sets b').textContent`);
      const t = NAMES[weekday(today()) - 1], some = await pressed(p); assert.deepEqual(some, ['금요일', '수요일', '월요일'], 'a new routine has days'); for (const d of some) if (d !== t) await press(p, d); if (!some.includes(t)) await press(p, t); await type(p, '.rout-time input[type=text]', '커피 내리고 나서'); await app.shot(p, 'calendar-routine'); await press(p, '저장'); await p.waitFor(`location.hash === '#/plan'`);
      const b = await book(app); assert.equal(b.routines[0].name, '아침 몸풀기'); assert.deepEqual(b.routines[0].items.map((x) => x.id), ['tall_stand', 'breath_lying', 'one_leg']); assert.equal(`${b.routines[0].items[0].sets}세트`, sets); assert.deepEqual(b.rules[0].days, [weekday(today())]); assert.equal(b.rules[0].cue, '커피 내리고 나서');
      await p.waitFor(`document.querySelector('.cal-day[aria-current]')`); assert.deepEqual(await chips(p, today()), ['아침 몸풀기:open']); await press(p, '오늘'); await title(p, '아침 몸풀기'); assert.match(await words(p), /커피 내리고 나서, 동작 3가지, \d+분/);
      await press(p, '앱이 짠 운동'); await p.waitFor(`document.querySelector('.today-words .dial')`, { label: 'the app\'s own plan can still be had' }); await press(p, '아침 몸풀기'); await title(p, '아침 몸풀기'); await press(p, '시작'); await p.waitFor(`location.hash.startsWith('#/run?plan=p_')`);
      app.clean();
    }),
    /** Somebody made a routine and chose no days for it: that routine is what the calendar asks about, not the plan of the app. */
    calendar_own_days: scene({ config: KNOWN }, async (app) => {
      await act(app, { do: 'routine', routine: BACK }); const p = await app.page({ sim: false }), later = addDays(today(), 1), name = NAMES[weekday(later) - 1]; await p.open('#/plan'); await on(p, '.cal-begin [data-with]', 'the question what on which days');
      assert.equal(await p.eval(`document.querySelector('.cal-begin [aria-pressed=true]').dataset.with`), BACK.id); if (!(await pressed(p)).includes(name)) await press(p, name); assert.deepEqual(await chips(p, later), ['등 펴기:later']); await app.shot(p, 'calendar-own-days');
      await press(p, '앱이 짠 운동'); assert.deepEqual(await chips(p, later), ['앱이 짠 운동:later']); assert.match(await words(p), /그날 앱이 짜 줘요/); await p.eval(`document.querySelector('[data-with="${BACK.id}"]').click()`); await press(p, '달력에 넣기'); await p.waitFor(`!document.querySelector('.cal-begin')`);
      const { rules } = await book(app); assert.deepEqual(rules.map((r) => r.routine), [BACK.id]); assert.ok(rules[0].days.includes(weekday(later))); app.clean();
    }),
    /** What is done stays done: when the time of a routine is changed on the same day, and when the routine is deleted. */
    calendar_past: scene({ config: KNOWN }, async (app) => {
      await act(app, { do: 'routine', routine: BACK }, rule({ every: undefined, days: [1, 2, 3, 4, 5, 6, 7] }), { do: 'mark', key: `p_back0001|${addDays(today(), -1)}`, at: 1 }); const p = await app.page({ sim: false }), [before, later] = [-1, 1].map((n) => addDays(today(), n)); await p.open('#/plan'); await press(p, '등 펴기 했어요'); await p.waitFor(`document.querySelector('.cal-tick[aria-pressed=true]')`);
      await p.open(`#/plan?routine=${BACK.id}`); await on(p, '.rout-time input[type=time]', 'the routine'); await type(p, '.rout-time input[type=time]', '20:00'); await press(p, '저장'); await p.waitFor(`document.querySelector('.cal-plan')`); assert.deepEqual([await chips(p, before), await chips(p, today()), await chips(p, later)], [['등 펴기:done'], ['등 펴기:done'], ['등 펴기:later']]);
      const { rules } = await book(app); assert.deepEqual(rules.map((r) => [r.start, r.until, r.time]), [[addDays(today(), -7), today(), null], [later, null, '20:00']]); assert.equal(await p.eval(`document.querySelectorAll('.cal-routines li').length`), 1);
      await p.open(`#/plan?routine=${BACK.id}`); await on(p, '.rout-end', 'the routine'); await press(p, '루틴 지우기'); await asks(p, '이 루틴을 지울까요?'); await press(p, '지우기'); await on(p, '.cal-day', 'the month'); await p.waitFor(`!document.querySelector('.cal-routines')`, { label: 'the routine is gone' });
      assert.deepEqual([await chips(p, before), await chips(p, today())], [['등 펴기:done'], ['등 펴기:done']]); assert.doesNotMatch((await chips(p, later)).join(), /등 펴기/); await app.shot(p, 'calendar-past'); await p.open('#/plan?routine=' + BACK.id); await p.waitFor(`document.querySelector('.cal')`, { label: 'its page is no more' }); app.clean();
    }),
    /** One day: ticked, taken back, left out, put back, moved by button and by dragging. */
    calendar_day: scene({ config: KNOWN }, async (app) => {
      await act(app, { do: 'routine', routine: BACK }, rule()); const p = await app.page({ sim: false }), k = `p_back0001|${today()}`; await p.open('#/plan'); await on(p, '.cal-plan', 'the plan of today');
      await press(p, '등 펴기 했어요'); await p.waitFor(`document.querySelector('.cal-tick').getAttribute('aria-pressed') === 'true'`); assert.ok((await book(app)).marks[k]); assert.deepEqual(await chips(p, today()), ['등 펴기:done']);
      await press(p, '등 펴기 했어요'); await p.waitFor(`document.querySelector('.cal-tick').getAttribute('aria-pressed') === 'false'`); assert.equal((await book(app)).marks[k], undefined);
      await press(p, '쉬기'); await p.waitFor(`document.body.innerText.includes('쉬기로 했어요')`); assert.deepEqual(await chips(p, today()), ['등 펴기:skip']); await press(p, '다시 넣기'); await p.waitFor(`document.querySelector('.cal-go')`); assert.equal((await book(app)).days[k], undefined);
      const later = addDays(today(), 1); await press(p, '옮기기'); await on(p, '.cal-hint', 'what to do next'); await day(p, later); await p.waitFor(`document.querySelector('.cal-title').textContent.includes('${Number(later.slice(8))}일')`); assert.equal((await book(app)).days[k].to, later); assert.deepEqual(await chips(p, today()), []); assert.equal((await chips(p, later)).length, 2);
      await press(p, '되돌리기'); await wait(200); assert.equal((await book(app)).days[k], undefined);
      await p.eval(`(() => { const chip = document.querySelector('[data-date="${today()}"] .cal-chip'), to = document.querySelector('[data-date="${later}"]'), data = new DataTransfer(), go = (x, type) => x.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data })); go(chip, 'dragstart'); go(to, 'dragover'); go(to, 'drop'); go(chip, 'dragend'); })()`);
      await wait(300); assert.equal((await book(app)).days[k].to, later); await app.shot(p, 'calendar-moved'); app.clean();
    }),
    /** A routine from the first screen to its end: the record knows its day, the result names it, and the calendar and the first screen show it as done. */
    calendar_visit: scene({ config: KNOWN }, async (app) => {
      await act(app, { do: 'routine', routine: { ...BACK, name: '아침 서기', color: 2, items: [{ id: 'tall_stand', sets: 1 }] } }, rule()); const p = await app.page({ speed: 2 }); await p.open('#/'); await title(p, '아침 서기'); await press(p, '시작'); await press(p, '없어요'); await p.waitFor(`document.querySelector('.stage')`);
      const steps = await visit(p, { timeout: 80000 }); assert.ok(steps.includes('tall_stand'), steps.join(' ')); assert.ok(steps.every((x) => x === 'tall_stand' || !/_/.test(x) || /^static/.test(x)), `nothing but the routine: ${steps.join(' ')}`); await result(p); await app.shot(p, 'calendar-visit-result'); assert.match(await words(p), /아침 서기/);
      await press(p, '카드'); await p.waitFor(`document.querySelector('.card-frame[data-drawn] canvas')`, { label: 'the card of a visit just done', timeout: 25000 }); assert.match(await p.eval(`document.querySelector('.card-frame canvas').getAttribute('aria-label')`), /^오늘 루틴을 마쳤어요, \d+분, 동작 1가지, 코렉추$/); await key(p, 'Escape'); await p.waitFor(`!document.querySelector('dialog')`);
      assert.deepEqual((await app.newest()).plan, { key: `p_back0001|${today()}`, routine: BACK.id, of: 1 }); await p.open('#/plan'); await on(p, '.cal-day', 'the month'); assert.deepEqual(await chips(p, today()), ['아침 서기:done']);
      await press(p, '오늘'); await p.waitFor(`document.querySelector('.today-words h1')`); await app.shot(p, 'calendar-visit-today'); assert.equal(await p.eval(`document.querySelector('.today-week [data-today=true] .mark, .today-week [data-today=""] .mark').dataset.state`), 'done'); app.clean();
    }),
    /** Without a pointer: the days with the arrows, the plan with Enter, and a plan put on a day of its own. */
    calendar_keys: scene({ config: KNOWN }, async (app) => {
      await act(app, { do: 'routine', routine: BACK }); const p = await app.page({ sim: false }); await p.open('#/plan'); await on(p, '.cal-day', 'the month'); await p.eval(`document.querySelector('.cal-day[aria-current]').focus()`);
      const at = () => p.eval(`document.activeElement.dataset.date`); await key(p, 'ArrowRight'); assert.equal(await at(), addDays(today(), 1)); await key(p, 'ArrowDown'); assert.equal(await at(), addDays(today(), 8)); await key(p, 'ArrowUp'); await key(p, 'ArrowLeft'); assert.equal(await at(), today());
      await key(p, 'End'); assert.equal(weekday(await at()), 6); await key(p, 'Home'); assert.equal(weekday(await at()), 7); await key(p, 'PageDown'); const next = await at(); assert.notEqual(next.slice(0, 7), today().slice(0, 7)); assert.equal(await p.eval(`document.querySelectorAll('.cal-day[tabindex="0"]').length`), 1);
      await act(app, rule({ days: [weekday(next)], every: undefined, start: today() })); await p.open(`#/plan?day=${next}`); await on(p, '.cal-add', 'a day in the future'); await press(p, '이날에 넣기'); await p.waitFor(`document.querySelector('dialog[open] h2')?.textContent.endsWith('에 넣기')`); await press(p, '앱이 짠 운동'); await app.shot(p, 'calendar-put'); await press(p, '넣기');
      await p.waitFor(`document.querySelectorAll('.cal-plan').length === 2`, { label: 'both on that day' }); const { once } = await book(app); assert.equal(once.length, 1); assert.deepEqual([once[0].date, once[0].routine], [next, 'auto']); app.clean();
    }),
    /** What the days say about a habit is offered with its count; a no is kept. And everything can go into another calendar. */
    calendar_tip: scene({ config: KNOWN }, async (app) => {
      await seed(app, { days: [1, 8, 15, 22] }); await act(app, { do: 'routine', routine: BACK }, rule({ every: undefined, days: [weekday(today())] })); const p = await app.page({ sim: false }); await p.open('#/plan'); await on(p, '.cal-tip', 'a suggestion');
      assert.match(await p.eval(`document.querySelector('.cal-tip').innerText`), /요일에 자주 했어요[^]*지난 5주 동안 \d번 이상/); await app.shot(p, 'calendar-tip'); await press(p, '괜찮아요'); await p.waitFor(`!document.querySelector('.cal-tip')`); const { config } = await app.get('/api/state'); assert.equal(Object.values(config.tipsKept)[0], today());
      await p.eval(`(() => { const make = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((x) => { globalThis.__ics = x; }); return make.call(URL, b); }; HTMLAnchorElement.prototype.click = function () { globalThis.__name = this.download; }; })()`); await press(p, '다른 캘린더에 넣기'); await p.waitFor(`globalThis.__ics`);
      assert.match(await p.eval('__ics'), /^BEGIN:VCALENDAR[^]*SUMMARY:등 펴기[^]*END:VCALENDAR/); assert.equal(await p.eval('__name'), 'correchu.ics'); app.clean();
    }),
    calendar_looks: scene({ config: { ...KNOWN, look: null } }, async (app) => {
      await seed(app, { days: [9, 7, 5, 3, 1] }); await act(app, { do: 'routine', routine: { ...BACK, items: ['bird_dog', 'breath_lying', 'one_leg', 'band_w', 'knee_pushup_plus', 'half_kneel_front', 'shoulder_down', 'neck_turn'].map((id) => ({ id })) } }, { do: 'routine', routine: { ...BACK, id: 'r_long0001', name: '점심 먹고 나서 하는 목과 어깨 풀기', color: 3 } }, rule({ time: '19:30' }), rule({ id: 'p_long0001', routine: 'r_long0001', cue: '점심 먹고 자리에 돌아와서 바로' }), rule({ id: 'p_auto0001', routine: 'auto' }), rule({ id: 'p_auto0002', routine: 'auto', time: '07:00' }));
      const p = await app.page({ sim: false }), found = new Set();
      for (const route of ['#/', '#/plan', `#/plan?day=${addDays(today(), 2)}`, '#/plan?routine=r_long0001', '#/plan?routine=auto']) { await p.open(route); await p.waitFor(`document.querySelector('#view h1')`); await wait(900); if (route === '#/plan') { await p.size(1040, 700); assert.equal(await p.eval(`(() => { const s = document.querySelector('.cal-side'); return s.scrollWidth - s.clientWidth; })()`), 0, 'the day fits beside the month'); await p.size(1512, 860); } for (const x of await p.eval(FITS)) if (x.startsWith('outside')) found.add(`${route}: ${x}`); await everySize(app, p, route.replace(/\d{4}-\d\d-\d\d/, 'later'), found); }
      try { app.clean(); } catch (e) { found.add(e.message); } nothing(found);
    }),
  };
};
