// The name a movement starts with: what is left of the title of a video, or of the name of a file, when everything that is no name is gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, placeFigure } from '../web/js/film.js';
import { MOST } from '../shared/book.mjs';
import { PLACES } from '../shared/exercises.mjs';

test('a title keeps what names the movement', () => {
  for (const [title, name] of [
    ['고양이 자세 | 아침 10분 | 어떤 채널', '고양이 자세'], ['어깨 풀기 #shorts #운동', '어깨 풀기'], ['🔥 10 MIN Morning Stretch 🔥', '10 MIN Morning Stretch'], ['[4K] Hip opener (no talking)', 'Hip opener'],
    ['Push-up for beginners', 'Push-up for beginners'], ['  two\n lines\u0007 ', 'two lines'], ['#shorts', ''], ['', ''], [null, ''],
  ]) assert.equal(cleanName(title), name, String(title));
});

test('a file name loses its ending and its underlines, and a number from a camera is no name', () => {
  for (const [file, name] of [['hip_opener-left.mp4', 'hip opener left'], ['벽 밀기.mov', '벽 밀기'], ['IMG_1234.MOV', ''], ['VID_20261224_101112.mp4', ''], ['KakaoTalk_20261224_101112345.mp4', ''], ['Screen Recording 2026-12-24 at 10.11.12.mov', ''], ['화면 기록 2026-12-24 오전 10.11.12.mov', ''], ['영상 (2).mp4', ''], ['plank 60.webm', 'plank 60']]) assert.equal(cleanName(file, { file: true }), name, file);
});

test('a long title ends at a word, and never in the middle of a character', () => {
  const s = cleanName('A slow and careful stretch for the whole back that everybody can do'); assert.equal(s, 'A slow and careful stretch for the whole'); assert.ok(s.length <= MOST.name);
  const wide = cleanName('𝒜'.repeat(60)); assert.ok(wide.length <= MOST.name && wide.isWellFormed());
  assert.equal(cleanName('가'.repeat(60)).length, MOST.name);
});

test('every place has a still figure of its own', () => { for (const p of Object.keys(PLACES)) { const f = placeFigure(p); assert.equal(f.steps.length, 1, p); assert.ok(f.poses[f.steps[0].to], p); assert.equal(f.focus.length, 0); } });
