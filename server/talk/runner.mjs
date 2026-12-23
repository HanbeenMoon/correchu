import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, mkdtemp, readFile, rm, unlink } from 'node:fs/promises';
import http from 'node:http';
import { join, dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { atomicJson } from '../models/download.mjs';

const exec = promisify(execFile);
const SOCKET_PREFIX = '/tmp/local-model-';
const SOCKET_DIR = /^\/tmp\/local-model-[a-zA-Z0-9]{6}$/;

// The helper's stdin is a life line to the app. Capture it before starting asynchronous jobs.
const SUPERVISE = String.raw`
  exec 3<&0
  "$@" </dev/null 3<&- &
  server=$!
  (
    IFS= read -r _ <&3
    kill -TERM "$server" 2>/dev/null || exit 0
    sleep 2
    kill -KILL "$server" 2>/dev/null || :
  ) &
  watchdog=$!
  trap 'kill -TERM "$server" 2>/dev/null || :' TERM INT HUP
  wait "$server"
  status=$?
  kill -TERM "$watchdog" 2>/dev/null || :
  exit "$status"
`;

const publicState = (state, pack = null, progress = null, error = null) => ({ state, pack, progress, error });
const abortError = () => new DOMException('Local model stopped', 'AbortError');
const runnerError = code => Object.assign(new Error(code), { code });
function killGroup(pid, signal) {
  try { process.kill(-pid, signal); } catch (error) { if (!['ESRCH', 'EPERM'].includes(error.code)) throw error; } // macOS answers EPERM for a group that has ended but was not collected yet
}

async function cleanOrphan(path) {
  const marker = await lstat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (!marker) return;
  if (!marker.isFile() || marker.size > 4096) return;
  const old = await readFile(path, 'utf8').then(JSON.parse).catch(() => null);
  if (Number.isSafeInteger(old?.pid) && old.pid > 1 && SOCKET_DIR.test(old.dir)
    && /^[a-f0-9-]{36}$/.test(old.nonce ?? '')) {
    const args = await exec('/bin/ps', ['-o', 'pgid=', '-o', 'command=', '-p', String(old.pid)],
      { timeout: 2000 }).then(out => out.stdout.trim()).catch(() => '');
    if (args.startsWith(old.pid + ' ') && args.includes('local-model-' + old.nonce)
      && args.includes(join(old.dir, 'model.sock'))) killGroup(old.pid, 'SIGKILL');
    await rm(old.dir, { recursive: true, force: true });
  }
  await unlink(path);
}

function request(socketPath, key, path, { body, signal } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      socketPath, path, method: body ? 'POST' : 'GET', agent: false, signal,
      headers: { authorization: 'Bearer ' + key, ...(body ? { 'content-type': 'application/json' } : {}) },
    }, resolve);
    req.on('error', reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

async function* events(response) {
  const decoder = new TextDecoder();
  let pending = '';
  for await (const chunk of response) {
    pending += decoder.decode(chunk, { stream: true });
    if (pending.length > 128 * 1024) throw runnerError('response_size');
    let line;
    while ((line = pending.indexOf('\n')) >= 0) {
      const row = pending.slice(0, line).trimEnd();
      pending = pending.slice(line + 1);
      if (row.startsWith('data: ') && row !== 'data: [DONE]') yield JSON.parse(row.slice(6));
    }
  }
}

export async function createRunner({
  dataDir, models, emit = () => {}, idleMs = 300_000, startMs = 150_000,
  healthMs = 150, requestMs = 60_000, crashLimit = 2, extraArgs = [], runtimeEnv = {},
} = {}) {
  const markerDir = join(dataDir, 'models');
  await mkdir(markerDir, { recursive: true, mode: 0o700 });
  if (!(await lstat(markerDir)).isDirectory()) throw runnerError('runtime_directory');
  const marker = join(markerDir, 'runner.pid.json');
  await cleanOrphan(marker);
  let state = publicState('off');
  let current = null;
  let closed = false;
  let stopping = Promise.resolve();
  const crashes = new Map();
  const setState = next => { state = next; emit('talk', { ...state }); };

  function stop() {
    const proc = current;
    if (!proc) return stopping;
    current = null;
    proc.intentional = true;
    clearTimeout(proc.idle);
    proc.controller.abort();
    if (proc.child?.pid) killGroup(proc.child.pid, 'SIGTERM');
    stopping = proc.finished.catch(() => {});
    setState(publicState('off'));
    return stopping;
  }

  function idle(proc) {
    clearTimeout(proc.idle);
    if (!proc.busy && current === proc) {
      proc.idle = setTimeout(() => { if (current === proc && !proc.busy) void stop(); }, idleMs);
      proc.idle.unref();
    }
  }

  function start(packId) {
    const proc = { pack: packId, controller: new AbortController(), busy: 0, dir: null, intentional: false };
    current = proc;
    setState(publicState('starting', packId, 0));
    const previous = stopping;
    proc.started = (async () => {
      await previous;
      const signal = proc.controller.signal;
      signal.throwIfAborted();
      const files = await models.activeFiles({ signal });
      signal.throwIfAborted();
      if (!files || files.id !== packId) throw runnerError('unavailable');
      proc.dir = await mkdtemp(SOCKET_PREFIX);
      await chmod(proc.dir, 0o700);
      proc.socket = join(proc.dir, 'model.sock');
      proc.key = randomUUID();
      proc.nonce = randomUUID();
      // Without --cache-ram 0 the program keeps earlier prompts in memory, up to 8 GB beside the model. The last one stays in its context anyway.
      const args = [
        '--host', proc.socket, '--offline', '--no-webui', '--log-disable', '--reasoning', 'off',
        '--ctx-size', '8192', '--parallel', '1', '--cache-ram', '0', '-m', files.model, ...extraArgs,
      ];
      if (files.draft) args.push('--spec-type', 'draft-mtp', '--spec-draft-model', files.draft);
      signal.throwIfAborted();
      proc.child = spawn('/bin/sh', ['-c', SUPERVISE, 'local-model-' + proc.nonce, files.binary, ...args], {
        cwd: dirname(files.binary), detached: true, stdio: ['pipe', 'ignore', 'ignore'],
        env: { ...runtimeEnv, PATH: '/usr/bin:/bin', LLAMA_API_KEY: proc.key, HOME: proc.dir, XDG_CACHE_HOME: proc.dir },
      });
      proc.child.stdin.on('error', () => {});
      proc.exit = new Promise(resolve => {
        proc.child.once('error', resolve);
        proc.child.once('exit', resolve);
      });
      void proc.exit.then(() => proc.controller.abort());
      if (!proc.child.pid) throw runnerError('spawn');
      await atomicJson(marker, { pid: proc.child.pid, dir: proc.dir, nonce: proc.nonce });
      const deadline = Date.now() + startMs;
      const progress = new AbortController();
      void followProgress(proc, AbortSignal.any([signal, progress.signal]));
      try {
        while (Date.now() < deadline) {
          signal.throwIfAborted();
          try {
            const response = await request(proc.socket, proc.key, '/health', {
              signal: AbortSignal.any([signal, AbortSignal.timeout(1000)]),
            });
            response.resume();
            if (response.statusCode === 200) {
              setState(publicState('ready', packId, 1));
              return proc;
            }
          } catch {}
          await sleep(healthMs, undefined, { signal });
        }
        throw runnerError('startup_timeout');
      } finally {
        progress.abort();
      }
    })();
    proc.finished = (async () => {
      let fault = null;
      try {
        await proc.started;
        await proc.exit;
        if (!proc.intentional) fault = 'crash';
      } catch (error) {
        if (!proc.intentional) fault = error.code === 'ABORT_ERR' || error.name === 'AbortError' ? 'crash' : error.code ?? 'startup';
      } finally {
        proc.controller.abort();
        clearTimeout(proc.idle);
        if (proc.child?.pid) {
          proc.child.stdin.end();
          killGroup(proc.child.pid, 'SIGTERM');
          const force = setTimeout(() => killGroup(proc.child.pid, 'SIGKILL'), 750);
          force.unref();
          try { await proc.exit; } finally { clearTimeout(force); }
        }
        if (proc.dir) await rm(proc.dir, { recursive: true, force: true });
        if (proc.child?.pid) await unlink(marker).catch(() => {});
        if (current === proc) {
          current = null;
          if (fault !== 'unavailable') crashes.set(packId, (crashes.get(packId) ?? 0) + 1);
          if (fault) setState(publicState(fault === 'unavailable' ? 'off' : 'error', packId, null, fault));
        }
      }
    })();
    void proc.finished.catch(() => {});
    return proc;
  }

  async function followProgress(proc, signal) {
    try {
      while (!signal.aborted) {
        let response;
        try { response = await request(proc.socket, proc.key, '/models/sse', { signal }); } catch {}
        if (response?.statusCode === 200) {
          for await (const event of events(response)) {
            if (current !== proc || state.state !== 'starting') break;
            const value = event.data?.progress?.value;
            if (event.event === 'model_status' && typeof value === 'number' && value >= 0 && value <= 1) {
              setState(publicState('starting', proc.pack, value));
            }
          }
          return;
        }
        response?.resume();
        await sleep(healthMs, undefined, { signal });
      }
    } catch {}
  }

  async function complete(messages, { grammar, maxTokens = 120, signal, onToken, onTiming } = {}) {
    signal?.throwIfAborted();
    const pack = models.info().active;
    if (!pack || closed) return null;
    if (current && current.pack !== pack) void stop();
    if ((crashes.get(pack) ?? 0) > crashLimit) return null;
    const proc = current ?? start(pack);
    if (proc.busy) throw runnerError('busy');
    proc.busy++;
    clearTimeout(proc.idle);
    try {
      await proc.started;
      const requestSignal = AbortSignal.any([proc.controller.signal, AbortSignal.timeout(requestMs), ...(signal ? [signal] : [])]);
      const response = await request(proc.socket, proc.key, '/v1/chat/completions', {
        signal: requestSignal,
        body: {
          messages, grammar, max_tokens: maxTokens, temperature: 0, seed: 1, stream: true,
          chat_template_kwargs: { enable_thinking: false }, timings_per_token: true,
        },
      });
      if (response.statusCode !== 200) {
        response.resume();
        throw runnerError('inference');
      }
      let answer = '';
      let finish = null;
      try {
        for await (const event of events(response)) {
          const choice = event.choices?.[0];
          finish = choice?.finish_reason ?? finish;
          const text = choice?.delta?.content;
          if (typeof text === 'string' && text) {
            answer += text;
            if (answer.length > 2000) throw runnerError('response_size');
            onToken?.(text);
          }
          if (event.timings) onTiming?.(event.timings);
        }
      } finally {
        response.destroy();
      }
      if (finish !== 'stop') throw runnerError('incomplete');
      crashes.delete(pack);
      return answer;
    } finally {
      proc.busy--;
      idle(proc);
    }
  }

  const unlisten = models.onActive?.(() => {
    crashes.clear();
    if (current?.pack !== models.info().active) return stop();
  });
  const onExit = () => { if (current?.child?.pid) killGroup(current.child.pid, 'SIGTERM'); };
  process.on('exit', onExit);

  return {
    info: () => ({ ...state }),
    complete,
    stop,
    async close() {
      closed = true;
      unlisten?.();
      process.off('exit', onExit);
      await stop();
    },
  };
}

export function fakeRunner(replies = []) {
  const calls = [];
  let index = 0;
  return {
    calls,
    info: () => publicState('off'),
    async complete(messages, options) {
      calls.push({ messages, options });
      const reply = replies[index++] ?? null;
      if (reply instanceof Error) throw reply;
      return reply;
    },
    async close() {},
  };
}
