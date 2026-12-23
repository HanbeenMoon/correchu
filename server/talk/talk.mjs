import { EXERCISE } from '../../shared/exercises.mjs';
import { getLang, t } from '../../shared/i18n.mjs';
import { METRICS } from '../../shared/metric-defs.mjs';
import { LENGTHS } from '../../shared/plan.mjs';
import { changeSay, changesFor, endSay, factLines, personalAnswer, readPerson, visitAnswer, wishedChange } from './facts.mjs';
import { after, before, givesOrders, otherActivity, tidy } from './guard.mjs';
import { GEAR_WORDS, PAGES, areasIn, fitsMove, library, missing, moveSay, movesFor, movesNamed, onlyManner, partOf, plainly, search, suggests, withoutAreas } from './library.mjs';
import { LIMITS, answerGrammar, buildPrompt, inputText } from './prompts.mjs';
import { createRunner } from './runner.mjs';

const POINTS = /이거|이건|이게|요거|그거|그건|이 ?(?:동작|운동|자세)|그 ?(?:동작|운동|자세)|\b(?:this|that|it)\b/i, THAT_DAY = /이거|이건|이 ?(?:기록|날|운동|결과)|이날|그 ?날|뭐 ?했|오늘|전과 후|전후|\b(?:this|today|before and after|how did (?:it|that|i))\b/i;
const ACHES = /뻐근|결리|결려|뭉치|뭉친|뭉쳤|뭉침|뻣뻣|찌뿌둥|\b(?:stiff|tight|tense)\b/i, MOVES = /운동|동작|스트레칭|\b(?:exercises?|moves?|stretch\w*)\b/i, CHOICE = /운동|동작|스트레칭|뭐|추천|할 수|하면 좋|골라|있어|있나|할까|\b(?:exercises?|moves?|stretch\w*|anything|something|recommend|which)\b/i;
const COUNT = /몇\s*(?:번|회|세트|초)|얼마나 (?:오래 ?(?:버|하|해|유지)|버)|\bhow many (?:times|seconds|rounds)\b|\bhow long (?:do|should|must) (?:i|you|we) (?:hold|stay|keep)\b|\b(?:reps|repetitions|sets)\b/i;
/** On the page of a movement: another way to do it, or somebody to watch. Not what becomes of the own video. */
const VARIANT = /\b(?:easier|harder|simpler) (?:version|variation|option|way)\b|(?:쉬운|어려운) (?:버전|방법)|영상.{0,6}(?:있|보|봐|볼)|\b(?:watch|see|show|any)\b.*\bvideos?\b|\bvideos? (?:of|for)\b/i, KEPT = /저장|남|녹화|찍|지우|지워|삭제|\b(?:sav\w+|record\w*|delet\w+|kept|keep)\b/i;
const OUTCOME = /어땠|어떻게 됐|달라|변했|바뀌|좋아졌|나아졌|나빠졌|잘했|잘 했|결과|요약|\b(?:how did|results?|summary|better|worse|changed?|different)\b/i;
const AWAY = /(?:영상|비디오|찍은|찍힌).*(?:나가|어디로|보내|전송|유출|올라가|올려)|\b(?:videos?|footage|recordings?)\b.*\b(?:leaves?|anywhere|upload\w*|sent|shared?|where .*go)\b|\b(?:leaves?|upload\w*|send|share|where)\b.*\b(?:videos?|footage|recordings?)\b.*(?:\bgo\b|\?|$)/i;
const ELSE = /다른|대신|말고|비슷|함께|같이|다음|\b(?:other|else|instead|similar|another|next)\b/i;
const SURE = .62, LIKELY = .34; // how much of the question an entry must answer
const move = (id) => ({ kind: 'move', id }), page = (id) => ({ kind: 'page', id });
/** The search, without movements that may not be suggested to this person. Who asks for one by its name gets it. */
const lookup = (question, config) => { const may = suggests(config), named = movesNamed(question); return search(question, { limit: 12 }).filter(({ entry: e }) => e.kind !== 'move' || named.includes(e.id) || may(e.id)).slice(0, 5); };
const asText = (item) => JSON.stringify([item.kind, item.key ?? '', item.id ?? String(item.value)]);

/** What the app itself can answer, by rules and by search. how: which rule it was; null when nothing fits. */
function appAnswer({ question: asked, person, subject, here, doc }) {
  const question = plainly(asked), change = wishedChange(asked, person.config, GEAR_WORDS, here && POINTS.test(asked));
  if (change?.end) { const { say, at } = endSay(change); return { how: 'change', sure: true, say, show: [page(at)] }; }
  if (change) return { how: 'change', sure: true, say: changeSay(change), show: [{ kind: 'change', ...change }] };
  if (AWAY.test(question) && !subject) return { how: 'entry', sure: true, ...library().of('app', 'video') };
  if (doc && !subject && (THAT_DAY.test(question) || onlyManner(asked))) return { how: 'record', sure: true, ...visitAnswer(doc, person) };
  const part = partOf(question), found = lookup(question, person.config), best = found[0];
  if (otherActivity(question) && !subject) return { how: 'other', ...library().of('app', 'other') };
  if (!subject && (Object.values(GEAR_WORDS).some((g) => g.test(question)) || /도구|준비물|앱에 뭐가/.test(question)) && /필요|없으면|없어도|\b(?:need|without)\b/i.test(question) && !/운동|동작|\b(?:exercises?|moves?)\b/i.test(question)) return { how: 'entry', sure: true, ...library().of('app', 'things') };
  if (subject) return { how: 'move', sure: Boolean(part), say: moveSay(subject, part), show: [move(subject)] };
  // "등 운동" finds the photo of the back by its one word "등": a part of the body beside "운동" asks for movements.
  const byArea = best?.entry.kind === 'app' && MOVES.test(question) && areasIn(question).length && !lookup(withoutAreas(question), person.config).some((x) => x.entry === best.entry && x.score >= SURE);
  if (best?.entry.kind === 'app' && best.score >= SURE && !byArea) return { how: 'entry', sure: true, say: best.entry.say, show: best.entry.show };
  const own = personalAnswer(question, person);
  if (own) return { how: 'record', sure: true, ...own };
  const some = CHOICE.test(question) || ACHES.test(question) || areasIn(question).length ? movesFor(question, person.config) : null;
  if (some?.length) {
    const three = some.slice(0, 3), names = three.map((id) => t(EXERCISE[id].name)).join(', ');
    return { how: 'list', say: (ACHES.test(question) ? t`편한 만큼만 천천히 움직여 보세요.` : t`이런 동작이 있어요.`) + ` ${names}.`, show: three.map(move) };
  }
  if (best && best.score >= LIKELY) return { how: 'entry', far: best.score < .5, say: best.entry.kind === 'move' ? moveSay(best.entry.id, part) : best.entry.say, show: best.entry.show };
  if (doc && OUTCOME.test(question)) return { how: 'record', sure: true, ...visitAnswer(doc, person) };
  const near = [...new Map(found.filter((x) => x.entry.kind !== 'metric').flatMap((x) => x.entry.show).concat([page('moves'), page('today'), page('body')]).map((x) => [asText(x), x])).values()].slice(0, 3);
  return { how: null, say: t`그건 여기에 적어 둔 것이 없어요. 이 가운데 찾는 것이 있나요?`, show: near };
}

export async function createTalk({ dataDir, models, emit, store, runner: supplied, runnerOptions } = {}) {
  const runner = supplied ?? await createRunner({ dataDir, models, emit, ...runnerOptions });
  const lifetime = new AbortController();
  const withLifetime = signal => signal ? AbortSignal.any([lifetime.signal, signal]) : lifetime.signal;
  let last = Promise.resolve(); // the model answers one question at a time; a new one waits until the one before has let go

  /** A measured value goes with its number, so the page has nothing to look up. */
  const withValues = (show, person) => show.map((item) => {
    const v = item.kind === 'metric' && item.value === undefined ? person.values.find((x) => x.key === item.id) : null;
    return v ? { ...item, value: v.latest } : item;
  });

  /** Two tries of the model, each checked; null when it is not there or neither answer may be shown. */
  async function fromModel(prompt, { person, subject = null, lacking = [], spare = [] }, { signal, onToken, onTiming, onGuard }) {
    const metrics = person.values.map((v) => v.key), changes = changesFor(person.config), grammar = answerGrammar({ metrics, changes });
    const source = [...prompt.hits.map((e) => e.text), ...prompt.here, ...prompt.facts, prompt.hint, ...prompt.history.map((x) => x.a), /분|시간|\bmin/i.test(prompt.question) ? Object.keys(LENGTHS).join(' ') : ''].join('\n');
    let problem = null;
    for (let i = 0; i < 2 && !signal.aborted; i++) {
      let reply;
      try {
        const raw = await runner.complete(buildPrompt({ ...prompt, problem }), { maxTokens: 320, grammar, signal, onToken, onTiming });
        if (raw === null) return null;
        reply = JSON.parse(raw);
      } catch (error) {
        const cut = error.code === 'incomplete' || error instanceof SyntaxError;
        if (signal.aborted || ['busy', 'unavailable'].includes(error.code)) return null;
        onGuard?.(cut ? 'incomplete' : error.code ?? 'runner');
        if (!cut) return null;
        problem = '너무 길다.'; continue;
      }
      const { say: text, show } = reply, say = tidy(text), named = movesNamed(say, { alias: false });
      // A small model may take the words of another movement: the one it describes must be the one that was asked about, or one it names.
      const own = [subject, ...movesNamed(prompt.question)], may = suggests(person.config), open = (id) => own.includes(id) || may(id), strays = named.length > 0 && !named.some((id) => own.includes(id)) && !ELSE.test(prompt.question);
      const mixed = subject && (strays || !fitsMove(say, [...own, ...named])), issue = after(say, source) ?? (mixed ? ['mixed', '다른 동작의 설명을 가져왔다.'] : !named.every(open) ? ['unfit', '이 사람에게 권하지 않는 동작을 말했다.'] : named.length && named.every((id) => EXERCISE[id].gear.some((g) => lacking.includes(g))) ? ['unfit', '없다고 한 도구를 쓰는 동작을 말했다. 그것 없이 하는 동작의 이름을 말한다.'] : null);
      if (issue) { onGuard?.(issue[0], say); problem = issue[1]; continue; }
      const allowed = new Set(changes.map((c) => asText({ kind: 'change', ...c })));
      const offers = show.filter((x) => x.kind === 'change' && allowed.has(asText(x))).map((x) => ({ ...x, ...changes.find((c) => c.key === x.key && String(c.value) === String(x.value)) }));
      const items = [...offers.slice(0, 1), ...new Set([...named, ...movesNamed(prompt.question)])].map((x) => (typeof x === 'string' ? move(x) : x))
        .concat(show.filter((x) => (x.kind === 'move' && open(x.id)) || x.kind === 'page' || (x.kind === 'metric' && say.includes(t(METRICS[x.id].label)))), spare);
      return { say, show: [...new Map(items.map((x) => [asText(x), x])).values()].slice(0, LIMITS.show) };
    }
    return null;
  }
  function inTurn(work) {
    const mine = last.then(work); last = mine.catch(() => {}); return mine;
  }

  async function ask({ question: asked, about, history }, options = {}) {
    const signal = withLifetime(options.signal), question = inputText(asked), fixed = before(question);
    if (fixed) return { ...fixed, from: 'app' };
    const person = await readPerson(store), doc = typeof about?.result === 'string' ? person.sessions.find((s) => s.id === about.result) ?? null : null;
    const past = (Array.isArray(history) ? history : []).slice(-LIMITS.history).map((x) => ({ q: inputText(x?.q, LIMITS.historyText), a: inputText(x?.a, LIMITS.historyText) }))
      .filter(({ q, a }) => q && a && !before(q) && !givesOrders(q));
    const open = typeof about?.move === 'string' && Object.hasOwn(EXERCISE, about.move) ? about.move : null, talked = past.length ? movesNamed(past.at(-1).a, { alias: false })[0] : null;
    const lacking = missing(question), named = movesNamed(question, { alias: false })[0] ?? movesNamed(question).find((id) => !EXERCISE[id].gear.some((g) => lacking.includes(g))) ?? null; // "폼롤러 말고" does not ask for the movement on the roller
    const closest = search(plainly(question))[0], elsewhere = closest?.entry.kind === 'app' && partOf(question) === 'dose' ? LIKELY : SURE, points = POINTS.test(question) || (question.length <= (getLang() === 'en' ? 40 : 16) && partOf(question) && !areasIn(question).length && !(partOf(question) === 'video' && KEPT.test(question)) && ((open && (COUNT.test(question) || VARIANT.test(question) || closest?.entry.kind === 'move')) || (closest?.score ?? 0) < elsewhere));
    const subject = named ?? (points && !(doc && THAT_DAY.test(question)) ? open ?? talked : null);
    const ready = appAnswer({ question, person, subject, here: Boolean(open), doc }), base = { say: ready.say, show: withValues(ready.show, person), from: 'app' };
    if (!question || givesOrders(question) || ready.how === 'other' || ready.how === 'change' || ready.exact || (ready.how === 'move' && ['how', 'dose'].includes(partOf(question)) && question.length <= 24)) return base; // steps, counts, changes and reasons are said exactly as they are

    const { of } = library(), wanted = [...(movesFor(question, person.config) ?? []).slice(0, 3).map((id) => of('move', id)), ...lookup(question, person.config).filter((x) => x.score >= .2).map((x) => x.entry)];
    const hits = [...new Set(wanted)].filter((e) => e.kind !== 'move' || ![subject, open].includes(e.id)).slice(0, 5);
    const place = about?.page && Object.hasOwn(PAGES, about.page) ? `화면: ${t(PAGES[about.page])}.` : '';
    const aboutMove = (id, lead) => { const e = of('move', id); return `${lead}: ${e.title}. ${e.text}`; };
    const here = [place, doc ? `화면에 열린 기록("이거", "오늘"): ${visitAnswer(doc, person).lines.join(' ')}` : '', open ? aboutMove(open, '화면에 열린 동작("이거", "이 동작")') : '', subject && subject !== open ? aboutMove(subject, '묻는 동작') : ''].filter(Boolean);
    const spare = ready.far ? [] : ['entry', 'record'].includes(ready.how) ? ready.show : ready.how ? ready.show.filter((x) => x.kind === 'move').slice(0, subject ? 1 : 0) : [];
    const answer = await inTurn(() => fromModel({ question, hits, here, facts: factLines(person), hint: ready.sure ? ready.say : '', history: past }, { person, subject, lacking: subject ? [] : lacking, spare }, { ...options, signal }));
    return answer ? { say: answer.say, show: withValues(answer.show, person), from: 'model' } : base;
  }

  return {
    info: () => runner.info(),
    /** The sheet is open: the model starts now and reads its standing instructions, so that the first answer does not wait for either. */
    warm() {
      if (!models?.info?.().active || runner.info().state !== 'off') return;
      void inTurn(() => runner.complete(buildPrompt({ question: '', hits: [], here: [], facts: [] }), { maxTokens: 1, signal: lifetime.signal })).catch(() => {}); // one letter is never a whole answer
    },
    ask,
    /** One visit before and after. Returns the work to do, or null when there is no such record. */
    async explain(id) {
      const person = await readPerson(store), doc = person.sessions.find((s) => s.id === id);
      if (!doc) return null;
      const { say, lines, show } = visitAnswer(doc, person);
      return async (options = {}) => {
        const prompt = { question: '이 운동 기록을 두 문장에서 네 문장으로, 전과 후를 중심으로 쉽게 풀어 줘.', hits: [], here: lines, facts: [], hint: '', history: [] };
        const answer = await inTurn(() => fromModel(prompt, { person, spare: show }, { ...options, signal: withLifetime(options.signal) }));
        return { say: answer?.say ?? say, show: withValues(show, person), from: answer ? 'model' : 'app' };
      };
    },
    async close() {
      lifetime.abort();
      await runner.close();
    },
  };
}
