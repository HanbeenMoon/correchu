// Cards: made from a visit, a month and a measurement, looked at, and given away. Tools: app.browser.mjs.
export default ({ FITS, KNOWN, assert, wait, today, addDays, scene, press, key, asks, words, seed, everySize, nothing, result }) => {
  const BACK = { id: 'r_back0001', name: '아침 몸풀기', color: 0, items: [{ id: 'bird_dog', sets: 1 }, { id: 'neck_turn' }] }, ME = { ...KNOWN, nick: '하늘', places: [{ id: 'pl_aaaaaaaaaa', name: '창가' }], place: 'pl_aaaaaaaaaa' };
  const act = (app, ...acts) => fetch(`${app.base}/api/book`, { method: 'POST', headers: { 'X-App': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ acts }) }).then((r) => assert.ok(r.ok, `book: ${r.status}`));
  /** Somebody who stood in front of the camera on some days, has a routine for every day, and has just done today's. */
  async function lived(app, { flags = [], pain = 2, days = [6, 5, 3, 2, 1, 0] } = {}) {
    await seed(app, { days }); await act(app, { do: 'routine', routine: BACK }, { do: 'rule', rule: { id: 'p_back0001', routine: BACK.id, start: addDays(today(), -6), until: null, every: 1, time: null, cue: '' } });
    const id = `seed-${today()}`, doc = await app.get(`/api/sessions/${id}`), done = (exerciseId, i) => ({ ...doc.exercises[0], id: `e0${i + 1}`, exerciseId, durationMs: 150000 }), exercises = BACK.items.map((x, i) => done(x.id, i));
    Object.assign(doc, { plan: { key: `p_back0001|${today()}`, routine: BACK.id, of: 2 }, env: { place: 'pl_aaaaaaaaaa' }, notes: '무릎이 시큰', exercises, events: flags.map((f, i) => ({ t: doc.startedAt + i, type: 'redflag', detail: f })) });
    doc.summary = { ...doc.summary, exercises: exercises.map((e) => ({ ...doc.summary.exercises[0], exerciseId: e.exerciseId, durationMs: e.durationMs })), pain, flags: flags.map((f) => `redflag:${f}`) }; await app.put(`/api/sessions/${id}`, doc); return id;
  }
  const label = (p) => p.eval(`document.querySelector('.card-frame canvas')?.getAttribute('aria-label')`), drawn = (p, more = 'true') => p.waitFor(`document.querySelector('.card-frame[data-drawn]') && (() => { const label = document.querySelector('.card-frame canvas').getAttribute('aria-label'); return ${more}; })()`, { label: `the card: ${more}`, timeout: 25000 });
  const parts = (p) => p.eval(`Object.fromEntries([...document.querySelectorAll('.card-parts [role=switch]')].map((b) => [b.getAttribute('aria-label'), b.getAttribute('aria-checked') === 'true']))`), saying = (p) => p.eval(`document.querySelector('.card-says').textContent`);
  const PRIVATE = /하늘|창가|아침 몸풀기|네발|고개|월|요일|cm|시큰|불편/;
  /** Keeps what would be downloaded or copied, and reads the size out of the file itself. */
  const CATCH = `(() => { const make = URL.createObjectURL; globalThis.__files = []; URL.createObjectURL = (b) => { if (b.type === 'image/png') __files.push({ blob: b }); return make.call(URL, b); }; HTMLAnchorElement.prototype.click = function () { __files.at(-1).name = this.download; };
    globalThis.__copied = []; Object.defineProperty(navigator, 'clipboard', { value: { write: async ([item]) => { if (globalThis.__shut) throw new DOMException('no', 'NotAllowedError'); __copied.push({ types: item.types, blob: await item.getType('image/png') }); } } });
    globalThis.__sizeOf = async (blob) => { const v = new DataView(await blob.arrayBuffer()); return [v.getUint32(0) === 0x89504e47, v.getUint32(16), v.getUint32(20)]; }; })()`;
  const inside = `(() => { const d = document.querySelector('dialog[open]'), b = d.getBoundingClientRect(), out = []; if (b.top < 0 || b.left < 0 || b.bottom > innerHeight || b.right > innerWidth) out.push('the dialog does not fit: ' + [b.left, b.top, b.right, b.bottom].map(Math.round)); if (d.scrollHeight > d.clientHeight + 1 || d.scrollWidth > d.clientWidth + 1) out.push('the dialog scrolls: ' + [d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight]);
    const all = [...d.querySelectorAll('button,h2,p,canvas,label')].filter((x) => x.getBoundingClientRect().width); for (const x of all) { const r = x.getBoundingClientRect(); if (r.left < b.left || r.right > b.right || r.bottom > b.bottom || r.top < b.top) out.push('outside the dialog: ' + x.outerHTML.slice(0, 80)); if (x.scrollWidth > x.clientWidth + 1 && x.matches('button:not(.switch)')) out.push('words cut off: ' + x.outerHTML.slice(0, 80)); }
    return out; })()`;

  return {
    /** From a finished visit to the file: nothing private is on the card until it is switched on, and none of it is still on the next time. */
    share_visit: scene({ config: ME }, async (app) => {
      const id = await lived(app), p = await app.page({ sim: false, script: CATCH }); await p.open(`#/result/${id}`); await result(p); await press(p, '카드'); await asks(p, '카드 만들기'); await drawn(p); await app.shot(p, 'share-visit');
      assert.deepEqual(await parts(p), { '시간과 동작 수': true, 날짜: false, '루틴 이름': false, '동작 이름': false, '장소 이름': false, 별명: false }); assert.equal(await label(p), '오늘 루틴을 마쳤어요, 5분, 동작 2가지, 코렉추'); assert.doesNotMatch(await label(p), PRIVATE);
      await press(p, '저장'); await p.waitFor(`__files[0]?.name`); assert.equal(await p.eval('__files[0].name'), 'correchu-card.png'); assert.deepEqual(await p.eval('__sizeOf(__files[0].blob)'), [true, 1080, 1350]); assert.equal(await saying(p), '저장했어요');
      await press(p, '별명'); await press(p, '동작 이름'); await press(p, '날짜'); await press(p, '장소 이름'); await press(p, '루틴 이름'); await drawn(p, `['하늘', '네발로', '요일', '창가', '아침 몸풀기'].every((x) => label.includes(x))`); await app.shot(p, 'share-visit-all');
      await press(p, '스토리'); await press(p, '어두운 바탕'); await press(p, '저장'); await p.waitFor(`__files[1]?.name`); assert.deepEqual(await p.eval('__sizeOf(__files[1].blob)'), [true, 1080, 1920], 'who is quicker than the drawing still gets what was chosen'); await app.shot(p, 'share-visit-story');
      await press(p, '복사'); await p.waitFor(`/복사했어요/.test(document.querySelector('.card-says').textContent)`); assert.deepEqual(await p.eval('__sizeOf(__copied[0].blob)'), [true, 1080, 1920]); await p.eval('globalThis.__shut = true'); await press(p, '복사'); await p.waitFor(`document.querySelector('.card-says').textContent === '복사하지 못했어요'`);
      const was = await p.eval(`document.querySelector('.card-frame canvas').toDataURL().length`); await press(p, '다른 그림'); await p.waitFor(`document.querySelector('.card-frame canvas').toDataURL().length !== ${was}`, { label: 'another picture' });
      // the same visit was measured as well
      await press(p, '선 모습'); await drawn(p, `label.startsWith('오늘 선 모습을 재 봤어요')`); assert.deepEqual(await parts(p), { '몇 번째 기록': true, 날짜: false, '잰 값': false, '장소 이름': false, 별명: false }); assert.doesNotMatch(await label(p), PRIVATE); await app.shot(p, 'share-visit-measured');
      await press(p, '닫기'); await p.waitFor(`!document.querySelector('dialog')`); await press(p, '카드'); await drawn(p); assert.equal(await label(p), '오늘 루틴을 마쳤어요, 5분, 동작 2가지, 코렉추', 'a new card begins with nothing private'); assert.equal(await p.eval(`document.querySelector('.card-frame').dataset.size`), 'story', 'the size stays until the window closes');
      assert.equal(await p.eval(`[...document.querySelectorAll('.card-give .btn')].map((b) => b.textContent).join()`), '저장,복사', 'no share button where there is no share menu'); app.clean();
    }),
    /** A visit that hurt or ended with a warning sign is nothing to show around. */
    share_not: scene({ config: ME }, async (app) => {
      const p = await app.page({ sim: false }), there = () => p.eval(`Boolean(document.querySelector('.card-open'))`);
      for (const how of [{ pain: 8, days: [0] }, { flags: ['night'], days: [0] }]) { const id = await lived(app, how); await p.open(`#/result/${id}`); await result(p); assert.equal(await there(), false, JSON.stringify(how)); }
      app.clean();
    }),
    /** The month and the body page, and the share menu of the Mac with a stand-in. */
    share_month_body: scene({ config: ME }, async (app) => {
      await lived(app); const p = await app.page({ sim: false, script: `globalThis.__shared = []; globalThis.__give = true; globalThis.shell = { platform: 'darwin', saveCard: async (b) => { __shared.push(['save', b]); return __give; }, shareCard: async (b) => { __shared.push(['share', b]); return true; } };` });
      await p.open('#/plan'); await p.waitFor(`document.querySelector('.cal-day')`); await press(p, '카드'); await drawn(p); await app.shot(p, 'share-month'); assert.match(await label(p), /일 동안 운동했어요, 한 날: [\d, ]+/); assert.doesNotMatch(await label(p), /하늘|아침 몸풀기/);
      await press(p, '공유'); await p.waitFor(`__shared.length === 1`); assert.deepEqual(await p.eval(`__shared.map(([way, b]) => [way, b instanceof Uint8Array, b[1]])`), [['share', true, 0x50]]); assert.equal(await saying(p), '', 'the menu speaks for itself');
      await press(p, '저장'); await p.waitFor(`document.querySelector('.card-says').textContent === '저장했어요'`); await p.eval(`globalThis.__give = false`); await press(p, '저장'); await p.waitFor(`__shared.length === 3`); await wait(100); assert.equal(await saying(p), '', 'who gave up saving is told nothing');
      await key(p, 'Escape'); await p.waitFor(`!document.querySelector('dialog')`); await press(p, '지난달'); await press(p, '지난달'); assert.equal(await p.eval(`document.querySelector('.card-open').hidden`), true, 'nothing was done in that month');
      await p.open('#/body'); await p.waitFor(`document.querySelector('.body-number strong')`); await press(p, '카드'); await drawn(p); assert.match(await label(p), /^오늘 선 모습을 재 봤어요, 6번째 기록, 코렉추$/); await press(p, '잰 값'); await drawn(p, `/머리 \\d.*cm.*수직선에서 떨어진 거리예요/.test(label)`); await app.shot(p, 'share-body'); app.clean();
    }),
    /** Without a pointer. */
    share_keys: scene({ config: ME }, async (app) => {
      const id = await lived(app), p = await app.page({ sim: false, script: CATCH }); await p.open(`#/result/${id}`); await result(p); await p.waitFor(`document.querySelector('.card-open')`); await p.eval(`document.querySelector('.card-open').focus()`); await key(p, 'Enter'); await asks(p, '카드 만들기'); await drawn(p);
      const at = () => p.eval(`(() => { const x = document.activeElement; return x.getAttribute('aria-label') || x.textContent; })()`); assert.equal(await at(), '저장'); const met = [];
      for (let i = 0; i < 20 && (await at()) !== '별명'; i++) { met.push(await at()); await key(p, 'Tab'); } assert.equal(await at(), '별명', met.join(' > ')); for (const x of ['복사', '닫기', '운동', '게시물', '스토리', '색 바탕', '날짜']) assert.ok(met.includes(x), `${x}: ${met.join(' > ')}`);
      await key(p, ' '); await drawn(p, `label.includes('하늘')`); assert.equal((await parts(p)).별명, true); await key(p, 'Escape'); await p.waitFor(`!document.querySelector('dialog')`); assert.equal(await at(), '카드', 'back to where it was opened'); app.clean();
    }),
    /** Both looks, both languages, the default and the smallest window; and a computer that cannot draw the figure. */
    share_looks: scene({ config: { ...ME, look: null } }, async (app) => {
      const id = await lived(app), found = new Set();
      for (const lang of ['ko', 'en']) {
        await app.put('/api/config', { lang }); const p = await app.page({ sim: false }), card = lang === 'ko' ? '카드' : 'Card';
        for (const [name, route] of [['result', `#/result/${id}`], ['calendar', '#/plan'], ['body', '#/body']]) {
          await p.open(route); await p.waitFor(`document.querySelector('.card-open:not([hidden])')`); await wait(1200); await everySize(app, p, `share ${name} page ${lang}`, found); await press(p, card); await drawn(p); await wait(350); await everySize(app, p, `share ${name} ${lang}`, found, inside);
          if (lang === 'en') assert.doesNotMatch(await words(p), /[가-힣]/); await key(p, 'Escape');
        }
        await p.close();
      }
      // the longest month of the calendar's title, with the button that leads back to today
      const y = Number(today().slice(0, 4)) - (today().slice(5) < '09-10' ? 1 : 0), old = `${y}-09-08`; await seed(app, { days: [Math.round((Date.parse(today()) - Date.parse(old)) / 86400000)] }); const q = await app.page({ sim: false });
      for (const [w, h] of [[1280, 820], [1241, 800], [1040, 700]]) { await q.size(w, h); await q.open(`#/plan?day=${old}`); await q.waitFor(`document.querySelector('.card-open:not([hidden])') && !document.querySelector('.cal-now').hidden`); await wait(700); await app.shot(q, `share-september-${w}`); assert.ok(await q.eval(`(() => { const all = [...document.querySelector('.cal-head').children].map((x) => x.getBoundingClientRect()), b = document.querySelector('.cal-main').getBoundingClientRect(); return all.every((x, i) => (!i || x.left >= all[i - 1].right) && x.right <= b.right); })()`), `the head of the calendar at ${w}`); }
      const p = await app.page({ sim: false, script: `for (const C of [HTMLCanvasElement, globalThis.OffscreenCanvas]) { const real = C.prototype.getContext; C.prototype.getContext = function (type, ...a) { return type.startsWith('webgl') ? null : real.call(this, type, ...a); }; }` });
      await p.open(`#/result/${id}`); await press(p, 'Card'); await p.waitFor(`document.querySelector('.card-frame p').textContent === 'This computer cannot draw the picture'`); assert.equal(await p.eval(`document.querySelectorAll('.card-give .btn:not(:disabled)').length`), 0); await app.shot(p, 'share-no-figure'); nothing(found);
    }),
  };
};
