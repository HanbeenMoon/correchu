const encode = new TextEncoder();
const maxViewers = 8;
const maxQueued = 64;
const line = entry => encode.encode(JSON.stringify(entry) + '\n');

export function createEvents(states, beatMs) {
  const clients = new Set();
  let timer;
  const emit = (ch, data) => {
    if (!Object.hasOwn(states, ch) && ch !== 'beat') return;
    const message = line({ ...(data && typeof data === 'object' && !Array.isArray(data) ? data : { state: data }), ch });
    for (const client of clients) client.send(message);
  };
  function close() {
    for (const client of clients) client.end();
  }
  function open(signal) {
    let client;
    const stream = new ReadableStream({
      start(controller) {
        function end(closeStream = true) {
          if (!clients.delete(client)) return;
          signal.removeEventListener('abort', abort);
          if (closeStream) controller.close();
          if (!clients.size) {
            clearInterval(timer);
            timer = undefined;
          }
        }
        const abort = () => end();
        client = {
          end,
          send(message) {
            if (controller.desiredSize > 0) controller.enqueue(message);
            else end();
          },
        };
        if (clients.size >= maxViewers) clients.values().next().value.end();
        // Queue the initial snapshots before registering for live events.
        for (const [ch, get] of Object.entries(states)) {
          let value;
          try { value = get(); } catch { value = null; }
          for (const snapshot of Array.isArray(value) ? value : [value]) {
            controller.enqueue(line({ ...(snapshot && typeof snapshot === 'object' ? snapshot : { state: snapshot }), ch }));
          }
        }
        controller.enqueue(line({ ch: 'beat', now: Date.now() }));
        if (signal.aborted) { controller.close(); return; }
        clients.add(client);
        signal.addEventListener('abort', abort, { once: true });
        timer ??= setInterval(() => emit('beat', { now: Date.now() }), beatMs).unref();
      },
      cancel() { client?.end(false); },
    }, { highWaterMark: maxQueued });
    return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' } });
  }
  return { emit, open, close };
}
