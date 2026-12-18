// Calendar dates are handled as 'YYYY-MM-DD' strings and computed in UTC so
// daylight-saving changes never shift a day.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

const pad = (n) => String(n).padStart(2, '0');

export function isDate(s) {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

export const isMonth = (s) => typeof s === 'string' && MONTH_RE.test(s);

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function toUtc(s) {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms) {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function addDays(s, n) {
  return fromUtc(toUtc(s) + n * 86_400_000);
}

export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

// [first day of month, first day of the next month): use as date >= ? AND date < ?
export function monthRange(month) {
  return [`${month}-01`, `${addMonths(month, 1)}-01`];
}

export function todayLocal(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// The index-th payday of a recurring income source (index 0 is the start
// date). Monthly paydays keep the start date's day of month, falling back to
// the last day of shorter months, so a 31st payday never drifts.
export function occurrence(startDate, cadence, index) {
  switch (cadence) {
    case 'weekly':
      return addDays(startDate, 7 * index);
    case 'biweekly':
      return addDays(startDate, 14 * index);
    case 'monthly': {
      const [y, m, d] = startDate.split('-').map(Number);
      const month = addMonths(`${y}-${pad(m)}`, index);
      const [ny, nm] = month.split('-').map(Number);
      return `${month}-${pad(Math.min(d, daysInMonth(ny, nm)))}`;
    }
    default:
      throw new Error(`No schedule for cadence ${cadence}`);
  }
}

// Smallest index >= from whose payday is on or after `date` (or strictly
// after, when `strict`).
export function firstIndexOnOrAfter(startDate, cadence, date, { from = 0, strict = false } = {}) {
  let i = from;
  for (let guard = 0; guard < 10_000; guard++, i++) {
    const d = occurrence(startDate, cadence, i);
    if (strict ? d > date : d >= date) return i;
  }
  return i;
}
