// Beeps and spoken cues. The app speaks with recordings of its own (web/voice, made by tools/voice). A text without recordings, or a voice
// of the computer that was chosen in the settings, goes to the system. Nothing is sent anywhere.
import { getLang } from '../../shared/i18n.mjs';
import { cut } from '../../shared/spoken.mjs';

/** The computer's voice to start with in each language: the ones a Mac has from the first day. */
const FIRST = { ko: /Yuna|유나/, en: /Samantha|Alex|Daniel/ };
/** Quiet between two recordings, in seconds: after a sentence, and inside a list. */
const PAUSE = Object.freeze({ sentence: 0.22, comma: 0.08 });

export function createAudio({ config = {} } = {}) {
  let ctx = null, muted = Boolean(config.muted), voice = null;
  const synth = window.speechSynthesis;

  const speakers = () => (synth?.getVoices() ?? []).filter((v) => v.lang?.startsWith(getLang()) && v.localService);
  function findVoice() {
    const all = speakers();
    voice = all.find((v) => v.name === config.voice) ?? all.find((v) => FIRST[getLang()].test(v.name)) ?? all[0] ?? null;
    return voice;
  }
  findVoice();
  synth?.addEventListener?.('voiceschanged', findVoice);

  // ---- the recordings: one file with all sounds of a language, and an index of [start, length] in bytes
  const packs = {}, gone = {};
  function loadPack(lang = getLang()) {
    const get = async (type, how) => { const r = await fetch(`/web/voice/${lang}.${type}`); if (!r.ok) throw new Error(`voice ${r.status}`); return r[how](); };
    return packs[lang] ??= Promise.all([get('json', 'json'), get('bin', 'arrayBuffer')]).then(([{ clips }, data]) => ({ clips, data })).catch(() => { gone[lang] = true; return null; }); // the computer's voice takes over
  }
  /** Whether the app's own voice is the one to use. */
  const own = () => !gone[getLang()] && !(config.voice && voice?.name === config.voice);

  let line = Promise.resolve(), turn = 0, waiting = 0, stopSound = () => {}; // line: what is said in order. turn: a new one with every interruption, so that older texts drop out
  function silence() { turn++; stopSound(); synth?.cancel(); }

  /** The recordings of a text, or null when the text needs the system's voice. */
  async function recorded(text) {
    if (!own() || ctx?.state !== 'running') return null;
    const pack = await loadPack(), pieces = pack && cut(text, (key) => Object.hasOwn(pack.clips, key));
    return pieces && Promise.all(pieces.map(async ({ key, more }) => { const [from, size] = pack.clips[key]; return { more, buffer: await ctx.decodeAudioData(pack.data.slice(from, from + size)) }; })).catch(() => null);
  }
  /** Ends by the clock, not by the sound's own event: that one never comes when the sound device is taken away. */
  const play = (sounds) => new Promise((resolve) => {
    const out = ctx.createGain(), begin = ctx.currentTime + 0.01; out.gain.value = config.volume ?? 1; out.connect(ctx.destination);
    let at = begin, timer = 0;
    const nodes = sounds.map(({ buffer, more }, i) => { const n = ctx.createBufferSource(); n.buffer = buffer; n.connect(out); n.start(at); at += buffer.duration + (i === sounds.length - 1 ? 0 : more ? PAUSE.comma : PAUSE.sentence); return n; });
    const end = () => { clearTimeout(timer); stopSound = () => {}; resolve(true); };
    stopSound = () => { const t = ctx.currentTime; out.gain.setValueAtTime(out.gain.value, t); out.gain.linearRampToValueAtTime(0, t + 0.015); for (const n of nodes) n.stop(t + 0.02); end(); }; // faded, or it clicks
    timer = setTimeout(end, (at - begin) * 1000 + 30);
  });
  const system = (text, rate) => (!voice ? false : new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice; u.lang = voice.lang; u.rate = config.rate ?? rate; u.volume = config.volume ?? 1;
    const end = () => { clearTimeout(timer); stopSound = () => {}; resolve(true); }, timer = setTimeout(end, 1500 + text.length * 260); // some voices never report the end
    stopSound = end; u.onend = end; u.onerror = end; synth.speak(u);
  }));

  /** Must run inside a click or key press once, or the browser keeps sound off. */
  async function unlock() {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (own()) void loadPack();
    if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1000))]); // without a click a browser never answers
    return ctx.state === 'running';
  }
  function tone(freq, ms, { gain = 0.22, at = 0, type = 'sine' } = {}) {
    if (muted || !ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain * (config.volume ?? 1), t + 0.01);
    g.gain.setValueAtTime(gain * (config.volume ?? 1), t + ms / 1000 - 0.03); g.gain.linearRampToValueAtTime(0.0001, t + ms / 1000);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + ms / 1000 + 0.02);
  }

  return {
    unlock,
    get muted() { return muted; },
    set muted(v) { muted = v; if (v) silence(); },
    get hasVoice() { return own() || Boolean(voice); },
    /** Whether a correction can be spoken. Where it cannot, a sound stands in for it. */
    get speaks() { return config.speak !== false && (own() || Boolean(voice)); },
    /** The computer's voices. `voice` is the one in use, '' for the app's own. */
    voices: () => speakers().map((v) => v.name), get voice() { return own() ? '' : voice?.name ?? ''; },
    configure(next) { config = { ...config, ...next }; findVoice(); },
    count: () => tone(660, 110),
    start: () => tone(990, 260),
    done: () => { tone(784, 110); tone(1047, 200, { at: 0.13 }); },
    fix: () => tone(440, 130, { type: 'triangle', gain: 0.28 }),
    tick: () => tone(880, 45, { gain: 0.1 }),
    warn: () => { tone(330, 200, { type: 'square', gain: 0.12 }); tone(330, 200, { at: 0.28, type: 'square', gain: 0.12 }); },
    beat: (up) => tone(up ? 784 : 523, 90),
    breath: (dir) => tone(dir === 'in' ? 392 : 294, 180, { gain: 0.12 }),
    /** Speaks after what is being said, and resolves when done. interrupt drops what is being said. */
    say(text, { interrupt = false, rate = 1.08 } = {}) {
      if (muted || config.speak === false || !text || !(own() || voice)) return Promise.resolve(false);
      if (interrupt) silence();
      const mine = turn; waiting++;
      return line = line.then(async () => {
        if (mine !== turn) return true;
        const sounds = await recorded(text);
        return mine !== turn ? true : sounds ? play(sounds) : system(text, rate);
      }).finally(() => { waiting--; });
    },
    hush: silence,
    speaking: () => waiting > 0,
  };
}
