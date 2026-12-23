#!/usr/bin/env python3
"""Records the app's own voice: web/voice/{ko,en}.{bin,json}. Needs an NVIDIA card with 12 GB, ffmpeg with libopus, llama.cpp, and 15 GB in a folder W outside this repository.

  uv venv --python 3.12 $W/venv && uv pip install -p $W/venv torch==2.8.0 torchaudio==2.8.0 --index-url https://download.pytorch.org/whl/cu128 && uv pip install -p $W/venv -r tools/voice/requirements.txt
  $W/venv/bin/hf download Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice --revision 0c0e3051f131929182e2c023b9537f8b1c68adfe --local-dir $W/tts && $W/venv/bin/hf download prj-beatrice/utmos22-torch-native --revision eecd3e6e7ad9dd794308a4338c3ac7cb34691af9 --local-dir $W/utmos22
  $W/venv/bin/hf download ggml-org/Qwen3-ASR-1.7B-GGUF --revision 3b2c29585c2180452ccb14d3b6b58127f352400d --include '*Q8_0*' --local-dir $W/asr
  llama-server -m $W/asr/Qwen3-ASR-1.7B-Q8_0.gguf --mmproj $W/asr/mmproj-Qwen3-ASR-1.7B-Q8_0.gguf -ngl 99 -c 2048 --port 18471 &
  $W/venv/bin/python tools/voice/make.py $W

Every sentence is rendered with several seeds. A recogniser writes each take down again; takes that say something else, are too fast, too slow or
out of the voice's own pitch drop out, and of the rest the most natural one is kept. Takes stay in $W/takes: a changed sentence costs one new recording.
"""
import argparse, functools, hashlib, json, os, re, subprocess, sys, unicodedata, urllib.request, uuid, warnings
from pathlib import Path
import librosa, numpy as np, pyloudnorm, soundfile as sf, torch

warnings.filterwarnings('ignore')
HERE = Path(__file__).resolve().parent
VOICE = {
    'ko': dict(language='Korean', speaker='Sohee', instruct='', pace=5.0),
    'en': dict(language='English', speaker='Aiden', instruct='Speak calmly and warmly, a little slowly, like a kind exercise teacher.', pace=3.8),
}
TAKES, MOST, BATCH = 3, 16, 16
RATE, LUFS, PEAK, COUNT_MAX = 24000, -18.0, -3.0, 0.68  # the peak before coding: Opus adds up to 1.5 dB


# ---- words: numbers as they are said, and texts as they sound

SINO, NATIVE, TENS = '영일이삼사오육칠팔구', ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉'], ['', '열', '스물', '서른', '마흔', '쉰']
ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()


def number(n, lang):
    if lang == 'en':
        return ONES[n] if n < 20 else ['twenty', 'thirty', 'forty', 'fifty'][n // 10 - 2] + (f'-{ONES[n % 10]}' if n % 10 else '')
    return SINO[n] if n < 10 else (SINO[n // 10] if n > 19 else '') + '십' + (SINO[n % 10] if n % 10 else '')


def aloud(text, lang):
    """The text with nothing left to read in two ways."""
    text = re.sub(r'(\d+)(초|도)', r'\1 \2', text)
    text = re.sub(r'\bcm\b', '센티미터' if lang == 'ko' else 'centimeter', text)
    text = re.sub(r'\d+', lambda m: number(int(m[0]), lang), text)
    return text[0].upper() + text[1:]


FINAL, FIRST = 'ᆨᆩᆫᆮᆯᆷᆸᆺᆻᆽᆾᆿᇀᇁ', 'ᄀᄁᄂᄃᄅᄆᄇᄉᄊᄌᄎᄏᄐᄑ'


def sound(text, lang):
    """Letters that sound the same are the same: 세 / 새, 낮게 / 낫게, 목 앞은 / 목 아픈, 앉고 / 안고, 세 번 해요 / 세 번에요."""
    text = re.sub(r"[\s.,:;!?~…'’\"。，？！\-]", '', text.lower())
    if lang == 'en':
        return re.sub(r'(.)\1+', r'\1', text)  # Hips stay / Hip stay
    text = unicodedata.normalize('NFD', text)
    for two, one, next_ in [('ᆬ', 'ᆫ', 'ᄌ'), ('ᆭ', 'ᆫ', 'ᄋ'), ('ᆰ', 'ᆨ', 'ᄀ'), ('ᆱ', 'ᆷ', 'ᄆ'), ('ᆲ', 'ᆯ', 'ᄇ'), ('ᆶ', 'ᆯ', 'ᄋ'), ('ᆹ', 'ᆸ', 'ᄉ')]:
        text = text.replace(two + 'ᄋ', one + next_).replace(two, one)
    text = re.sub('([ᆫᆯᆷᆼ])ᄒ', r'\1ᄋ', text)
    for end, to in zip('ᆨᆮᆸ', 'ᄏᄐᄑ'):
        text = text.replace(end + 'ᄒ', to)
    text = re.sub(f'([{FINAL}])ᄋ', lambda m: FIRST[FINAL.index(m[1])], text)
    for same, by in [('ᅢᅴ', 'ᅦ'), ('ᅤ', 'ᅨ'), ('ᅫᅬ', 'ᅰ'), ('ᆺᆻᆽᆾᇀᇂ', 'ᆮ'), ('ᆩᆿ', 'ᆨ'), ('ᇁ', 'ᆸ')]:
        text = re.sub(f'[{same}]', by, text)
    return text


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        last, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            last, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, last + (x != y))
    return row[-1]


def errors(text, heard, lang):
    """Letters heard wrong. The recogniser writes numbers in figures, which can be read two ways in Korean."""
    native = lambda m: TENS[int(m[0]) // 10] + NATIVE[int(m[0]) % 10] if 0 < int(m[0]) < 60 else m[0]
    ways = {aloud(heard, lang) if heard else ''} | ({re.sub(r'\d+', native, heard)} if lang == 'ko' else set())
    if lang == 'ko':
        ways |= {re.sub('(하나|둘|셋|넷|스물)(?= ?번)', lambda m: dict(하나='한', 둘='두', 셋='세', 넷='네', 스물='스무')[m[0]], w) for w in ways}
    return min(distance(sound(text, lang), sound(w, lang)) for w in ways)


def syllables(text, lang):
    if lang == 'ko':
        return len(re.findall('[가-힣]', text))
    return sum(max(1, len(re.findall('[aeiouy]+', re.sub('(?<![aeiouyl])e$', '', w)))) for w in re.findall("[a-z']+", text.lower()))


# ---- sound

def trim(x):
    """From just before the first sound to just after the last one."""
    hop = RATE // 200
    level = librosa.feature.rms(y=x, frame_length=4 * hop, hop_length=hop, center=False)[0]
    on = np.flatnonzero(level > max(level.max() * 0.02, 5e-4))
    return x[:0] if not len(on) else x[max(0, on[0] * hop - RATE // 100): (on[-1] + 4) * hop + RATE // 25]


def master(x):
    """Equal loudness, held under the peak by a short dip of the volume, 5 ms fades."""
    meter = pyloudnorm.Meter(RATE)
    for _ in range(3):
        x = x * 10 ** ((LUFS - meter.integrated_loudness(np.tile(x, int(np.ceil(2 * RATE / len(x)))))) / 20)  # the meter needs more than a short word
        need, w = np.minimum(1, 10 ** (PEAK / 20) / np.maximum(np.abs(x), 1e-9)), RATE // 200
        low = np.lib.stride_tricks.sliding_window_view(np.pad(need, w, constant_values=1), 2 * w + 1).min(1)
        smooth = np.hanning(w + 2)[1:-1]
        x = x * np.convolve(np.pad(low, w // 2, mode='edge'), smooth / smooth.sum(), 'valid')[:len(x)]
    fade = np.linspace(0, 1, RATE // 200)
    x[:len(fade)] *= fade
    x[-len(fade):] *= fade[::-1]
    return x.astype(np.float32)


def ffmpeg(x, *how):
    return subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', *how, '-'], input=x.tobytes(), capture_output=True, check=True).stdout


def quicker(x, by):
    return np.frombuffer(ffmpeg(x, '-af', f'atempo={by:.3f}', '-f', 'f32le'), dtype=np.float32)


def opus(x):
    return ffmpeg(x, '-c:a', 'libopus', '-b:a', '32k', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-f', 'ogg')


def parts(x, n):
    """A row of n words, cut at its n - 1 longest rests. None when the rests do not stand out."""
    hop = RATE // 200
    level = librosa.feature.rms(y=x, frame_length=4 * hop, hop_length=hop, center=False)[0]
    quiet = np.concatenate([[False], level < level.max() * 0.04, [False]])
    edges = np.flatnonzero(np.diff(quiet.astype(int))).reshape(-1, 2)
    rests = sorted((b - a, a, b) for a, b in edges if a and b < len(level))[::-1]
    if len(rests) < n - 1 or rests[n - 2][0] < 16 or len(rests) >= n and rests[n - 1][0] > 0.6 * rests[n - 2][0]:
        return None
    cuts = [0, *sorted((a + b) // 2 * hop for _, a, b in rests[:n - 1]), len(x)]
    return [trim(x[a:b]) for a, b in zip(cuts, cuts[1:])]


# ---- judges

def hear(path, lang, url):
    cut = uuid.uuid4().hex
    field = lambda name, value, more='': f'--{cut}\r\nContent-Disposition: form-data; name="{name}"{more}\r\n\r\n'.encode() + value + b'\r\n'
    body = field('model', b'asr') + field('language', lang.encode()) + field('temperature', b'0') + field('file', Path(path).read_bytes(), '; filename="a.wav"') + f'--{cut}--\r\n'.encode()
    request = urllib.request.Request(f'{url}/v1/audio/transcriptions', body, {'Content-Type': f'multipart/form-data; boundary={cut}'})
    return re.sub('^.*<asr_text>', '', json.load(urllib.request.urlopen(request, timeout=300))['text'], flags=re.S).strip()


def pitch(x):
    f, e = librosa.yin(x, fmin=80, fmax=450, sr=RATE), librosa.feature.rms(y=x)[0]
    return float(np.median(f[:len(e)][e[:len(f)] > e.max() * 0.3]))


def load(work, name):
    sys.path.insert(0, str(work))
    if name == 'utmos22':
        from utmos22.modeling_utmos22 import UTMOS22Model
        return UTMOS22Model.from_pretrained(work / name).eval().cuda()
    from qwen_tts import Qwen3TTSModel
    torch.cuda.set_per_process_memory_fraction(0.65)
    return Qwen3TTSModel.from_pretrained(str(work / name), device_map='cuda:0', dtype=torch.bfloat16, attn_implementation='sdpa')


# ---- takes

class Studio:
    def __init__(self, work, url):
        self.work, self.url, self.book = work, url, work / 'takes.json'
        self.notes = json.loads(self.book.read_text()) if self.book.exists() else {}
        for name, take in self.notes.items():
            take['errors'] = max((errors(take['said'], heard, name[:2]) for heard in take['heard']), default=99)
        (work / 'takes').mkdir(exist_ok=True)

    tts = functools.cached_property(lambda self: load(self.work, 'tts'))
    mos = functools.cached_property(lambda self: load(self.work, 'utmos22'))

    def name(self, lang, said, seed):
        return f"{lang}-{hashlib.sha256(json.dumps([said, VOICE[lang]], ensure_ascii=False).encode()).hexdigest()[:16]}-{seed}"

    def takes(self, lang, said):
        return [self.notes[n] for n in (self.name(lang, said, s) for s in range(MOST)) if n in self.notes]

    def record(self, lang, texts, seed):
        """One new take of each text. Texts of a length go together, since a batch lasts as long as its longest."""
        texts = sorted(texts, key=len)
        for at in range(0, len(texts), BATCH):
            batch = texts[at:at + BATCH]
            sounds, rate = self.speak(lang, batch, 1000 * seed + at)
            for said, x in zip(batch, sounds):
                assert rate == RATE
                name = self.name(lang, said, seed)
                self.notes[name] = self.judge(lang, said, trim(np.asarray(x, dtype=np.float32)), self.work / 'takes' / f'{name}.wav')
            self.book.write_text(json.dumps(self.notes, ensure_ascii=False, indent=0))
            print(f'{lang} seed {seed}: {min(at + BATCH, len(texts))} / {len(texts)}', flush=True)

    def speak(self, lang, batch, seed):
        v, n = VOICE[lang], len(batch)
        torch.manual_seed(seed)
        try:
            return self.tts.generate_custom_voice(text=batch, language=[v['language']] * n, speaker=[v['speaker']] * n, instruct=[v['instruct']] * n,
                                                  max_new_tokens=40 + 5 * max(syllables(x, lang) for x in batch))  # 12.5 a second
        except torch.OutOfMemoryError:  # somebody else uses the card as well
            if n == 1:
                raise
        finally:
            torch.cuda.empty_cache()
        half = [self.speak(lang, part, seed) for part in (batch[:n // 2], batch[n // 2:])]
        return half[0][0] + half[1][0], half[0][1]

    def listen(self, path, x, lang):
        """Twice, as it is and as it ships: a take that is only just understood once is not good."""
        shipped = path.with_suffix('.ogg')
        shipped.write_bytes(opus(np.pad(x * 0.4, (0, RATE // 3))))
        again = path.with_suffix('.again.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', shipped, again], check=True)
        heard = [hear(path, lang, self.url), hear(again, lang, self.url)]
        shipped.unlink()
        again.unlink()
        return heard

    def judge(self, lang, said, x, path):
        n = said.count('. ') + 1
        pieces = parts(x, n) if n > 1 else [x]
        longest = max(map(len, pieces)) / RATE - 0.05 if n > 1 and pieces else 0
        if COUNT_MAX < longest < 1.4 * COUNT_MAX:  # a count has to fit into the movement
            pieces = parts(quicker(x, longest / COUNT_MAX * 1.02), n)
        if not pieces or min(map(len, pieces)) < RATE // 10:
            return dict(file=path.name, said=said, heard=[], errors=99, mos=0, sec=[99], pace=0, pitch=[1])
        pieces, rest = [master(p) for p in pieces], np.zeros(RATE // 5, dtype=np.float32)
        x = np.concatenate([rest, *(y for p in pieces for y in (p, rest))])
        sf.write(path, x, RATE)
        heard = self.listen(path, x, lang)
        with torch.inference_mode():
            mos = float(self.mos(torch.from_numpy(x)[None].cuda(), sampling_rate=RATE).scores[0])
        sec, at = [len(p) / RATE - 0.05 for p in pieces], np.cumsum([len(rest)] + [len(p) + len(rest) for p in pieces])  # sec: without the quiet that trim leaves
        return dict(file=path.name, said=said, heard=heard, errors=max(errors(said, h, lang) for h in heard), mos=mos, sec=sec, pace=syllables(said, lang) / sum(sec), pitch=[pitch(p) for p in pieces],
                    cut=[[int(a), int(a) + len(p)] for a, p in zip(at, pieces)])


off = lambda take, middle: max(abs(12 * np.log2(p / middle)) for p in take['pitch'])


def faults(take, lang, middle):
    """What keeps a take out. middle: the pitch of this voice."""
    pace, n, row = VOICE[lang]['pace'], syllables(take['said'], lang), '. ' in take['said']
    return [name for name, bad in dict(
        words=take['errors'] > 0,
        slow=take['pace'] < pace * (0.7 if n >= 8 else 0.35), fast=not row and take['pace'] > pace * (1.3 if n >= 8 else 1.5),
        pitch=off(take, middle) > (6 if row else 4),
        count=row and max(take['sec']) > COUNT_MAX,
    ).items() if bad]


def main():
    arg = argparse.ArgumentParser()
    arg.add_argument('work', type=Path)
    arg.add_argument('--asr', default='http://127.0.0.1:18471')
    arg.add_argument('--lang', choices=list(VOICE))
    arg = arg.parse_args()
    studio, lists = Studio(arg.work.resolve(), arg.asr), json.loads(subprocess.run(['node', HERE / 'list.mjs'], capture_output=True, check=True, text=True).stdout)
    for lang in [arg.lang] if arg.lang else VOICE:
        said = {key: aloud(text, lang) for key, text in lists[lang].items()}
        numbers = [aloud(f"{TENS[n // 10] + NATIVE[n % 10] if lang == 'ko' else n}.", lang) for n in range(1, 60)]
        numbers = [x for x in numbers if x in said.values()]
        rows = {x: (' '.join(numbers[at:at + 5]), i) for at in range(0, len(numbers), 5) for i, x in enumerate(numbers[at:at + 5])}  # counted in one breath, so that they sound alike
        where = {key: rows.get(x, (x, 0)) for key, x in said.items()}
        texts = sorted({text for text, _ in where.values()})
        middle = lambda: float(np.median([p for x in texts for t in studio.takes(lang, x) if not t['errors'] for p in t['pitch']] or [200]))
        for seed in range(MOST):
            now = middle()
            good = lambda x: any(not faults(t, lang, now) for t in studio.takes(lang, x))
            need = [x for x in texts if studio.name(lang, x, seed) not in studio.notes and (seed < TAKES or not good(x))]
            if need:
                studio.record(lang, need, seed)
        pack(lang, where, texts, studio, middle())


def pack(lang, where, texts, studio, middle):
    worth = lambda t: (-len(faults(t, lang, middle)), -t['errors'], t['mos'] - 0.15 * off(t, middle) - 0.2 * abs(t['pace'] - VOICE[lang]['pace']))
    best, place, index, data = {x: max(studio.takes(lang, x), key=worth) for x in texts}, {}, {}, b''
    for key, at in where.items():
        if at not in place:
            take = best[at[0]]
            a, b = take['cut'][at[1]]
            sound = opus(master(trim(sf.read(studio.work / 'takes' / take['file'], dtype='float32')[0][a:b])))
            place[at] = [len(data), len(sound)]
            data += sound
        index[key] = place[at]
    out = HERE.parent.parent / 'web/voice'
    out.mkdir(exist_ok=True)
    (out / f'{lang}.bin').write_bytes(data)
    (out / f'{lang}.json').write_text(json.dumps(dict(lang=lang, voice=f"Qwen3-TTS 1.7B CustomVoice, {VOICE[lang]['speaker']}", clips=index), ensure_ascii=False, separators=(',', ':')) + '\n')
    all_, bad = list(best.values()), [t for t in best.values() if faults(t, lang, middle)]
    print(f"{lang}: {len(index)} texts, {len(place)} clips, {len(data) / 1e6:.2f} MB, {sum(sum(t['sec']) for t in all_):.0f} s; naturalness {np.mean([t['mos'] for t in all_]):.2f}, pitch {middle:.0f} Hz; "
          f"{sum(bool(faults(studio.takes(lang, x)[0], lang, middle)) for x in texts)} of {len(texts)} first takes had a fault, {sum(len(studio.takes(lang, x)) > TAKES for x in texts)} needed more than {TAKES} takes")
    for t in bad:
        print('  the best of its takes, but:', *faults(t, lang, middle), '|', t['said'], '|', ' / '.join(t['heard']), '|', *(round(x, 2) for x in t['sec']))


if __name__ == '__main__':
    main()
