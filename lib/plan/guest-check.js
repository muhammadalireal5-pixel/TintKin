import { parseIngredients, checkProduct } from './product-check.js';
import { INGREDIENT_CLASSES } from './knowledge.js';

export const GUEST_MAX_CHARS = 2000;
export const GUEST_MIN_INGREDIENTS = 3;
export const GUEST_LIMIT = 5;
export const GUEST_WINDOW_MS = 60 * 60 * 1000;

export const GUEST_EXAMPLE = 'Aqua, Glycerin, Niacinamide, Retinol, Squalane, Sodium Hyaluronate, Tocopherol, Phenoxyethanol';

export const GUEST_NOTE = 'This is a general check, not personal. Sign up and we match it against your skin, goals and plan.';
export const GUEST_STRONG_CAUTION = 'Contains a strong active. Introduce it slowly, patch test first, and skip it if you are pregnant, trying to be, or have very sensitive skin.';

// Neutral profile: asserts nothing about pregnancy or sensitivity.
const GUEST_USER = { sex: 'female', skinType: 'normal', skinProfile: { sensitivity: 'medium', pregnancy: 'no', concerns: [], currentProducts: [] } };

/**
 * Cleans pasted text. Returns {error} or {ingredients}.
 * @param {unknown} text
 */
export function prepareGuestInput(text) {
  if (typeof text !== 'string') return { error: 'Paste the ingredient list, separated by commas.' };
  const raw = text.slice(0, GUEST_MAX_CHARS);
  const ingredients = parseIngredients(raw);
  if (ingredients.length < GUEST_MIN_INGREDIENTS) return { error: 'Paste the full ingredient list, separated by commas.' };
  return { ingredients };
}

/**
 * General (non-personal) product check. Pure.
 * @param {string[]} ingredients
 */
export function guestReport(ingredients) {
  const r = checkProduct(ingredients, GUEST_USER, []);
  const strong = r.classes.filter((c) => !c.trace && INGREDIENT_CLASSES[c.cls]?.strong);
  const flags = r.flags.filter((f) => f.level === 'avoid');
  const cautions = [];
  if (strong.length) cautions.push(`${strong.map((c) => c.label).join(' and ')}: ${GUEST_STRONG_CAUTION}`);
  for (const f of r.flags) if (f.level !== 'avoid') cautions.push(f.msg);
  const verdict = flags.length ? 'avoid' : cautions.length ? 'caution' : r.fit.length ? 'good' : 'neutral';
  return {
    ingredientCount: r.ingredientCount,
    classes: r.classes.filter((c) => !c.trace).map((c) => ({ cls: c.cls, label: c.label })),
    cautions: [...flags.map((f) => f.msg), ...cautions],
    placement: r.placement,
    verdict,
    general: true,
    note: GUEST_NOTE,
    disclaimer: r.disclaimer,
  };
}
