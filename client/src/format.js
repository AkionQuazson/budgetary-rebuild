// Money is integer cents end to end; it only becomes dollars for display.

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const compact = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

export const formatCents = (cents) => currency.format(cents / 100);

export const formatCompact = (cents) =>
  Math.abs(cents) < 1_000_000 ? `$${Math.round(cents / 100).toLocaleString('en-US')}` : compact.format(cents / 100);

// "12", "12.5", "$1,234.56" -> cents. Returns null for anything else, so
// there is no float rounding and no silently-accepted typo.
export function parseMoney(input) {
  const s = String(input ?? '').trim().replace(/[$,\s]/g, '');
  const m = /^(\d*)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m || (m[1] === '' && !m[2])) return null;
  return Number(m[1] || 0) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

export const centsToInput = (cents) => (cents == null ? '' : (Math.abs(cents) / 100).toFixed(2));

// ---- dates: 'YYYY-MM-DD' strings and 'YYYY-MM' months, in local time ----

const pad = (n) => String(n).padStart(2, '0');

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const currentMonth = () => todayStr().slice(0, 7);
export const isMonth = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

const asDate = (s) => {
  const [y, m, d = 1] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const formatMonth = (month) =>
  asDate(month).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

export const shortMonth = (month) => asDate(month).toLocaleDateString('en-US', { month: 'short' });

export const formatDate = (date, { year = false } = {}) =>
  asDate(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(year && { year: 'numeric' }),
  });

// A sensible default date for a new entry while viewing `month`.
export function defaultDateFor(month) {
  const today = todayStr();
  return today.startsWith(month) ? today : `${month}-01`;
}
