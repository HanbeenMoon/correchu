import test from 'node:test';
import assert from 'node:assert/strict';
import { createHealthReader, readHealth, checkHealth, mergeHealth } from '../shared/health.mjs';
import { openHealthZip } from '../web/js/zip.js';
import { zip } from './fixtures/zip.mjs';

const at = (day, time = '12:00:00', zone = '+0900') => `2026-12-${day} ${time} ${zone}`;
const record = (type, value, unit = '', start = at('20'), end = start, source = 'Watch') => {
  const category = type === 'SleepAnalysis';
  const tag = `<Record sourceName="${source}" value="${value}" endDate="${end}" unit="${unit}" type="HK${category ? 'Category' : 'Quantity'}TypeIdentifier${type}" startDate="${start}"`;
  return category ? tag + '/>' : tag + '><MetadataEntry key="x" value=">"/></Record>';
};
const sleep = (stage, start, end, source) => record('SleepAnalysis', 'HKCategoryValueSleepAnalysis' + stage, '', start, end, source);
const xml = (body) => `<?xml version="1.0"?><!DOCTYPE HealthData [<!ELEMENT HealthData ANY>]><HealthData><ExportDate value="${at('24')}"/>${body}</HealthData>`;
const parse = (text, chunk = text.length) => {
  const reader = createHealthReader();
  for (let i = 0; i < text.length; i += chunk) reader.push(text.slice(i, i + chunk));
  return reader.end();
};

const all = xml([
  record('StepCount', 25, 'count', at('20'), at('20'), '폰😀 > &quot;x&quot;&#10;&lt;'),
  record('StepCount', 35, 'count', at('20'), at('20'), '폰😀 > &quot;x&quot;&#10;&lt;'),
  record('StepCount', 50, 'count'),
  record('WalkingAsymmetryPercentage', .03, '%'),
  record('WalkingDoubleSupportPercentage', 25, '%'),
  record('AppleWalkingSteadiness', .9, '%'),
  ...[['km/hr', 3.6], ['m/s', 2], ['mi/hr', 1 / .44704], ['ft/s', 1 / .3048]].map(([u, v]) => record('WalkingSpeed', v, u)),
  record('WalkingSpeed', 3, 'm/s', at('20'), at('20', '11:00:04', '+0800')),
  ...[['m', .5], ['cm', 50], ['in', 50 / 2.54], ['ft', 50 / 30.48]].map(([u, v]) => record('WalkingStepLength', v, u)),
  ...[['g', 75000], ['kg', 70], ['lb', 71 / .45359237], ['st', 72 / 6.35029318]].map(([u, v]) => record('BodyMass', v, u)),
  record('BodyMass', 100, 'kg', at('20', '11:00:00')),
  sleep('AsleepCore', at('20', '22:00:00'), at('21', '02:00:00')),
  sleep('AsleepDeep', at('21', '01:00:00'), at('21', '03:00:00'), 'Phone'),
  sleep('AsleepREM', at('21', '03:00:00'), at('21', '04:00:00')),
  sleep('AsleepUnspecified', at('21', '15:00:00'), at('21', '16:00:00')),
  sleep('Asleep', at('20', '21:00:00'), at('20', '22:00:00')),
  sleep('Awake', at('21', '04:00:00'), at('21', '05:00:00')),
  sleep('InBed', at('20', '20:00:00'), at('21', '07:00:00')),
  sleep('InBed', at('22', '17:00:00'), at('22', '18:00:00')),
  sleep('InBed', at('22', '17:30:00'), at('22', '18:00:00'), 'Phone'),
].join(''));

test('daily values, all units, quoted markup and sleep across devices and midnight, and no name of a device or a person is kept', () => {
  const doc = parse(all);
  assert.deepEqual(doc, {
    schema: 1, exportedAt: '2026-12-24', from: '2026-12-20', to: '2026-12-22',
    records: 28, skipped: 0,
    days: [
      { date: '2026-12-20', steps: 60, asym: 3, dbl: 25, steady: 90, speed: 2.13, stepLen: 50, weight: 100 },
      { date: '2026-12-21', sleepH: 8 },
      { date: '2026-12-22', sleepH: 1, inBed: true },
    ],
  });
  for (const chunk of [1, 7, 4096]) assert.deepEqual(parse(all, chunk), doc);
  assert.equal(checkHealth(doc), true);
});

test('percent format is per type and file, including the two middle values of an even sample', () => {
  const doc = parse(xml([
    record('WalkingAsymmetryPercentage', .1, '%'),
    record('WalkingAsymmetryPercentage', 2, '%', at('21')),
    record('AppleWalkingSteadiness', .25, '%'),
    record('AppleWalkingSteadiness', 1.25, '%', at('21')),
    record('WalkingDoubleSupportPercentage', .3, '%'),
    record('WalkingDoubleSupportPercentage', .4, '%', at('21')),
  ].join('')));
  assert.deepEqual(doc.days, [{ date: '2026-12-20', asym: .1, dbl: 30, steady: 25 }, { date: '2026-12-21', asym: 2, dbl: 40 }]);
  assert.equal(doc.skipped, 1);
});

test('two devices: every hour has the count of the one that counted more, so a phone left at home costs nothing and nothing counts twice', () => {
  const steps = (n, from, to, source, day = '20') => record('StepCount', n, 'count', at(day, from), at(day, to), source), of = (...rows) => parse(xml(rows.join(''))).days[0].steps;
  assert.equal(of(steps(1000, '08:10:00', '08:20:00', 'Phone'), steps(900, '08:10:00', '08:20:00', 'Watch'), steps(500, '14:00:00', '14:10:00', 'Watch')), 1500, 'the phone in the morning, the watch alone in the afternoon');
  assert.equal(of(steps(100, '08:55:00', '09:05:00', 'Phone'), steps(50, '08:55:00', '09:00:00', 'Watch'), steps(50, '09:00:00', '09:05:00', 'Watch')), 100, 'the same walk over a full hour');
  assert.equal(of(steps(1200, '00:00:00', '23:59:00', 'Pedometer'), steps(600, '08:00:00', '08:30:00', 'Phone'), steps(500, '18:00:00', '18:30:00', 'Phone')), 1200, 'a whole day in one line cannot be told apart by hours');
  assert.equal(of(steps(70, '23:55:00', '23:55:00', 'Phone'), steps(30, '23:55:00', '23:59:00', 'Phone')), 100, 'a line without a length');
});

test('a file that stops in the middle is refused, whatever was read so far', () => {
  for (const cut of [all.slice(0, -13), all.slice(0, all.length / 2), '<HealthData>']) assert.throws(() => parse(cut), { code: 'cut_short' });
  assert.throws(() => parse('<other/>'), { code: 'no_health' }); assert.deepEqual(parse('<HealthData/>').days, []); assert.deepEqual(parse(xml('')).days, []);
});

test('invalid values, limits and date ranges are rejected', () => {
  const doc = parse(xml([
    record('StepCount', 90000), record('StepCount', 10001), record('StepCount', ' '),
    record('StepCount', '-1'), record('WalkingSpeed', 5, 'm/s'),
    record('WalkingSpeed', 1, 'mph'), record('BodyMass', 19, 'kg'),
    record('WalkingStepLength', 201, 'cm'), record('WalkingAsymmetryPercentage', 101, '%'),
    record('StepCount', 1, 'count', at('32')), record('StepCount', 1, 'count', at('22'), at('21')),
    sleep('Asleep', at('20', '09:00:00'), at('21', '09:01:00')),
    record('HeartRate', '?'),
  ].join('')));
  assert.equal(doc.records, 1);
  assert.equal(doc.skipped, 11);
  assert.deepEqual(doc.days, [{ date: '2026-12-20', steps: 90000 }]);
  for (const patch of [
    { schema: 2 }, { extra: true }, { skipped: -1 }, { records: 1.5 }, { from: null },
    { days: [doc.days[0], doc.days[0]] }, { days: [{ ...doc.days[0], extra: 1 }] },
    { days: [{ ...doc.days[0], steps: Infinity }] }, { days: [{ ...doc.days[0], inBed: true }] },
    { sources: ['iPhone'] },
  ]) assert.equal(checkHealth({ ...doc, ...patch }), false);
  assert.equal(checkHealth(null), false);
  assert.equal(checkHealth(parse(xml(''))), true);
  assert.throws(() => parse('<ClinicalDocument/>'), { code: 'no_health' });
});

test('byte streaming preserves UTF-8 and reports progress in 4 MiB steps', async () => {
  const writer = new TextEncoder();
  const bytes = writer.encode(all + ' '.repeat(9 * 1024 * 1024));
  let offset = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (offset === bytes.length) return controller.close();
      const end = Math.min(bytes.length, offset + (offset < 1024 ? 1 : 77777));
      controller.enqueue(bytes.subarray(offset, end));
      offset = end;
    },
  });
  const updates = [];
  assert.deepEqual(await readHealth(stream, { onProgress: (n) => updates.push(n) }), parse(all));
  assert.equal(updates.length, 2);
  assert.ok(updates[0] >= 4 * 1024 * 1024 && updates[1] - updates[0] >= 4 * 1024 * 1024);
});

test('zip64, data descriptor and larger CDA still select the localized HealthData entry', async () => {
  const file = zip([
    { name: 'apple_health_export/export_cda.xml', content: '<ClinicalDocument>' + 'x'.repeat(150000) + '</ClinicalDocument>' },
    { name: 'apple_health_export/내보내기.xml', content: all, descriptor: true },
    { name: 'route.gpx', content: all.repeat(10) },
  ], true);
  const entry = await openHealthZip(file);
  assert.equal(entry.name, 'apple_health_export/내보내기.xml');
  assert.equal(entry.size, Buffer.byteLength(all));
  assert.deepEqual(await readHealth(entry.stream), parse(all));
});

test('zip64 entry count exceeds 65535', async () => {
  const entries = Array(65535).fill({ name: 'route.gpx', content: '', method: 0 });
  entries.push({ name: 'health.xml', content: all, method: 0 });
  const entry = await openHealthZip(zip(entries, true));
  assert.equal(entry.name, 'health.xml');
  assert.deepEqual(await readHealth(entry.stream), parse(all));
});

test('stored, bare XML and ZIP errors', async () => {
  const stored = zip([{ name: 'health.XML', content: all, method: 0 }]);
  for (const file of [stored, new Blob([all])]) {
    const { stream, size } = await openHealthZip(file);
    assert.equal(size, Buffer.byteLength(all));
    assert.deepEqual(await readHealth(stream), parse(all));
  }
  await assert.rejects(openHealthZip(stored.slice(0, -2)), { code: 'broken' });
  const altered = new Uint8Array(await stored.arrayBuffer());
  altered[40] ^= 1;
  const entry = await openHealthZip(new Blob([altered]));
  await assert.rejects(readHealth(entry.stream), { code: 'broken' });
  await assert.rejects(openHealthZip(new Blob(['junk'])), { code: 'not_zip' });
  await assert.rejects(openHealthZip(new Blob(['<ClinicalDocument/>'])), { code: 'no_health' });
  await assert.rejects(openHealthZip(zip([{ name: 'cda.xml', content: '<ClinicalDocument/>' }])), { code: 'no_health' });
  for (const options of [{ method: 9 }, { encrypted: true, method: 0 }]) {
    await assert.rejects(openHealthZip(zip([{ name: 'health.xml', content: all, ...options }])), { code: 'unsupported' });
  }
});

test('300,000 records parse in under 10 seconds', { timeout: 10000 }, () => {
  const start = performance.now();
  const reader = createHealthReader();
  const batch = record('WalkingSpeed', 2, 'm/s').repeat(1000);
  reader.push('<HealthData>');
  for (let i = 0; i < 300; i++) reader.push(batch);
  reader.push('</HealthData>');
  assert.equal(reader.end().records, 300000);
  assert.ok(performance.now() - start < 10000);
});

test('two exports: the later one tells about the days both have, and no day of the other is lost', () => {
  const doc = (exportedAt, days) => ({ schema: 1, exportedAt, from: days[0].date, to: days.at(-1).date, records: days.length, skipped: 0, days });
  const old = doc('2026-12-10', [{ date: '2026-12-08', steps: 1 }, { date: '2026-12-10', steps: 2, weight: 90 }]), next = doc('2026-12-20', [{ date: '2026-12-09', steps: 5 }, { date: '2026-12-10', steps: 6 }, { date: '2026-12-20', steps: 7 }]);
  const both = [{ date: '2026-12-08', steps: 1 }, { date: '2026-12-09', steps: 5 }, { date: '2026-12-10', steps: 6 }, { date: '2026-12-20', steps: 7 }];
  const a = mergeHealth(old, next), b = mergeHealth(next, old); assert.deepEqual(a.days, both); assert.deepEqual(b.days, both, 'the older file read last changes nothing it does not know better');
  assert.deepEqual([a.exportedAt, a.from, a.to, a.records], ['2026-12-20', '2026-12-08', '2026-12-20', 3]); assert.deepEqual(b, a); assert.equal(checkHealth(a), true); assert.equal(mergeHealth(null, next), next);
});
