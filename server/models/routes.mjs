import { speakIn, t } from '../../shared/i18n.mjs';
import { sentences } from '../talk/guard.mjs';
import { modelError } from './manager.mjs';

const JSON_LIMIT = 12_288;
const type = request => (request.headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
const invalid = () => modelError(400, 'invalid_body', t`보낸 데이터를 읽을 수 없어요.`);
const tooBig = () => modelError(413, 'too_large', t`보낸 데이터가 너무 커요.`);
const missing = () => modelError(404, 'not_found', t`요청한 기능을 찾을 수 없어요.`);

function requireType(request, expected) {
  if (type(request) !== expected) throw modelError(415, 'content_type', t`지원하지 않는 데이터 형식이에요.`);
}

async function read(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) throw tooBig();
  if (!request.body) throw invalid();
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  let finished = false;
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
  let cancel;
  const interrupted = new Promise((_, reject) => {
    cancel = () => reject(modelError(408, 'body_timeout', t`너무 오래 걸려서 멈췄어요. 다시 해 보세요.`));
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
  });
  try {
    while (true) {
      const { value, done } = await Promise.race([reader.read(), interrupted]);
      if (done) {
        finished = true;
        return Buffer.concat(chunks, size);
      }
      size += value.byteLength;
      if (size > limit) throw tooBig();
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    if (!finished) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

// `empty` stands for a request sent without a body, whatever type it declares.
async function json(request, empty) {
  if (empty && !request.body) return empty;
  if (!empty) requireType(request, 'application/json');
  const bytes = await read(request, JSON_LIMIT);
  if (empty) {
    if (!bytes.length) return empty;
    requireType(request, 'application/json');
  }
  let value;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw invalid(); }
  if (!value || Array.isArray(value) || typeof value !== 'object') throw invalid();
  return value;
}

function streamAnswer(run, request) {
  const abort = new AbortController();
  const signal = AbortSignal.any([request.signal, abort.signal]);
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      try {
        const result = await run({ signal });
        if (signal.aborted) {
          if (!abort.signal.aborted) controller.close();
          return;
        }
        // The full answer is checked before the first piece can reach the screen or speaker.
        const parts = sentences(result.say);
        for (const [index, text] of parts.entries()) {
          controller.enqueue(encoder.encode(JSON.stringify({ text: index ? ' ' + text : text }) + '\n'));
        }
        const { from, show, command } = result;
        controller.enqueue(encoder.encode(JSON.stringify({ done: true, guarded: from === 'app', ...(command ? { command } : {}), show, from }) + '\n'));
        controller.close();
      } catch (error) {
        if (!abort.signal.aborted) controller.error(error);
      }
    },
    cancel() { abort.abort(); },
  });
  return new Response(body, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}

export function modelRoutes(models, talk) {
  return async (request, url = new URL(request.url)) => {
    const [namespace, id, action, ...rest] = url.pathname.split('/').slice(2);
    if (!url.pathname.startsWith('/api/') || !['models', 'talk'].includes(namespace) || rest.length) return null;
    try {
      if (namespace === 'models' && models) {
        if (request.method === 'GET' && id === undefined) return Response.json(models.info());
        if (request.method === 'GET' && id === 'manifest' && action === undefined) return Response.json(models.manifest);
        if (request.method !== 'POST') return null;
        if (id === 'active' && action === undefined) {
          const body = await json(request);
          if (!(body.pack === null || typeof body.pack === 'string')) throw invalid();
          return Response.json(await models.setActive(body.pack));
        }
        if (id && action === 'install') {
          // No body starts or resumes with the current settings.
          const { pace, allowMetered } = await json(request, {});
          if (![undefined, 'gentle', 'fast'].includes(pace) || ![undefined, true, false].includes(allowMetered)) throw invalid();
          return Response.json(await models.install(id, { pace, allowMetered }));
        }
        if (id && ['pause', 'remove'].includes(action)) return Response.json(await models[action](id));
      }
      if (namespace === 'talk' && talk && request.method === 'POST' && action === undefined) {
        if (id === 'warm') {
          talk.warm();
          return Response.json(talk.info());
        }
        if (id === 'ask') {
          const { question, about, history, lang } = await json(request);
          if (typeof question !== 'string') throw invalid();
          await speakIn(lang); // the answer comes in the language the page is shown in
          return streamAnswer(options => talk.ask({ question, about, history }, options), request);
        }
        if (id === 'explain') {
          const { result, lang } = await json(request);
          if (typeof result !== 'string') throw invalid();
          await speakIn(lang);
          const tell = await talk.explain(result);
          if (!tell) throw modelError(404, 'not_found', t`찾을 수 없어요.`);
          return streamAnswer(tell, request);
        }
      }
      throw missing();
    } catch (error) {
      if (!error.status || !error.code) throw error;
      return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
    }
  };
}
