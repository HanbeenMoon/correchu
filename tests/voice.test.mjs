// The app's own voice: everything the coach can say has a recording in both languages, and nothing else is shipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import EN from '../shared/en.mjs';
import { LANGS, setLang } from '../shared/i18n.mjs';
import { cut, keyOf, spoken } from '../shared/spoken.mjs';
import { createAudio } from '../web/js/audio.js';

const at = (path) => new URL(`../${path}`, import.meta.url), HOW = 'record them with tools/voice/make.py';
const pack = async (lang) => ({ index: JSON.parse(await readFile(at(`web/voice/${lang}.json`), 'utf8')), data: await readFile(at(`web/voice/${lang}.bin`)) });
const listed = (lang) => { setLang(lang, EN); try { return spoken(); } finally { setLang('ko'); } };

/** The Korean texts in a piece of code. What is filled in becomes a slot. */
const texts = (code) => [...code.matchAll(/'((?:[^'\\\n]|\\.)*)'|t`((?:[^`$]|\$\{[^{}]*\})*)`/g)].map(([, a, b]) => (a ?? b).replace(/\$\{[^{}]*\}/g, '{}')).filter((x) => /[가-힣]/.test(x));
/** The code between the brackets that open at `from`. */
function bracket(code, from) {
  for (let i = from, depth = 0; i < code.length; i++) { if ('([{'.includes(code[i])) depth++; else if (')]}'.includes(code[i]) && !--depth) return code.slice(from, i + 1); }
  throw new Error('no end');
}
/** Tables and functions whose words reach say() through a variable. */
const NAMED = {
  'web/js/capture.js': ['export const DIR_TEXT = {', 'export function gateHint(frame) {'], 'web/js/camera.js': ['export const lightHint = ({ mean, uneven }) => ('],
  'web/js/coach.js': ['const HOLD = Object.freeze(', 'const OVER = {', 'const SIDE_NAME = {'], 'web/js/placing.js': ['const CHECKS = ['],
};
/** The same for words handed over in a line of code. */
const PASSED = /\b(?:lost|word)\(.*|WATCH_TEXT = t`[^`]*`|let help = .*?title: t`[^`]*`.*?title: t`[^`]*`|\b(?:say|ready): .*?'[^']*[가-힣][^']*'/g;
/** Shown beside the words that are said, or in the same brackets, but never said themselves. */
const SHOWN = ['다음 세트에서 자세를 새로 잡을게요', '화면 안에 서면 다시 볼게요', '폰 화면이 켜져 있는지 봐 주세요', '다음에는 더 작고 편하게 하세요', '온몸', '거리', '밝기', '오른손 들기', '이', '가'];

test('a text is cut into the pieces that are recorded, or not at all', () => {
  const has = (key) => ['쉬세요', '다음은 왼쪽', '손은 멀리, 숨은 등으로', '머리', '팔이 안 보여요'].includes(key), keys = (text) => cut(text, has)?.map((p) => p.key + (p.more ? ',' : '')) ?? null;
  assert.deepEqual(keys('쉬세요. 다음은 왼쪽.'), ['쉬세요', '다음은 왼쪽']);
  assert.deepEqual(keys('손은 멀리, 숨은 등으로.'), ['손은 멀리, 숨은 등으로'], 'a sentence with a comma stays whole');
  assert.deepEqual(keys('머리, 팔이 안 보여요'), ['머리,', '팔이 안 보여요'], 'a list is put together');
  assert.equal(keys('쉬세요. 다음은 어깨.'), null);
});

test('every sentence the code says itself is on the list', async () => {
  const list = [...listed('ko').keys()], fits = (text) => { const re = new RegExp(`^${text.split('{}').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`); return list.some((key) => re.test(key)); };
  const views = (await readdir(at('web/js/views'))).map((f) => `web/js/views/${f}`), files = [...(await readdir(at('web/js'))).filter((f) => f.endsWith('.js')).map((f) => `web/js/${f}`), ...views], missing = [];
  let calls = 0;
  for (const file of files) {
    const code = await readFile(at(file), 'utf8'), parts = [...code.matchAll(/audio\.say(?=\()/g)].map((m) => bracket(code, m.index + m[0].length)); calls += parts.length;
    for (const name of NAMED[file] ?? []) { const i = code.indexOf(name); assert.ok(i >= 0, `${file}: ${name}`); parts.push(bracket(code, i + name.search(/[([{][^([{]*$/))); }
    if (parts.length) parts.push(...code.match(PASSED) ?? []);
    for (const text of parts.flatMap(texts)) if (!SHOWN.includes(text)) for (const s of text.split(/(?<=[.?!])\s+/)) if (/[가-힣]/.test(s) && !fits(keyOf(s))) missing.push(`${file}: ${s}`);
  }
  assert.ok(calls > 40, `${calls} calls found`); assert.deepEqual(missing, []);
});

test('no sentence on the list has gone from the code', async () => {
  const source = await readFile(at('shared/spoken.mjs'), 'utf8'), lines = texts(bracket(source, source.indexOf('const LINES = [') + 14)); let code = '';
  for (const f of await readdir(at('web/js'), { recursive: true })) if (f.endsWith('.js')) code += await readFile(at(`web/js/${f}`), 'utf8');
  assert.ok(lines.length > 60); assert.deepEqual(lines.filter((x) => !code.includes(x) && !/^(오른|왼)쪽 발로만 서세요$/.test(x)), []); // these two are put together from the side
});

for (const lang of LANGS) test(`every sentence has a recording and every recording a sentence: ${lang}`, async () => {
  const { index, data } = await pack(lang), want = [...listed(lang).keys()], have = Object.keys(index.clips);
  assert.deepEqual(want.filter((k) => !have.includes(k)), [], `without a recording; ${HOW}`); assert.deepEqual(have.filter((k) => !want.includes(k)), [], `said nowhere; ${HOW}`);
  assert.deepEqual(Object.keys(index).sort(), ['clips', 'lang', 'voice']); assert.equal(index.lang, lang); assert.ok(data.length < 6e6, `${data.length} bytes`);
  // Each clip is an Ogg file of its own, and together they are the whole pack.
  const ranges = [...new Set(Object.values(index.clips).map(([from, size]) => `${from}:${size}`))].map((x) => x.split(':').map(Number)).sort((a, b) => a[0] - b[0]); let end = 0;
  for (const [from, size] of ranges) { assert.equal(from, end); assert.equal(data.toString('latin1', from, from + 4), 'OggS'); assert.ok(data.subarray(from, from + 80).includes('OpusHead')); end = from + size; }
  assert.equal(end, data.length);
});

/** A page with a pack of three clips of 50 ms, a sound card and a computer's voice that note what they are given. */
async function room({ config, broken = false } = {}) {
  const heard = [], system = [], node = () => ({ connect: (to) => to, disconnect() {}, stop() {}, gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} } });
  class AudioContext { state = 'running'; destination = {}; get currentTime() { return performance.now() / 1000; } createGain() { return node(); } async decodeAudioData(data) { return { name: new TextDecoder().decode(data), duration: 0.05 }; } createBufferSource() { return { ...node(), start(at) { heard.push([this.buffer.name, at]); } }; } }
  const synth = { getVoices: () => [{ name: 'Yuna', lang: 'ko-KR', localService: true }], cancel() {}, speak(u) { system.push(u.text); setTimeout(() => u.onend(), 5); } };
  const saved = [globalThis.window, globalThis.fetch, globalThis.SpeechSynthesisUtterance];
  globalThis.window = { AudioContext, speechSynthesis: synth }; globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  globalThis.fetch = async (url) => (broken ? new Response(null, { status: 404 }) : url.endsWith('json') ? Response.json({ clips: { 쉬세요: [0, 1], '다음은 왼쪽': [1, 1], 하나: [2, 1] } }) : new Response('abc'));
  const audio = createAudio({ config }); await audio.unlock();
  return { audio, heard, system, close() { [globalThis.window, globalThis.fetch, globalThis.SpeechSynthesisUtterance] = saved; } };
}

test('recordings follow each other with a short breath, and what waits comes after them', async () => {
  const r = await room();
  try {
    const first = r.audio.say('쉬세요. 다음은 왼쪽.'), second = r.audio.say('하나'); assert.equal(r.audio.speaking(), true); assert.equal(await first, true); assert.equal(await second, true);
    assert.deepEqual(r.heard.map(([name]) => name).join(''), 'abc'); const [a, b, c] = r.heard.map(([, at]) => at), gap = b - a - 0.05;
    assert.ok(gap > 0.1 && gap < 0.4, `${gap} s between the sentences`); assert.ok(c >= b + 0.05); assert.deepEqual(r.system, []); assert.equal(r.audio.speaking(), false);
  } finally { r.close(); }
});

test('an interruption drops what is said and what waits', async () => {
  const r = await room();
  try {
    const old = [r.audio.say('쉬세요. 다음은 왼쪽.'), r.audio.say('다음은 왼쪽')]; await new Promise((f) => setTimeout(f, 30)); const now = r.audio.say('하나', { interrupt: true });
    assert.deepEqual(await Promise.all([...old, now]), [true, true, true]); assert.equal(r.heard.map(([name]) => name).join(''), 'abc', 'the one that waited is never heard');
    const hushed = r.audio.say('하나'); r.audio.hush(); assert.equal(await hushed, true); assert.equal(r.heard.length, 3); r.audio.muted = true; assert.equal(await r.audio.say('하나'), false);
  } finally { r.close(); }
});

test("the computer's voice speaks when a piece is missing, when it was chosen, and when the recordings cannot be read", async () => {
  for (const [options, text, voice] of [[{}, '쉬세요. 다음은 어깨.', ''], [{ config: { voice: 'Yuna' } }, '쉬세요', 'Yuna'], [{ broken: true }, '쉬세요', 'Yuna'], [{ config: { voice: 'gone' } }, '하나', '']]) {
    const r = await room(options);
    try { assert.equal(await r.audio.say(text), true); assert.deepEqual(r.system, text === '하나' ? [] : [text]); assert.equal(r.audio.voice, voice); assert.equal(r.audio.hasVoice, true); } finally { r.close(); }
  }
});
