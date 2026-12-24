// The recorder of docs/film.mjs: time in the page goes on by exactly one picture, two runs give the same film, and the file is what the networks take. Needs ffmpeg.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FLAGS, film, serve } from '../../docs/film.mjs';
import { launch } from './cdp.mjs';

const PAGE = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>
  body { margin: 0; font: 40px sans-serif } video { display: block; height: 480px } i { display: block; width: 40px; height: 40px; background: #c62f12; animation: go 2s linear infinite } @keyframes go { to { transform: translateX(300px) } }
  b { display: block; width: 40px; height: 40px; background: #184da3; transition: transform 1s linear } b.on { transform: translateX(300px) }</style>
  <video src="/web/media/sample.mp4" muted loop autoplay></video><p></p><i></i><b></b><script>
  const seen = globalThis.seen = { frames: 0, ticks: 0, twice: 0 }, b = document.querySelector('b'), p = document.querySelector('p'); let second = 0;
  (function frame(at) { seen.frames++; seen.at = at; p.textContent = Math.round(at); requestAnimationFrame(frame); cancelAnimationFrame(second); second = requestAnimationFrame(() => { seen.twice++; }); })(0);
  setInterval(() => { seen.ticks++; }, 100); setTimeout(() => { b.className = 'on'; seen.on = performance.now(); }, 500); b.addEventListener('transitionend', () => { seen.end = performance.now(); });</script>`;
const folder = await mkdtemp(join(tmpdir(), 'film-')), site = await serve({ '/page': PAGE }), chrome = await launch({ args: [...FLAGS, ...(process.env.APP_CHROME_ARGS?.split(' ') ?? [])] });
try {
  const runs = [];
  for (const out of [join(folder, 'one.mp4'), join(folder, 'two.mp4')]) {
    const page = await chrome.newPage(null), made = await film({ page, url: `${site.url}page`, w: 360, h: 640, scale: 2, seconds: 2, out });
    runs.push({ ...made, now: await page.eval('performance.now()'), seen: await page.eval('seen'), at: await page.eval(`document.querySelector('video').currentTime`), moved: await page.eval(`new DOMMatrix(getComputedStyle(document.querySelector('i')).transform).e`), off: await page.eval('Date.now() - performance.timeOrigin - performance.now()') });
    await page.close();
  }
  const [a, b] = runs; assert.equal(a.same, b.same, 'the same pictures'); assert.equal(a.pictures, 60);
  for (const { now, seen, at, moved, off } of runs) {
    assert.ok(Math.abs(now - 59 * 1000 / 30) < .01, `59 steps and no more: ${now}`); assert.ok(Math.abs(off) < 1.1);
    assert.equal(seen.frames, 60); assert.equal(seen.ticks, 19); assert.equal(seen.twice, 0, 'a frame that was cancelled in the same picture is not called'); assert.equal(seen.on, 500);
    assert.ok(seen.end >= 1500 && seen.end < 1570, `the transition ended at ${seen.end}`); assert.ok(Math.abs(at - now / 1000) < .01, `the film stands at ${at}`); assert.ok(Math.abs(moved - now / 2000 * 300) < 1, `the animation stands at ${moved}`);
  }
  const { streams: [video, audio], format } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', join(folder, 'one.mp4')]));
  assert.deepEqual([video.codec_name, video.profile, video.pix_fmt, video.width, video.height, video.r_frame_rate, video.avg_frame_rate, video.nb_frames, video.color_space, video.color_range, video.start_pts], ['h264', 'High', 'yuv420p', 720, 1280, '30/1', '30/1', '60', 'bt709', 'tv', 0]);
  assert.deepEqual([audio.codec_name, audio.profile, audio.start_pts], ['aac', 'LC', 0]); assert.ok(Math.abs(format.duration - 2) < .05);
  const file = await readFile(join(folder, 'one.mp4')); assert.ok(file.indexOf('moov') < file.indexOf('mdat'), 'the index comes first'); assert.equal(file.indexOf('elst'), -1, 'no edit list');
  console.log('film ok');
} finally { await chrome.close(); site.close(); await rm(folder, { recursive: true, force: true }); }
