// The page's one stream from the server: shared by all who listen, and never held by a page that was left.
import assert from 'node:assert/strict';
import test from 'node:test';

test('one stream for everybody; it ends when the page is left and begins again on the way back', async () => {
  const page = new EventTarget(), real = globalThis.fetch, opened = [];
  globalThis.addEventListener = page.addEventListener.bind(page);
  globalThis.fetch = async (url, { signal }) => {
    let feed; const body = new ReadableStream({ start(c) { feed = c; } }); signal.addEventListener('abort', () => { try { feed.error(new Error('aborted')); } catch { /* read to its end */ } });
    opened.push({ url, signal, say: (x) => feed.enqueue(new TextEncoder().encode(`${JSON.stringify(x)}\n`)) }); return new Response(body);
  };
  const soon = () => new Promise((r) => setTimeout(r, 20));
  try {
    const { on } = await import('../web/js/events.js'), books = [], phones = [], offBook = on('book', (m) => books.push(m.rev)), offPhone = on('phone', (m) => phones.push(m.state)); await soon();
    assert.equal(opened.length, 1); opened[0].say({ ch: 'book', rev: 1 }); opened[0].say({ ch: 'phone', type: 'link', state: 'off' }); await soon(); assert.deepEqual([books, phones], [[1], ['off']]);
    page.dispatchEvent(new Event('pagehide')); assert.equal(opened[0].signal.aborted, true, 'the connection is given back at once');
    const offLate = on('models', () => {}); await new Promise((r) => setTimeout(r, 500)); assert.equal(opened.length, 1, 'a page that was left opens nothing');
    page.dispatchEvent(new Event('pageshow')); await soon(); assert.equal(opened.length, 2); opened[1].say({ ch: 'book', rev: 4 }); await soon(); assert.deepEqual(books, [1, 4], 'what changed meanwhile arrives');
    page.dispatchEvent(new Event('pageshow')); await soon(); assert.equal(opened.length, 2, 'and only once');
    offBook(); offPhone(); offLate(); assert.equal(opened[1].signal.aborted, true, 'nobody listens any more');
  } finally { globalThis.fetch = real; delete globalThis.addEventListener; }
});
