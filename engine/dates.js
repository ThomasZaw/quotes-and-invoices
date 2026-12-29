// A date on a paper is text like "2026-12-28". It has no hour, so no time zone can move it to another day.

const DAY = 24 * 60 * 60 * 1000;
// The day changes at midnight in Yangon, also on a computer with a wrong time zone.
// Myanmar has no summer time, so one number is enough. For another country, change it here.
const AHEAD = 6.5 * 60 * 60 * 1000;
const two = (n) => String(n).padStart(2, '0');
const toUtc = (date) => Date.parse(`${date}T00:00:00Z`);
const fromUtc = (time) => new Date(time).toISOString().slice(0, 10);

export const today = (now = new Date()) => fromUtc(now.getTime() + AHEAD);
// A screen can stay open all night. This is how long it can trust its date.
export const untilMidnight = (now = new Date()) => DAY - ((now.getTime() + AHEAD) % DAY);
export const isDate = (text) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text ?? '') &&
  !Number.isNaN(toUtc(text)) &&
  fromUtc(toUtc(text)) === text;
export const addDays = (date, days) => fromUtc(toUtc(date) + days * DAY);
export const daysBetween = (from, to) => Math.round((toUtc(to) - toUtc(from)) / DAY);
export const monthOf = (date) => date.slice(0, 7);

export function addMonths(month, count) {
  const [year, number] = month.split('-').map(Number);
  const all = year * 12 + number - 1 + count;
  return `${Math.floor(all / 12)}-${two((all % 12) + 1)}`;
}

// The first day of a period that ends today. 1 is only this month, 3 is this month and two before it.
export const startOf = (date, months) => `${addMonths(monthOf(date), 1 - months)}-01`;

export function lastMonth(date) {
  const first = startOf(date, 1);
  return { from: startOf(date, 2), to: addDays(first, -1) };
}

// Day 31 becomes 30, 29 or 28 in a shorter month.
export function dayInMonth(month, day) {
  const last = daysBetween(`${month}-01`, `${addMonths(month, 1)}-01`);
  return `${month}-${two(Math.min(day, last))}`;
}

export function mondayOf(date) {
  const weekday = (new Date(toUtc(date)).getUTCDay() + 6) % 7;
  return addDays(date, -weekday);
}

const words = (options) => {
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });
  // A cleared date on a draft is empty, and the paper shows nothing there.
  return (date) => date && formatter.format(toUtc(date.length === 7 ? `${date}-01` : date));
};
export const longDate = words({ day: 'numeric', month: 'long', year: 'numeric' });
export const shortDate = words({ day: 'numeric', month: 'short' });
export const monthName = words({ month: 'long', year: 'numeric' });
