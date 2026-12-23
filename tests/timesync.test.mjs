import test from 'node:test';
import assert from 'node:assert/strict';
import { createSync } from '../shared/timesync.mjs';

function sample(start, offset, outbound, inbound, work = 3) {
  return { t0: start, t1: start + outbound + offset, t2: start + outbound + offset + work,
    t3: start + outbound + work + inbound };
}

test('clock sync removes server processing time and chooses the minimum RTT in its last minute', () => {
  const sync = createSync();
  assert.equal(sync.size(), 0);
  assert.equal(sync.uncertainty(), Infinity);
  sync.add(sample(1_800_000_000_000, 123, 8, 8));
  sync.add(sample(1_800_000_001_000, 123, 20, 30));
  assert.equal(sync.rtt(), 16);
  assert.equal(sync.offset(), 123);
  assert.equal(sync.toServer(150), 273);
  assert.equal(sync.size(), 2);
  sync.add(sample(1_800_000_061_100, 140, 12, 12));
  assert.equal(sync.rtt(), 24);
  assert.equal(sync.offset(), 140);
  assert.equal(sync.size(), 1);
});

test('asymmetric network delay stays within the estimated uncertainty', () => {
  for (const [out, back] of [[4, 22], [22, 4], [0, 20], [20, 0]]) {
    const sync = createSync();
    sync.add(sample(1000, -42, out, back));
    assert.equal(sync.rtt(), out + back);
    assert.ok(Math.abs(sync.offset() + 42) <= sync.uncertainty());
    assert.equal(sync.uncertainty(), (out + back) / 2);
  }
});
