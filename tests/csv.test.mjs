import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exerciseRows, metricsRows, reactionRows, scoreRows, toCsv } from '../shared/csv.mjs';

test('CSV handles BOM, CRLF, quoting and formula prefixes', () => {
  assert.equal(toCsv(['a', 'b', 'c', 'd'], [['줄,바꿈\n"인용"', '=1+2', -2, ' @text']]),
    '\uFEFFa,b,c,d\r\n"줄,바꿈\n""인용""",\'=1+2,-2,\' @text\r\n');
  assert.equal(toCsv(['a', 'b', 'c'], [{ a: '+2.0', b: '-3e2', c: '-cmd' }]),
    '\uFEFFa,b,c\r\n+2.0,-3e2,\'-cmd\r\n');
});

test('CSV rows preserve capture detail, registry metadata, scores and reaction fields', () => {
  const [row] = metricsRows([{ id: 'a', date: '2026-12-22', captures: [{
    id: 'cap', phase: 'pre', quality: { level: 'low' }, metrics: { shoulder_tilt: { v: -2, sd: 0.3, n: 8 } },
  }] }]);
  assert.equal(row.label, '어깨 기울기');
  assert.equal(row.tier, 'A');
  assert.equal(row.capture_id, 'cap');
  assert.equal(row.quality, 'low');
  assert.equal(row.value, -2);
  assert.equal(scoreRows([{ summary: { scores: { pre: { pain: 3 } } } }])[0].value, 3);
  assert.equal(exerciseRows([{ exercises: [{ durationMs: 2300, cues: [{}, {}] }] }])[0].cues, 2);
  assert.equal(exerciseRows([{ exercises: [{ durationMs: 2300 }] }])[0].duration_s, 2.3);
  assert.equal(exerciseRows([{ exercises: [{ rules: [{ id: 'pelvis_drop', side: 'L', usual: 7.5 }, { id: 'trunk_lean', side: 'L', usual: null }] }] }])[0].usual, 'pelvis_drop:L=7.5'); assert.equal(exerciseRows([{ summary: { exercises: [{ usual: { knee_r: 3 } }] } }])[0].usual, 'knee_r=3');
  assert.equal(reactionRows([{ extra: false }])[0].extra, false);
});

test('a value that was measured again stays in the table, marked as replaced', () => {
  const cap = (id, v) => ({ id, stepId: 'squat', phase: 'pre', repeat: 1, source: 'main', quality: { level: 'ok' }, metrics: { sq_depth: { v, q: 'ok' } } });
  assert.deepEqual(metricsRows([{ id: 'a', date: '2026-12-22', captures: [cap('c01', 30), cap('c02', 24)] }]).map((row) => [row.capture_id, row.quality]), [['c01', 'replaced'], ['c02', 'ok']]);
});
