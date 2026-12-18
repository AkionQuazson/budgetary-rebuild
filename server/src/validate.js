import { isDate } from './dates.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const badRequest = (message) => new HttpError(400, message);
export const notFound = (message = 'Not found') => new HttpError(404, message);

const missing = (v) => v === undefined || v === null;

// Each helper returns undefined for a missing optional value, so callers can
// write `parse(x) ?? fallback`.

export function text(value, field, { required = false, max = 200 } = {}) {
  if (missing(value)) {
    if (required) throw badRequest(`${field} is required`);
    return undefined;
  }
  if (typeof value !== 'string') throw badRequest(`${field} must be text`);
  const v = value.trim();
  if (required && !v) throw badRequest(`${field} is required`);
  if (v.length > max) throw badRequest(`${field} must be at most ${max} characters`);
  return v;
}

export function integer(value, field, { required = false, min, max, nonZero = false } = {}) {
  if (missing(value)) {
    if (required) throw badRequest(`${field} is required`);
    return undefined;
  }
  if (!Number.isSafeInteger(value)) throw badRequest(`${field} must be a whole number`);
  if (min !== undefined && value < min) throw badRequest(`${field} must be at least ${min}`);
  if (max !== undefined && value > max) throw badRequest(`${field} must be at most ${max}`);
  if (nonZero && value === 0) throw badRequest(`${field} cannot be zero`);
  return value;
}

// Largest amount accepted anywhere: $10 billion, well inside safe integers.
export const MAX_CENTS = 1_000_000_000_000;

export function cents(value, field, opts = {}) {
  return integer(value, field, { min: -MAX_CENTS, max: MAX_CENTS, ...opts });
}

export function id(value, field, { required = false } = {}) {
  return integer(value, field, { required, min: 1 });
}

export function date(value, field, { required = false } = {}) {
  if (missing(value)) {
    if (required) throw badRequest(`${field} is required`);
    return undefined;
  }
  if (!isDate(value)) throw badRequest(`${field} must be a date like 2026-01-31`);
  return value;
}

export function hexColor(value, field) {
  if (missing(value)) return undefined;
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) {
    throw badRequest(`${field} must be a color like #3b82f6`);
  }
  return value.toLowerCase();
}

export function oneOf(value, field, options, { required = false } = {}) {
  if (missing(value)) {
    if (required) throw badRequest(`${field} is required`);
    return undefined;
  }
  if (!options.includes(value)) throw badRequest(`${field} must be one of: ${options.join(', ')}`);
  return value;
}

export function bool(value, field) {
  if (missing(value)) return undefined;
  if (typeof value !== 'boolean') throw badRequest(`${field} must be true or false`);
  return value;
}

// Route params arrive as strings.
export function paramId(value) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) throw notFound();
  return n;
}
