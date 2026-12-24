import test from 'node:test';
import assert from 'node:assert/strict';
import { PLACE_LETTERS, addPlace, dropPlace, placeName, readPlaces, renamePlace } from '../shared/places.mjs';
import { placeChange } from '../shared/insight.mjs';

const apply = (config, patch) => ({ ...config, ...patch });

test('nobody starts with a place', () => {
  assert.deepEqual(readPlaces({}), { list: [], place: '' });
  assert.equal(placeName({}, ''), '');
});

test('a place of version 2 is its own id, so records and framings stay valid', () => {
  const old = { places: ['가', '나'], place: '나', frameRef: { 가: 1, 나: 2 } };
  assert.deepEqual(readPlaces(old), { list: [{ id: '가', name: '가' }, { id: '나', name: '나' }], place: '나' });
  assert.deepEqual(readPlaces({ place: '다' }), { list: [{ id: '다', name: '다' }], place: '다' }, 'a chosen place without a list');
  const renamed = apply(old, renamePlace(old, '가', ' 새 이름 '));
  assert.equal(placeName(renamed, '가'), '새 이름'); assert.equal(renamed.frameRef.가, 1); assert.equal(readPlaces(renamed).place, '나');
});

test('adding: the first name takes over the framing that had none, the choice stays', () => {
  let config = { frameRef: { '': 'framed' } };
  config = apply(config, addPlace(config, '가'));
  const [{ id }] = config.places; assert.match(id, /^pl_/); assert.equal(config.place, id); assert.deepEqual(config.frameRef, { [id]: 'framed' });
  config = apply(config, addPlace(config, '나'));
  assert.equal(config.place, id); assert.equal(config.places.length, 2);
  assert.equal(addPlace(config, '나'), null, 'the same name twice'); assert.equal(addPlace(config, '  '), null);
  assert.equal(addPlace(config, 'a'.repeat(50)).places.at(-1).name.length, PLACE_LETTERS);
});

test('deleting: the framing goes, the records keep the name last known', () => {
  let config = { places: [{ id: 'pl_aaaaaaaaaa', name: '가' }, { id: '나', name: '나' }], place: 'pl_aaaaaaaaaa', frameRef: { pl_aaaaaaaaaa: 1, 나: 2 } };
  config = apply(config, dropPlace(config, 'pl_aaaaaaaaaa'));
  assert.equal(config.place, '나'); assert.deepEqual(config.frameRef, { 나: 2 }); assert.equal(placeName(config, 'pl_aaaaaaaaaa'), '가');
  config = apply(config, dropPlace(config, '나'));
  assert.deepEqual(readPlaces(config), { list: [], place: '' }); assert.equal(placeName(config, '나'), '나');
  assert.equal(dropPlace(config, '나'), null);
});

test('a change of place is told by name', () => {
  const record = (date, place) => ({ date, kind: 'daily', env: { place }, summary: { metrics: { pre: { pelvis_shift: { v: 1, q: 'ok' } } } } });
  const config = { places: [{ id: 'pl_aaaaaaaaaa', name: '가' }], gonePlaces: { pl_bbbbbbbbbb: '나' } };
  assert.deepEqual(placeChange([record('2030-01-01', 'pl_bbbbbbbbbb'), record('2030-01-02', 'pl_aaaaaaaaaa')], 'pelvis_shift', (id) => placeName(config, id)), { from: '나', here: '가' });
});
