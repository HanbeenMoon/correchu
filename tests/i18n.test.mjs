// Every Korean text in the source needs English. This file collects the texts itself, so a new sentence fails here until
// shared/en.mjs has it. Texts reach t() through variables too (exercise names, rules, server errors), and following those
// by hand would miss some, so every Korean literal counts unless SKIP names it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import EN from '../shared/en.mjs';
import { setLang, t } from '../shared/i18n.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const KOREAN = /[가-힣]/;
const DIRS = ['app', 'phone', 'server', 'shared', 'web/js'];

/** Every string and template of a module: { kind: 't' | 'template' | 'string', key, line, before }. Comments and regular expressions are left out. */
function literals(source) {
  const out = [];
  let i = 0, before = '';
  const lineAt = (at) => source.slice(0, at).split('\n').length;
  const cooked = (raw) => raw.replace(/\\(u\{([0-9a-f]+)\}|u([0-9a-f]{4})|x([0-9a-f]{2})|\n|[\s\S])/gi, (m, c, a, b, x) =>
    a || b || x ? String.fromCodePoint(parseInt(a ?? b ?? x, 16)) : c === 'n' ? '\n' : c === 't' ? '\t' : c === '\n' ? '' : c);
  // A slash starts a regular expression after an operator, an opening bracket or a keyword, and divides after a value.
  const regexNext = () => /(^|[=(,:;!&|?{}[\]+\-*%<>~^]|\b(return|typeof|case|in|of|do|else|void|await|yield))\s*$/.test(before) && !/[\])]\s*$/.test(before);

  function template() {
    const at = i++, tag = /(^|[^\w$.])t$/.test(before), start = before;
    let key = '', n = 0;
    while (source[i] !== '`') {
      if (source[i] === '\\') { const raw = source.slice(i).match(/^\\(u\{[^}]*\}|u.{4}|x..|[\s\S])/)[0]; key += cooked(raw); i += raw.length; }
      else if (source.startsWith('${', i)) { key += `{${n++}}`; i += 2; before = '('; code('}'); i++; }
      else key += source[i++];
    }
    i++; before = start + '"';
    out.push({ kind: tag ? 't' : 'template', key, line: lineAt(at), before: start });
  }
  function code(end) {
    for (let depth = 0; i < source.length;) {
      const c = source[i];
      if (c === end && depth === 0) return;
      if (source.startsWith('//', i)) { i = source.indexOf('\n', i); if (i < 0) i = source.length; }
      else if (source.startsWith('/*', i)) i = source.indexOf('*/', i) + 2;
      else if (c === '`') template();
      else if (c === '"' || c === "'") {
        const at = i++;
        while (source[i] !== c) i += source[i] === '\\' ? 2 : 1;
        out.push({ kind: 'string', key: cooked(source.slice(at + 1, i++)), line: lineAt(at), before });
        before += '"';
      } else if (c === '/' && regexNext()) {
        for (let set = false; source[++i] !== '/' || set;) { if (source[i] === '\\') i++; else if (source[i] === '[') set = true; else if (source[i] === ']') set = false; }
        i++; before += '"';
      } else { if (c === '{') depth++; else if (c === '}') depth--; before = (before + c).slice(-90); i++; }
    }
  }
  code(null);
  return out;
}

const sources = () => DIRS.flatMap((dir) => fs.readdirSync(path.join(root, dir), { recursive: true }).map((f) => path.join(dir, f)))
  .filter((f) => /\.m?js$/.test(f) && !/^shared\/en(\.mjs$|\/)/.test(f)).sort();

/** The declaration a line belongs to, so that whole functions can be named below. */
const owner = (source, line) => source.split('\n').slice(0, line).findLast((l) => /^(export )?(async )?(const|function) /.test(l))?.match(/(?:const|function) (\w+)/)?.[1] ?? '';

/** Korean that is never looked up in the table, and why. */
const SKIP = [
  ['a range that body.js words itself', (x) => x.file === 'shared/measure.mjs' && x.owner === 'byHandProblem' && x.kind === 'template'],
  ['counting aloud in Korean', (x) => x.file === 'shared/heel.mjs' && x.owner === 'TENS'],
  ['only said when the language is Korean', (x) => /getLang\(\) === " \? $/.test(x.before) || (x.file === 'web/js/lib.js' && ['WEEK', 'dayLabel'].includes(x.owner))],
  ['particles', (x) => /josa\((?:[^()]|\([^()]*\))*$/.test(x.before)],
  ['the language names itself', (x) => x.key === '한국어 / English'],
  ['videos keep the title of their source', (x) => x.file === 'shared/videos.mjs' && /(title|channel): $/.test(x.before)],
  ['the model talks Korean only', (x) => x.file.startsWith('server/talk/') && x.kind !== 't'],
  ['the password between page and server', (x) => /confirm(:| ===) $/.test(x.before)],
  ['the terminal', (x) => x.file === 'server/server.mjs'],
];
/** Templates that are put together before t() sees them: every sentence they can become. */
const COMPOSED = { '{0} 발': ['오른쪽 발', '왼쪽 발'], '{0} 발로만 서세요': ['오른쪽 발로만 서세요', '왼쪽 발로만 서세요'] };

function found() {
  return sources().flatMap((file) => {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    return literals(source).filter((x) => KOREAN.test(x.key)).map((x) => ({ file, owner: owner(source, x.line), ...x }));
  }).filter((x) => !SKIP.some(([, test]) => test(x)))
    .flatMap((x) => (x.kind === 'template' && COMPOSED[x.key] ? COMPOSED[x.key].map((key) => ({ ...x, kind: 'string', key })) : [x]));
}
const where = (x) => `${x.file}:${x.line}  ${x.key}`;
const slots = (text) => [...new Set(text.match(/\{\d\}/g) ?? [])].sort().join();

test('the collector reads strings, nested templates and escapes, and leaves out comments and regular expressions', () => {
  const source = "// '주석'\nconst a = t`${n}번 ${b ? t`안` : '밖'}`, r = /['\"가]/g, c = x / 2; /* `가` */ say('그\\'날', `${a}날\\u00a0끝`);";
  assert.deepEqual(literals(source).filter((x) => KOREAN.test(x.key)).map((x) => [x.kind, x.key]), [['t', '안'], ['string', '밖'], ['t', '{0}번 {1}'], ['string', "그'날"], ['template', '{0}날\u00a0끝']]);
});

test('every Korean text has English', (context) => {
  const all = found(), used = new Set(all.map((x) => x.key));
  const missing = all.filter((x) => x.kind !== 'template' && !EN[x.key]), loose = all.filter((x) => x.kind === 'template');
  const unused = Object.keys(EN).filter((k) => KOREAN.test(k) && !used.has(k));
  if (unused.length) context.diagnostic(`English that nothing uses any more:\n${unused.join('\n')}`);
  assert.equal(missing.length, 0, `without English:\n${missing.map(where).join('\n')}`);
  assert.equal(loose.length, 0, `put together without t, so it stays Korean:\n${loose.map(where).join('\n')}`);
});

test('the English is English, keeps the values and says nothing the app must not say', () => {
  const used = new Set(found().map((x) => x.key)), never = /\b(correct(s|ed|ing|ion)? (your )?posture|therap\w*|rehab\w*|scolio\w*|pain relief|prescri\w*|patients?|abnormal|cure[sd]?)\b|!/i;
  for (const [key, text] of Object.entries(EN).filter(([k]) => used.has(k))) {
    assert.ok(text && !KOREAN.test(text), key);
    const lost = slots(key).split(',').filter((s) => s && !text.includes(s)), extra = slots(text).split(',').filter((s) => s && !key.includes(s));
    assert.deepEqual(extra, [], `${key}: a value that is not there`);
    // A particle after a value arrives empty in English and may be left out; it stands right behind the value before it.
    for (const s of lost) assert.match(key, new RegExp(`\\{\\d\\}\\${s.slice(0, 2)}\\}`), `${key}: ${s} is lost`);
    assert.doesNotMatch(text, never, key);
    if (/\b(diagnos|treat|normal)/i.test(text)) assert.match(text, /\b(not|n't|doesn't|isn't)\b/i, key);
    assert.doesNotMatch(text, /\b119\b/, key);
  }
});

test('one of something is said in the singular', () => {
  setLang('en', { '{0}회': '{0} reps', '{0}일 중 {1}일': '{1} of {0} days' });
  try {
    assert.equal(t`${1}회`, '1 rep'); assert.equal(t`${21}회`, '21 reps'); assert.equal(t`${'0.1'}회`, '0.1 reps'); assert.equal(t`${7}일 중 ${1}일`, '1 of 7 days');
  } finally { setLang('ko'); }
});
