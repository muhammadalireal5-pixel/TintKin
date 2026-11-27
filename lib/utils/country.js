import { countryName } from '../constants/countries.js';

/**
 * Dotted update fields that store just a country on a user, leaving any saved
 * city and coordinates alone. Uses the same `location` object the location
 * prompt fills in.
 */
export function countryFields(code) {
  const c = String(code).toUpperCase();
  return { 'location.countryCode': c, 'location.country': countryName(c) };
}
