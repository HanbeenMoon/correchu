// The video of a movement in one frame: the person's own file, or YouTube's player. Both answer to the same few words, so the run does not care which it is.
// YouTube asks for some things and gets them: nothing is drawn over its player, it is never smaller than 200 by 200, it only plays while it can be seen, and nothing of it is kept.
import { t } from '../../shared/i18n.mjs';
import { pageOf, playerOf, YOUTUBE } from '../../shared/source.mjs';
import { covered, onCover } from './cover.js';
import { el } from './lib.js';
import { icon } from './icons.js';

const STATES = { '-1': 'ready', 0: 'ended', 1: 'playing', 2: 'paused', 3: 'loading', 5: 'ready' };
/** Why a video does not play, in words for the person. */
export const TROUBLE = { gone: '영상이 없어졌거나 비공개예요.', shut: '이 영상은 다른 곳에서 틀 수 없게 돼 있어요.', offline: '영상을 불러오지 못했어요. 인터넷 연결을 보세요.', file: '이 영상 파일은 재생할 수 없어요.' };

/** The person's own file. src: an address of the page itself or a blob. */
function filePlayer(host, { src, start, tell }) {
  const video = el('video.pl-video', { playsinline: true, preload: 'auto', src });
  host.replaceChildren(video); video.muted = true;
  // A video that a browser recorded does not say how long it is until somebody asked for its end. Until that is known nothing plays, and what the search sets off is nobody's business.
  let ready = false, waits = false, from = start;
  const known = (then) => {
    if (Number.isFinite(video.duration)) return then();
    const names = ['durationchange', 'seeked'], look = (e) => { if (e.type !== 'seeked' && !Number.isFinite(video.duration)) return; for (const n of names) video.removeEventListener(n, look); then(); };
    for (const n of names) video.addEventListener(n, look); video.currentTime = 1e7;
  };
  const play = () => { if (!ready) { waits = true; return; } void video.play().catch((e) => { if (e?.name === 'NotAllowedError') tell({ state: 'tap' }); }); }; // any other refusal was a pause that came first
  video.addEventListener('loadedmetadata', () => {
    if (!video.videoWidth) { tell({ state: 'trouble', trouble: 'file' }); return; } // sound without a picture is nothing to follow
    known(() => {
      video.currentTime = from; ready = true;
      tell({ state: 'ready', duration: Number.isFinite(video.duration) ? video.duration : null, tall: video.videoHeight > video.videoWidth, ratio: video.videoWidth / video.videoHeight }); if (waits) play();
    });
  });
  for (const [name, state] of [['playing', 'playing'], ['pause', 'paused'], ['ended', 'ended'], ['waiting', 'loading']]) video.addEventListener(name, () => { if (ready) tell({ state }); });
  video.addEventListener('timeupdate', () => { if (ready) tell({ time: video.currentTime }); });
  video.addEventListener('error', () => tell({ state: 'trouble', trouble: 'file' }));
  return {
    video, play, pause() { waits = false; video.pause(); }, seek(s) { from = s; if (ready) video.currentTime = s; }, rate: (r) => { video.playbackRate = video.defaultPlaybackRate = r; }, mute: (m) => { video.muted = m; }, time: () => (ready ? video.currentTime : from),
    free() { video.pause(); video.removeAttribute('src'); video.load(); },
  };
}

/** YouTube's player, spoken to with messages alone: none of its scripts runs in the app's page. */
function youtubePlayer(host, { source, inApp, tell, gate }) {
  const frame = el('iframe.pl-video', { title: t`유튜브 영상`, allow: 'autoplay; encrypted-media', referrerpolicy: 'strict-origin-when-cross-origin', sandbox: 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation' });
  let heard = 0, time = source.start ?? 0, at = 0, playing = false, rate = 1, freed = false; const queue = [];
  if ('credentialless' in frame) frame.credentialless = true; // it neither sees nor leaves a cookie
  const post = (m) => frame.contentWindow?.postMessage(JSON.stringify({ ...m, id: 1, channel: 'widget' }), YOUTUBE.origin);
  const say = (func, ...args) => { if (heard) post({ event: 'command', func, args }); else queue.push([func, args]); };
  const onMessage = (e) => {
    if (e.source !== frame.contentWindow || e.origin !== YOUTUBE.origin) return;
    let m; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (m?.event === 'onError') { tell({ state: 'trouble', trouble: m.info === 100 ? 'gone' : [101, 150, 153].includes(m.info) ? 'shut' : 'offline' }); return; }
    if (!heard) { heard = performance.now(); clearInterval(knock); tell({ state: 'ready' }); for (const [func, args] of queue.splice(0)) say(func, ...args); }
    const i = m?.info; if (!i || typeof i !== 'object') return; const more = {};
    if (Number.isFinite(i.currentTime)) { time = i.currentTime; at = performance.now(); more.time = time; }
    if (Number.isFinite(i.playbackRate)) rate = i.playbackRate;
    if (Number.isFinite(i.duration) && i.duration > 0) more.duration = i.duration;
    if (typeof i.videoData?.title === 'string' && i.videoData.title) more.title = i.videoData.title.slice(0, 200);
    if (i.playerState !== undefined && STATES[i.playerState]) { more.state = STATES[i.playerState]; playing = more.state === 'playing'; }
    if (Object.keys(more).length) tell(more);
  };
  let tries = 0; const knock = setInterval(() => { if (freed) return; if (++tries > 60) { clearInterval(knock); tell({ state: 'trouble', trouble: 'offline' }); return; } post({ event: 'listening' }); }, 250);
  addEventListener('message', onMessage);
  void Promise.resolve(gate(true)).then(() => { if (freed) return; frame.src = playerOf(source, { inApp }); host.replaceChildren(frame); });
  say('mute');
  return {
    play: () => say('playVideo'), pause: () => say('pauseVideo'), seek: (s) => { time = s; at = performance.now(); say('seekTo', s, true); }, rate: (r) => say('setPlaybackRate', r), mute: (m) => say(m ? 'mute' : 'unMute'),
    time: () => (playing ? time + (performance.now() - at) / 1000 * rate : time),
    free() { freed = true; clearInterval(knock); removeEventListener('message', onMessage); frame.remove(); void gate(false); },
  };
}

/**
 * Plays the part of a video that belongs to a movement, over and over.
 * source: see shared/source.mjs. file: the address of an own video. inApp: inside the Mac app. onChange(now): { state, time, duration, title, tall, ratio, trouble }.
 * roam: whoever goes past the end of the part by hand may stay there, for choosing another end.
 * state: 'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'tap' (the device wants a tap on the video first) | 'trouble'.
 */
export function createPlayer(host, source, { file = null, inApp = Boolean(globalThis.shell?.player), loop = true, roam = false, onChange = () => {} } = {}) {
  const now = { state: 'loading', time: source.start ?? 0, duration: null, title: '', tall: Boolean(source.tall), ratio: null, trouble: null }; let start = source.start ?? 0, end = source.end ?? null;
  // held: it was playing when the window went out of sight. hushed: told to stop, though the player has not said yet that it did.
  let wanted = false, freed = false, asked = 0, held = false, hushed = false;
  const tell = (more) => {
    if (freed) return; if (more.state && !(more.state === 'playing' && now.state === 'playing')) hushed = false;
    const was = now.time; Object.assign(now, more); if (more.state === 'ready' && asked) asked = performance.now(); // it can only obey from here on
    if (loop && wanted && !held && (more.state === 'ended' || (end !== null && now.state === 'playing' && now.time >= end && (!roam || (was < end && now.time - was < 2))))) { back.seek(start); back.play(); now.time = start; now.state = 'playing'; }
    if (now.state === 'playing') { asked = 0; now.trouble = null; }
    onChange(now);
  };
  const back = source.kind === 'file' ? filePlayer(host, { src: file, start, tell }) : youtubePlayer(host, { source, inApp, tell, gate: (on) => globalThis.shell?.player?.(on) });
  if (source.rate) back.rate(source.rate);
  // A phone lets a page start a video only after a tap on the video itself. Nobody says so, it just does not start.
  const watch = setInterval(() => { if (wanted && asked && performance.now() - asked > 2500 && ['ready', 'paused'].includes(now.state)) { asked = 0; tell({ state: 'tap' }); } }, 500);
  function play() { wanted = true; hushed = false; if (covered()) { held = true; return; } asked = performance.now(); back.play(); }
  // Whoever pauses it meanwhile, as a visit does, also starts it again; then nothing is held here. It may also have been started or stopped in YouTube's own player.
  const uncover = onCover((hidden) => {
    if (hidden) { held = !hushed && (now.state === 'playing' || (wanted && (asked > 0 || now.state === 'loading'))); if (held) { asked = 0; back.pause(); } return; }
    if (!held) return; held = false; if (now.state === 'ended') back.seek(start); play();
  });
  return {
    now, video: back.video ?? null,
    play, pause() { wanted = held = false; hushed = true; asked = 0; back.pause(); },
    /** To the beginning of the part, and on. */
    restart() { back.seek(start); play(); },
    /** Another part of the same video. */
    part(next) { start = next.start ?? 0; end = next.end ?? null; },
    seek(s) { now.time = s; back.seek(s); }, rate: (r) => back.rate(r), mute: (m) => back.mute(m), time: () => back.time(),
    free() { if (freed) return; freed = true; clearInterval(watch); uncover(); back.free(); host.replaceChildren(); },
  };
}

/** Asked once, before the first video of YouTube: from here on YouTube learns that somebody watches it. yes(): remembered by whoever shows this. open(url): in the person's own browser. */
export function askYoutube(source, { yes, open }) {
  const link = (text, url) => el('button.btn.bare', { type: 'button', onclick: () => open(url) }, text);
  return el('div.pl-ask', {}, icon('play', 32), el('strong', { text: t`유튜브에서 영상을 불러올까요?` }), el('p', { text: t`틀면 유튜브가 이 기기의 인터넷 주소와 본 영상을 알게 돼요. 내 기록은 보내지 않아요.` }),
    el('div.row', {}, el('button.btn.main', { type: 'button', onclick: yes }, t`불러오기`), link(t`유튜브에서 보기`, pageOf(source))), el('div.row', {}, link(t`유튜브 약관`, YOUTUBE.terms), link(t`개인정보`, YOUTUBE.privacy)));
}
/** A video whose site lends no player: it opens where it lives. */
export const linkCard = (source, { site, open }) => el('div.pl-ask', {}, icon('out', 32), el('strong', { text: site ? t`${site}에서 열려요` : t`원래 자리에서 열려요` }), el('p', { text: t`이 사이트의 영상은 앱 안에서 틀 수 없어요. 내려받을 수 있는 영상이면 파일로 넣어 보세요.` }), el('button.btn.main', { type: 'button', onclick: () => open(pageOf(source)) }, t`원본 열기`));
