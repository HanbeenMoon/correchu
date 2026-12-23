// An export of the Health app as an iPhone writes it, for a made-up person: many short records a day, two devices that count the same steps, names in every line.
import { addDays } from '../../shared/plan.mjs';

const TYPE = { steps: 'StepCount', asym: 'WalkingAsymmetryPercentage', dbl: 'WalkingDoubleSupportPercentage', speed: 'WalkingSpeed', stepLen: 'WalkingStepLength', steady: 'AppleWalkingSteadiness', weight: 'BodyMass' };
const UNIT = { steps: 'count', asym: '%', dbl: '%', speed: 'km/hr', stepLen: 'cm', steady: '%', weight: 'kg' };
/** Always the same numbers for the same seed. */
function dice(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

/** days back from to (the day of the export). lately: how much more uneven the walk was in the last four weeks, in percent of the time. */
export function healthExport({ to, days, lately = 0, perDay = 6, seed = 7 }) {
  const roll = dice(seed), wave = (age, period) => Math.sin(age / period * 2 * Math.PI), out = [];
  const record = (key, value, date, h, minutes, source) => {
    const at = (m) => `${String(Math.floor((h * 60 + m) / 60)).padStart(2, '0')}:${String((h * 60 + m) % 60).padStart(2, '0')}:00`;
    out.push(`<Record type="HKQuantityTypeIdentifier${TYPE[key]}" sourceName="${source}" sourceVersion="26.1" device="&lt;&lt;HKDevice: 0x30&gt;, name:${source}&gt;" unit="${UNIT[key]}" creationDate="${date} ${at(minutes)} +0900" startDate="${date} ${at(0)} +0900" endDate="${date} ${at(minutes)} +0900" value="${value}"/>`);
  };
  for (let age = days - 1; age >= 0; age--) {
    const date = addDays(to, -age), phone = '가명의 iPhone', watch = '가명의 Watch', busy = 0.55 + 0.35 * roll() + 0.12 * wave(age, 365);
    for (let i = 0; i < perDay; i++) { record('steps', Math.round(1700 * busy * (0.6 + 0.8 * roll())), date, 8 + i * 2, 12, phone); if (age < 500) record('steps', Math.round(1400 * busy), date, 8 + i * 2, 12, watch); }
    if (age % 9 !== 4) for (let i = 0; i < perDay; i++) {
      const fast = 4.4 + 0.5 * roll() + 0.2 * wave(age, 365);
      record('speed', fast.toFixed(3), date, 8 + i * 2, 3, phone); record('stepLen', (68 + 5 * roll()).toFixed(1), date, 8 + i * 2, 3, phone);
      record('asym', Math.max(0, 0.05 + 0.04 * roll() + 0.01 * wave(age, 200) + (age < 28 ? lately / 100 : 0)).toFixed(3), date, 8 + i * 2, 3, phone); record('dbl', (0.28 + 0.03 * roll()).toFixed(3), date, 8 + i * 2, 3, phone);
    }
    if (age % 7 === 0) record('steady', (0.8 + 0.1 * roll()).toFixed(2), date, 12, 1, phone);
    if (age % 45 === 3) { record('weight', (61 + 2 * age / days + roll()).toFixed(1), date, 7, 0, '체중계'); }
    if (age < 400) { const wake = 6 + Math.floor(roll() * 3); out.push(`<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="${watch}" startDate="${date} 00:${String(Math.floor(roll() * 59)).padStart(2, '0')}:00 +0900" endDate="${date} 0${wake}:15:00 +0900" value="HKCategoryValueSleepAnalysisAsleepCore"/>`); }
    out.push(`<Record type="HKQuantityTypeIdentifierHeartRate" sourceName="${watch}" unit="count/min" startDate="${date} 09:00:00 +0900" endDate="${date} 09:00:05 +0900" value="${60 + Math.floor(roll() * 30)}"/>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE HealthData [\n<!-- HealthKit Export Version: 14 -->\n<!ELEMENT HealthData (ExportDate,Me,Record*)>\n]>\n<HealthData locale="ko_KR">\n <ExportDate value="${to} 21:10:00 +0900"/>\n <Me HKCharacteristicTypeIdentifierDateOfBirth="1990-01-01"/>\n ${out.join('\n ')}\n</HealthData>\n`;
}
