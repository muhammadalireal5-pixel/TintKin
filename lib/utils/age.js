import { calculateAge } from './date.js';

/**
 * A date of birth for someone who only told us their age (the age wheel).
 * It is set one day past their birthday, so the age comes out right on any
 * server time zone and the 18+ check never lands one day short.
 * @param {number} age whole years
 * @param {Date} [now]
 * @returns {string} YYYY-MM-DD
 */
export function birthDateForAge(age, now = new Date()) {
  const d = new Date(now.getFullYear() - age, now.getMonth(), now.getDate() - 1);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Keeps an exact date of birth when the age picked still matches it; only
 * swaps in an approximate one when the person actually changed their age.
 */
export function resolveBirthDate(existing, age, now = new Date()) {
  if (existing && calculateAge(existing) === age) return existing;
  return birthDateForAge(age, now);
}
