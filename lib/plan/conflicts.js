/**
 * Pairs of ingredient classes that should not share a routine slot.
 * Class keys match INGREDIENT_CLASSES in ./knowledge.js (kept as plain strings
 * here so this file has no imports and can be used by the plan engine, the
 * product check and the shelf audit alike).
 *
 * - `plan`: true means the plan builder must never schedule both in one slot
 *   (this is the set knowledge.js re-exports as CONFLICTS).
 * - `level`: how loudly the product check and shelf audit should warn.
 * - `fix`: what to do instead, shown next to the warning.
 */
export const CONFLICT_PAIRS = Object.freeze([
  { a: 'retinoid', b: 'acid', plan: true, level: 'caution', why: 'both exfoliate, together they raise the risk of irritation', fix: 'Alternate nights.' },
  { a: 'retinoid', b: 'vitc', plan: true, level: 'caution', why: 'they work at different pH and can sting when layered', fix: 'Vitamin C in the morning, retinoid at night.' },
  { a: 'acid', b: 'vitc', plan: true, level: 'caution', why: 'an exfoliating acid can make vitamin C sting', fix: 'Vitamin C in the morning, acid at night.' },
  { a: 'retinoid', b: 'bpo', plan: false, level: 'caution', why: 'benzoyl peroxide is drying and can break down some retinoids', fix: 'Benzoyl peroxide in the morning, retinoid at night.' },
  { a: 'acid', b: 'bpo', plan: false, level: 'caution', why: 'two strong actives together are very drying', fix: 'Alternate nights, or use one in the morning and one at night.' },
  { a: 'vitc', b: 'bpo', plan: false, level: 'caution', why: 'benzoyl peroxide can oxidise vitamin C so it stops working', fix: 'Vitamin C in the morning, benzoyl peroxide at night.' },
]);

/** The conflict entry for two classes (either order), or null. */
export function findConflict(x, y) {
  if (!x || !y || x === y) return null;
  return CONFLICT_PAIRS.find((p) => (p.a === x && p.b === y) || (p.a === y && p.b === x)) ?? null;
}

/**
 * Every conflicting pair among a list of class keys.
 * @param {string[]} classes
 * @returns {Array<typeof CONFLICT_PAIRS[number]>}
 */
export function conflictsAmong(classes) {
  const list = [...new Set(Array.isArray(classes) ? classes : [])];
  return CONFLICT_PAIRS.filter((p) => list.includes(p.a) && list.includes(p.b));
}
