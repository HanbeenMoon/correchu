// The app is an exercise companion, not a medical product: no text a person can read uses the words of medicine (SCREENS.md "Words",
// notes on rules "Words"), unless the whole sentence is listed in words-allow.json with why it may.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { VIDEOS } from '../shared/videos.mjs';

const at = (path) => new URL(`../${path}`, import.meta.url);
const FORBIDDEN = new RegExp([
  '교정', '치료', '재활', '진단', '검진', '측만', '통증 ?완화', '처방', '환자', '정상', '척추 ?각도', '질환 ?예방',
  '\\bcobb\\b', '\\bcorrect(s|ed|ing|ion|ions|ive|ly)?\\b', '\\btreat(s|ed|ing|ment|ments)?\\b', '\\btherap\\w+', '\\brehab\\w*', '\\bdiagnos\\w+',
  '\\bscreening\\b', '\\bscolio\\w+', '\\bspinal angle', '\\bpain[ -]relief', '\\brelie(f|ves?|ving) (of )?pain', '\\binjury prevention', '\\bpatients?\\b',
  '\\bprescri\\w+', '\\bmedical[- ]grade', '\\bclinically\\b', '\\b(ab)?normal(ly|i[sz]e[ds]?)?\\b',
].join('|'), 'i');
const REASONS = ['denial', 'doctor', 'name', 'source'];

const sentences = (text) => text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => FORBIDDEN.test(s));
const files = async (dir, pattern) => (await readdir(at(dir), { recursive: true })).filter((f) => pattern.test(f)).map((f) => `${dir}/${f}`).sort();

/** [sentence, file] of everything a person can read that uses one of the words. */
async function hits() {
  const out = [], add = (file, text) => out.push(...sentences(text).map((s) => [s, file]));
  // Code: what stands between quotes and has Korean in it can reach the screen through t(). Comments are left out.
  for (const file of [...await files('web/js', /\.js$/), ...await files('phone', /\.m?js$/), ...await files('shared', /\.mjs$/)]) {
    if (/^shared\/en\b/.test(file) || file === 'shared/videos.mjs') continue;
    const code = (await readFile(at(file), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}(),])\/\/.*$/gm, '$1');
    for (const part of code.split(/['"`\n]|\$\{/)) if (/[가-힣]/.test(part)) add(file, part);
  }
  // The English of those sentences.
  for (const file of ['shared/en.mjs', ...await files('shared/en', /\.mjs$/)]) for (const value of Object.values((await import(at(file))).default)) add(file, value);
  // Videos: what is shown of them, Korean or not.
  for (const v of Object.values(VIDEOS).flat()) for (const text of [v.title, v.channel, v.by, v.note ?? '']) add('shared/videos.mjs', text);
  // Pages and documents: text and the attributes that are read out or shown, without tags and addresses.
  const pages = [...(await readdir(at('.'))).filter((f) => /^README.*\.md$/.test(f)), ...await files('site', /\.(html|js)$/), ...await files('docs', /\.(md|mjs)$/),
    ...await files('.github', /\.(md|ya?ml)$/), ...await files('phone', /\.(html|webmanifest)$/), 'web/index.html'];
  for (const file of pages) {
    const text = (await readFile(at(file), 'utf8')).replace(/<[^<>]*?\b(?:content|alt|title|aria-label)="([^"]*)"[^<>]*>/g, '\n$1\n').replace(/<\/?[a-z!][^<>]*>/gi, '\n').replace(/https?:\/\/[^\s)"']+/g, '');
    for (const line of text.split('\n')) add(file, line);
  }
  return out;
}

const found = await hits(), allow = JSON.parse(await readFile(at('tests/words-allow.json'), 'utf8'));

test('no text a person can read uses the words of medicine, except the sentences allowed one by one', () => {
  const bad = found.filter(([s, file]) => !(s in allow) || (allow[s] === 'name' && file !== 'shared/videos.mjs'));
  assert.deepEqual([...new Set(bad.map(([s, file]) => `${file}: ${s}`))], []);
});

test('every allowed sentence has one of the four reasons and is still there', () => {
  const there = new Set(found.map(([s]) => s));
  for (const [sentence, reason] of Object.entries(allow)) { assert.ok(REASONS.includes(reason), `${reason}: ${sentence}`); assert.ok(there.has(sentence), `no longer exists: ${sentence}`); }
});
