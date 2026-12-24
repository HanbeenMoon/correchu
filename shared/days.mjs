// Plain days of the calendar ("2030-01-31"), counted without any time zone.
const DAY = 86400000;
export const dayNumber = (date) => Math.round(Date.parse(date + 'T00:00:00Z') / DAY);
export const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
