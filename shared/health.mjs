// Reads the export of the Health app on an iPhone, piece by piece, and keeps one line a day: steps, how the person walks, weight and sleep.
// Everything else in that file (heart, places, medical records, names of people and devices) is passed over and never kept.
//
// Units: HealthKit holds a percentage as 0 to 1. The file says only "%", so the scale is checked against the middle value of each kind.
// Two devices count the same steps, so every hour has the count of the device that counted more, and the hours are added up: whoever leaves the
// phone at home for the afternoon still has the steps of the watch. Sleep belongs to the day of waking up.
const ranges = {
  steps: [0, 100000, 0], asym: [0, 100, 1], dbl: [0, 100, 1], speed: [0, 4, 2],
  stepLen: [0, 200, 1], steady: [0, 100, 1], weight: [20, 400, 1], sleepH: [0, 24, 2],
};
const quantity = 'HKQuantityTypeIdentifier';
const types = new Map([
  [quantity + 'StepCount', 'steps'],
  [quantity + 'WalkingAsymmetryPercentage', 'asym'],
  [quantity + 'WalkingDoubleSupportPercentage', 'dbl'],
  [quantity + 'WalkingSpeed', 'speed'],
  [quantity + 'WalkingStepLength', 'stepLen'],
  [quantity + 'AppleWalkingSteadiness', 'steady'],
  [quantity + 'BodyMass', 'weight'],
  ['HKCategoryTypeIdentifierSleepAnalysis', 'sleepH'],
]);
const supportedType = new RegExp([...types.keys()].join('|'));
const units = {
  speed: { 'km/hr': 1 / 3.6, 'm/s': 1, 'mi/hr': .44704, 'ft/s': .3048 },
  stepLen: { m: 100, cm: 1, in: 2.54, ft: 30.48 },
  weight: { kg: 1, lb: .45359237, st: 6.35029318, g: .001 },
};
const asleep = new Set(['Asleep', 'AsleepUnspecified', 'AsleepCore', 'AsleepDeep', 'AsleepREM']
  .map((stage) => 'HKCategoryValueSleepAnalysis' + stage));
const percentKeys = ['asym', 'dbl', 'steady'];
const validDate = (text) => typeof text === 'string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(text)
  && new Date(text).toJSON()?.slice(0, 10) === text;

// The published applehealthdata sample shows offset-bearing timestamps. Keep the written day for grouping.
const stamp = /^(\d{4}-\d{2}-\d{2}) ([01]\d|2[0-3]):[0-5]\d:[0-5]\d [+-](?:[01]\d|2[0-3])[0-5]\d$/;
const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const dayMs = 86400000, hourMs = 3600000;
const sleepDay = (end) => {
  const date = end.slice(0, 10);
  // Group by the written end date. Strictly after 18:00:00, move to the next calendar day.
  // This joins evening sleep stages to the morning stages, while afternoon naps stay on their end date.
  return end.slice(11, 19) > '18:00:00' ? new Date(Date.parse(date) + dayMs).toISOString().slice(0, 10) : date;
};

function unionHours(intervals) {
  let total = 0, edge = -Infinity;
  for (const [start, end] of intervals.sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, end - Math.max(start, edge));
    edge = Math.max(edge, end);
  }
  return total / hourMs;
}

const round = (value, digits) => {
  const scale = 10 ** digits;
  return Math.round((value + Number.EPSILON) * scale) / scale;
};

export function createHealthReader() {
  const days = new Map(), validDates = new Map();
  const percentages = new Map(percentKeys.map((key) => [key, { low: 0, high: 0, maxLow: 0, minHigh: Infinity }]));
  let records = 0, skipped = 0, exportedAt = null, health = false, inside = false;
  let tail = '', cursor = 0, quote = '', terminator = '';

  /** Steps of one line, spread evenly over the clock hours it lies in. A line longer than an hour says nothing about the hours. */
  function addHours(day, source, start, end, value) {
    if (end - start > hourMs) return;
    const first = Math.floor(start / hourMs), later = end > (first + 1) * hourMs ? (end - (first + 1) * hourMs) / (end - start) : 0;
    for (const [hour, part] of [[first, value * (1 - later)], [first + 1, value * later]]) {
      if (!part) continue;
      const sources = (day.hours ??= new Map()).get(hour) ?? new Map();
      sources.set(source, (sources.get(source) ?? 0) + part); day.hours.set(hour, sources);
    }
  }

  const dateOK = (date) => {
    if (!validDates.has(date)) validDates.set(date, validDate(date));
    return validDates.get(date);
  };

  function visit(tag) {
    if (/^<HealthData[\s/>]/.test(tag)) {
      health = true;
      inside = !tag.endsWith('/>');
    } else if (tag.startsWith('</HealthData')) {
      inside = false;
    }
    if (!inside) return;
    if (/^<ExportDate[\s/>]/.test(tag)) {
      const date = /\svalue\s*=\s*(["'])(\d{4}-\d{2}-\d{2})[^"']*\1/.exec(tag)?.[2];
      if (date && dateOK(date)) exportedAt = date;
    }
    if (!/^<Record[\s/>]/.test(tag) || !supportedType.test(tag)) return;
    const attrs = Object.create(null);
    // Consume entire quoted values so text that looks like an attribute cannot become one.
    for (const [, name, , value] of tag.matchAll(/\s+([\w:.-]+)\s*=\s*(["'])(.*?)\2/gs)) attrs[name] = value;
    const key = types.get(attrs.type);
    if (!key) return;
    if (!stamp.test(attrs.startDate) || !stamp.test(attrs.endDate)) { skipped++; return; }
    const localStart = attrs.startDate.slice(0, 10), localEnd = attrs.endDate.slice(0, 10);
    if (!dateOK(localStart) || !dateOK(localEnd)) { skipped++; return; }
    const start = Date.parse(attrs.startDate), end = Date.parse(attrs.endDate);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) { skipped++; return; }
    const sleep = key === 'sleepH';
    const date = sleep ? sleepDay(attrs.endDate) : localStart;
    const day = days.get(date) ?? {};

    if (sleep) {
      if (!dateOK(date) || end - start > dayMs) { skipped++; return; }
      if (attrs.value === 'HKCategoryValueSleepAnalysisAwake') return;
      const stage = asleep.has(attrs.value) ? 'asleep' : attrs.value === 'HKCategoryValueSleepAnalysisInBed' ? 'bed' : null;
      if (!stage) { skipped++; return; }
      (day[stage] ??= []).push([start, end]);
    } else {
      const number = attrs.value?.trim();
      const factor = units[key] ? (Object.hasOwn(units[key], attrs.unit) ? units[key][attrs.unit] : NaN) : 1;
      const value = numeric.test(number) ? Number(number) * factor : NaN;
      const [min, max] = ranges[key];
      if (!Number.isFinite(value) || value < min || value > max) { skipped++; return; }
      if (key === 'steps') {
        day.steps ??= new Map();
        const source = attrs.sourceName ?? '', sum = (day.steps.get(source) ?? 0) + value; // the name only tells two devices apart while reading
        if (sum > max) { skipped++; return; }
        day.steps.set(source, sum); addHours(day, source, start, end, value);
      } else if (key === 'weight') {
        if (!day.weight || start < day.weight.time) day.weight = { time: start, value }; // the first of the day: before eating and drinking
      } else {
        const seconds = Math.max(1, (end - start) / 1000);
        const group = day[key] ??= { sum: 0, seconds: 0, highSum: 0, highSeconds: 0, highCount: 0 };
        const percent = percentages.get(key);
        // Both scales share these sums; only the middle values around 1 are needed to decide on which side of 1 the exact median falls.
        if (percent && value > 1) {
          percent.high++;
          percent.minHigh = Math.min(percent.minHigh, value);
          group.highSum += value * seconds;
          group.highSeconds += seconds;
          group.highCount++;
        } else {
          if (percent) {
            percent.low++;
            percent.maxLow = Math.max(percent.maxLow, value);
          }
          group.sum += value * seconds;
          group.seconds += seconds;
        }
      }
    }
    days.set(date, day);
    records++;
  }

  function push(text) {
    const input = tail + text;
    tail = '';
    let i = 0;
    while (i < input.length) {
      if (terminator) {
        const end = input.indexOf(terminator, i);
        if (end < 0) {
          tail = input.slice(Math.max(i, input.length - terminator.length + 1));
          return;
        }
        i = end + terminator.length;
        terminator = '';
      }
      const begin = cursor ? 0 : input.indexOf('<', i);
      if (begin < 0) return;
      if (!cursor) {
        const remaining = input.length - begin;
        if (remaining < 9) { tail = input.slice(begin); return; }
        if (input.startsWith('<!--', begin) || input.startsWith('<![CDATA[', begin) || input.startsWith('<?', begin)) {
          if (input.startsWith('<!--', begin)) { terminator = '-->'; i = begin + 4; }
          else if (input.startsWith('<![CDATA[', begin)) { terminator = ']]>'; i = begin + 9; }
          else { terminator = '?>'; i = begin + 2; }
          continue;
        }
      }
      let end = cursor || begin + 1;
      cursor = 0;
      for (; end < input.length; end++) {
        const char = input[end];
        if (quote) {
          if (char === quote) quote = '';
        } else if (char === '"' || char === "'") quote = char;
        else if (char === '>') break;
      }
      if (end === input.length) {
        tail = input.slice(begin);
        cursor = end - begin;
        return;
      }
      if (input.startsWith('<HealthData', begin) || input.startsWith('</HealthData', begin)
        || input.startsWith('<ExportDate', begin) || input.startsWith('<Record', begin)) visit(input.slice(begin, end + 1));
      i = end + 1;
    }
  }

  function end() {
    if (!health) throw Object.assign(new Error('건강 데이터가 없어요.'), { code: 'no_health' });
    if (inside || tail) throw Object.assign(new Error('파일이 끝까지 들어 있지 않아요. 아이폰에서 다시 보내세요.'), { code: 'cut_short' });
    const fractions = new Set(percentKeys.filter((key) => {
      const { low, high, maxLow, minHigh } = percentages.get(key);
      return low > high || (low === high && maxLow + minHigh <= 2);
    }));
    const rows = [];
    let rejected = 0;
    for (const [date, day] of [...days].sort(([a], [b]) => a < b ? -1 : 1)) {
      const row = { date };
      for (const [key, group] of Object.entries(day)) {
        if (key === 'asleep' || key === 'bed' || key === 'hours') continue;
        let value;
        if (key === 'steps') {
          let byHour = 0;
          for (const sources of day.hours?.values() ?? []) byHour += Math.max(...sources.values());
          value = Math.max(...group.values(), byHour <= ranges.steps[1] ? byHour : 0);
        } else if (key === 'weight') value = group.value;
        else if (fractions.has(key)) {
          rejected += group.highCount;
          if (!group.seconds) continue;
          value = group.sum / group.seconds * 100;
        } else value = (group.sum + group.highSum) / (group.seconds + group.highSeconds);
        row[key] = round(value, ranges[key][2]);
      }
      let sleepH;
      for (const stage of ['asleep', 'bed']) {
        if (!day[stage]) continue;
        const hours = unionHours(day[stage]);
        if (hours > 24) rejected += day[stage].length;
        else if (sleepH === undefined) {
          sleepH = hours;
          row.sleepH = round(hours, 2);
          if (stage === 'bed') row.inBed = true;
        }
      }
      if (Object.keys(row).length > 1) rows.push(row);
    }
    return {
      schema: 1, exportedAt, from: rows[0]?.date ?? null, to: rows.at(-1)?.date ?? null,
      records: records - rejected, skipped: skipped + rejected,
      days: rows,
    };
  }

  return { push, end };
}

export async function readHealth(stream, { onProgress } = {}) {
  const reader = stream.getReader(), decoder = new TextDecoder(), health = createHealthReader();
  const interval = 4 * 1024 * 1024;
  let bytes = 0, next = interval, done = false;
  try {
    while (!done) {
      const chunk = await reader.read();
      done = chunk.done;
      if (done) break;
      const { value } = chunk;
      for (let offset = 0; offset < value.byteLength;) {
        const size = Math.min(value.byteLength - offset, next - bytes, 256 * 1024);
        health.push(decoder.decode(value.subarray(offset, offset + size), { stream: true }));
        offset += size;
        bytes += size;
        if (bytes === next) {
          onProgress?.(bytes);
          next += interval;
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
    }
    health.push(decoder.decode());
    return health.end();
  } finally {
    if (!done) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** What is already kept and a file read just now. Where both have a day, the later export tells: the last day of an export is only half a day. */
export function mergeHealth(kept, read) {
  if (!kept) return read;
  const [early, late] = (kept.exportedAt ?? '') > (read.exportedAt ?? '') ? [read, kept] : [kept, read], rows = new Map([...early.days, ...late.days].map((d) => [d.date, d]));
  const days = [...rows.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  return { ...late, from: days[0]?.date ?? null, to: days.at(-1)?.date ?? null, days };
}

const documentKeys = ['schema', 'exportedAt', 'from', 'to', 'records', 'skipped', 'days'];
const countOK = (value) => Number.isSafeInteger(value) && value >= 0;
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
export function checkHealth(doc) {
  try {
    if (!object(doc) || Object.keys(doc).length !== documentKeys.length || !documentKeys.every((key) => Object.hasOwn(doc, key))
      || doc.schema !== 1 || (doc.exportedAt !== null && !validDate(doc.exportedAt))
      || !countOK(doc.records) || !countOK(doc.skipped)
      || !Array.isArray(doc.days) || doc.days.length > 20000) return false;
    let last = '';
    for (const day of doc.days) {
      if (!object(day) || !Object.hasOwn(day, 'date') || !validDate(day.date) || day.date <= last) return false;
      const keys = Object.keys(day);
      if (keys.length < 2) return false;
      for (const key of keys) {
        if (key === 'date') continue;
        if (key === 'inBed') {
          if (day.inBed !== true || !Object.hasOwn(day, 'sleepH')) return false;
        } else {
          if (!Object.hasOwn(ranges, key)) return false;
          const [min, max] = ranges[key];
          if (!Number.isFinite(day[key]) || day[key] < min || day[key] > max) return false;
        }
      }
      last = day.date;
    }
    return doc.from === (doc.days[0]?.date ?? null) && doc.to === (doc.days.at(-1)?.date ?? null);
  } catch {
    return false;
  }
}
