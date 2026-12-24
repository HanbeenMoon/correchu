// A stand-in for YouTube's player: the page behind its address answers to the same messages, so that nothing of a test reaches the internet.
const PAGE = ({ duration, title, error }) => `<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;background:linear-gradient(#35506a,#16222e)"><script>
let state = -1, time = Number(new URLSearchParams(location.search).get('start') || 0), rate = 1, last = performance.now(), heard = false;
const say = (event, info) => parent.postMessage(JSON.stringify({ event, info, id: 1, channel: 'widget' }), '*'), set = (s) => { state = s; say('infoDelivery', { playerState: s, currentTime: time }); };
setInterval(() => { const n = performance.now(); if (state === 1) { time += (n - last) / 1000 * rate; if (time >= ${duration}) { time = ${duration}; set(0); } } last = n; if (heard) say('infoDelivery', { currentTime: time, playbackRate: rate }); }, 100);
const commands = { playVideo() { ${error ? '/* a video that is gone or not allowed here never starts */' : 'set(3); setTimeout(() => set(1), 60);'} }, pauseVideo() { set(2); }, seekTo(s) { time = s; set(state); }, setPlaybackRate(r) { rate = r; }, mute() {}, unMute() {} };
addEventListener('message', (e) => { let m; try { m = JSON.parse(e.data); } catch { return; }
  if (m.event === 'listening' && !heard) { heard = true; say('initialDelivery', { duration: ${duration}, videoData: { title: ${JSON.stringify(title)} }, playerState: state, currentTime: time }); ${error ? `say('onError', ${error});` : ''} }
  if (m.event === 'command') commands[m.func]?.(...(m.args || [])); });
</script>`;

/** From here on the page finds this player instead of the real one. error: a code the real one sends, 100 gone, 150 not allowed elsewhere. */
export async function playVideos(page, { duration = 120, title = 'A video', error = null } = {}) {
  page.playsVideos = true;
  page.onEvent('Fetch.requestPaused', ({ requestId, request }) => {
    if (!request.url.startsWith('https:')) return; // the synthetic person of sim.mjs
    const answer = request.url.startsWith('https://www.youtube-nocookie.com/embed/') ? { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html' }], body: Buffer.from(PAGE({ duration, title, error })).toString('base64') } : null;
    void page.send(answer ? 'Fetch.fulfillRequest' : 'Fetch.failRequest', answer ?? { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
  });
  page.caught = [...(page.caught ?? []), { urlPattern: 'https://*' }]; await page.send('Fetch.enable', { patterns: page.caught });
}
