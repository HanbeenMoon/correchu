import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { failure, pathParts, secure } from './app.mjs';
import { forbidden, invalid } from './config.mjs';

function requestBody(req, accept) {
  const reader = req.iterator({ destroyOnReturn: false });
  return new ReadableStream({
    async pull(controller) {
      accept?.();
      accept = undefined;
      const { value, done } = await reader.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel() { void reader.return().catch(() => {}); },
  }, { highWaterMark: 0 });
}

export async function listen(app, { host = '127.0.0.1', port = 0 } = {}) {
  if (host !== '127.0.0.1') throw new Error('Development only listens on 127.0.0.1.');
  const sockets = new Map();
  const active = new Set();
  const server = createServer({ headersTimeout: 10_000, requestTimeout: 0, connectionsCheckingInterval: 1000 });
  let closing;

  async function handle(req, res, accept) {
    const socket = sockets.get(req.socket);
    const disconnected = new AbortController();
    const signal = socket ? AbortSignal.any([socket.signal, disconnected.signal]) : disconnected.signal;
    res.once('close', () => { if (!res.writableFinished) disconnected.abort(); });
    let result;
    try {
      const hosts = ['127.0.0.1', 'localhost'].map(name => name + ':' + server.address()?.port);
      const authority = req.headers.host?.toLowerCase();
      if (!hosts.includes(authority)) throw forbidden();
      if (req.url.includes('#')) throw invalid();
      pathParts(req.url.split('?', 1)[0]);
      const readOnly = ['GET', 'HEAD'].includes(req.method);
      const request = new Request('http://' + authority + req.url, {
        method: req.method,
        headers: req.headers,
        signal,
        ...(!readOnly && { body: requestBody(req, accept), duplex: 'half' }),
      });
      result = await app.fetch(request);
    } catch (error) { result = secure(failure(error)); }

    if (res.destroyed || signal.aborted) {
      await result.body?.cancel().catch(() => {});
      return;
    }
    const output = Object.fromEntries(result.headers);
    if (result.status >= 400 && !req.readableEnded) output.Connection = 'close';
    res.writeHead(result.status, output);
    if (req.method === 'HEAD' || !result.body) {
      void result.body?.cancel().catch(() => {});
      res.end();
    } else {
      await pipeline(Readable.fromWeb(result.body), res, { signal }).catch(() => res.destroy());
    }
  }
  function dispatch(req, res, accept) {
    const task = handle(req, res, accept).catch(() => res.destroy());
    active.add(task);
    task.then(() => active.delete(task));
  }
  server.on('request', dispatch);
  server.on('checkContinue', (req, res) => dispatch(req, res, () => res.writeContinue()));
  server.on('connection', socket => {
    const controller = new AbortController();
    sockets.set(socket, controller);
    socket.once('close', () => {
      controller.abort();
      sockets.delete(socket);
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const actual = server.address().port;
  return {
    port: actual,
    urls: { main: 'http://127.0.0.1:' + actual },
    close() {
      return closing ??= (async () => {
        const closed = new Promise(resolve => server.close(resolve));
        for (const socket of sockets.keys()) socket.destroy();
        await closed;
        await Promise.allSettled(active);
      })();
    },
  };
}
