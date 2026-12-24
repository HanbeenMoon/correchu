// Adding a movement of one's own and finding it again. Tools: app.browser.mjs.
export default ({ KNOWN, scene, title, playVideos, assert }) => ({
  /** YouTube's player answers to the same few words as a file. A stand-in plays its part here: the real one shows only a minute to a browser without a window. */
  own_player: scene({ config: KNOWN }, async (app) => {
    const p = await app.page({ sim: false }); await playVideos(p, { duration: 40 }); await p.open('#/moves'); await title(p, '동작 ');
    await p.eval(`(async () => {
      const { createPlayer } = await import('/js/player.js'), host = Object.assign(document.createElement('div'), { className: 'pl', style: 'width:480px;height:270px' }); document.querySelector('#view').replaceChildren(host);
      globalThis.__states = []; globalThis.__player = createPlayer(host, { kind: 'youtube', ref: 'aaaaaaaaaaa', start: 10, end: 12, rate: 0.5 }, { onChange: (n) => { if (__states.at(-1) !== n.state) __states.push(n.state); } }); __player.play();
    })()`);
    await p.waitFor(`__player.now.state === 'playing' && __player.now.time > 10.6`, { label: 'the part that was asked for' });
    assert.equal(await p.eval('__player.now.title'), 'A video'); assert.equal(await p.eval('__player.now.duration'), 40);
    await p.waitFor(`__player.now.time > 11.6`); await p.waitFor(`__player.now.time < 10.6 && __player.now.state === 'playing'`, { label: 'the beginning of the part again' });
    await p.eval('__player.pause()'); await p.waitFor(`__player.now.state === 'paused'`);
    await p.eval('__player.free()'); assert.equal(await p.eval(`document.querySelectorAll('iframe').length`), 0);
    app.clean(/youtube-nocookie/);
  }),
  own_player_shut: scene({ config: KNOWN }, async (app) => {
    const p = await app.page({ sim: false }); await playVideos(p, { error: 150 }); await p.open('#/moves'); await title(p, '동작 ');
    await p.eval(`(async () => { const { createPlayer } = await import('/js/player.js'), host = document.createElement('div'); document.querySelector('#view').replaceChildren(host); globalThis.__player = createPlayer(host, { kind: 'youtube', ref: 'aaaaaaaaaaa' }); __player.play(); })()`);
    await p.waitFor(`__player.now.trouble === 'shut'`); await p.eval('__player.free()'); app.clean(/youtube-nocookie/);
  }),
});
