import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { phoneRoutes } from '../server/phone/routes.mjs';

const origin = 'app://local';
const state = { state: 'waiting' };
function fixture() {
  const calls = [];
  const routes = phoneRoutes({
    info: () => state,
    on: () => { calls.push('on'); return state; },
    off: () => { calls.push('off'); return { state: 'off' }; },
    forget: id => { calls.push(['forget', id]); return state; },
    send: message => { calls.push(message); return message.type !== 'zero'; },
  });
  const run = (endpoint = '', method = 'GET', body, headers = { 'X-App': '1', Origin: origin }) => {
    const url = new URL(origin + '/api/phone' + endpoint);
    return routes(new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers }), url);
  };
  return { run, calls };
}

test('the phone handler mounts only its five routes', async () => {
  const { run, calls } = fixture();
  assert.deepEqual(await (await run()).json(), state);
  assert.equal((await run()).headers.get('cache-control'), 'no-store');
  assert.equal(await run('/stream'), null);
  assert.equal(await run('/on'), null);
  assert.deepEqual(await (await run('/on', 'POST')).json(), state);
  assert.deepEqual(await (await run('/off', 'POST')).json(), { state: 'off' });
  await run('/forget', 'POST', { deviceId: 'abcdefghijklmnop' });
  await run('/forget', 'POST');
  assert.deepEqual(calls, ['on', 'off', ['forget', 'abcdefghijklmnop'], ['forget', undefined]]);
});

test('mutations check the same origin and app header', async () => {
  const { run, calls } = fixture();
  for (const headers of [{ Origin: origin }, { 'X-App': '1', Origin: 'https://example.com' }, { 'X-App': '1', Origin: 'null' }]) {
    assert.equal((await run('/on', 'POST', undefined, headers)).status, 403);
  }
  assert.equal(calls.length, 0);
  assert.equal((await run('/on', 'POST', undefined, { 'X-App': '1' })).status, 200);
});

test('commands validate the shape and report a missing live phone', async () => {
  const { run, calls } = fixture();
  for (const body of [[], {}, { type: 'mode', mode: 'invalid' }, { type: 'show', text: 'x'.repeat(8192) }]) {
    assert.equal((await run('/cmd', 'POST', body)).status, 400);
  }
  assert.equal((await run('/forget', 'POST', { deviceId: {} })).status, 400);
  assert.deepEqual(calls, []);
  assert.equal((await run('/cmd', 'POST', { type: 'zero' })).status, 409);
  assert.deepEqual(await (await run('/cmd', 'POST', { type: 'mode', mode: 'camera' })).json(), { ok: true });
});
