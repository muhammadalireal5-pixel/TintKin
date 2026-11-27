import { INGREDIENT_CLASSES, CLASS_CONCERNS, CLASS_BENEFITS } from './knowledge.js';
import { classifyProfile } from './engine.js';
import { CONCERNS } from '../constants/profile.js';

export const LIKED_MAX = 20;

/** True for a class key a person can save as a liked ingredient. */
export function isLikeable(cls) {
  return typeof cls === 'string' && Object.hasOwn(INGREDIENT_CLASSES, cls) && cls !== 'habit';
}

/**
 * Ingredients (not products) worth looking for, given the person's concerns.
 * Struggling concerns and the top priority weigh more. Strong actives are left
 * out for anyone sensitive, pregnant or unsure, the same way the plan does.
 * @param {object} user
 * @param {{limit?: number}} [opts]
 */
export function suggestIngredients(user, { limit = 5 } = {}) {
  const p = classifyProfile(user);
  const weights = new Map();
  p.concerns.forEach((c, i) => {
    const w = 6 - c.rating + (i === 0 ? 2 : 0);
    for (const [cls, keys] of Object.entries(CLASS_CONCERNS)) {
      if (keys.includes(c.key)) weights.set(cls, (weights.get(cls) ?? 0) + w);
    }
  });
  weights.set('spf', (weights.get('spf') ?? 0) + 1);

  const using = new Set([
    p.usesRetinoid && 'retinoid',
    p.usesAcids && 'acid',
    p.usesVitC && 'vitc',
  ].filter(Boolean));

  return [...weights.entries()]
    .filter(([cls]) => isLikeable(cls) && !(INGREDIENT_CLASSES[cls].strong && (p.avoidUnsafe || p.sensitive)))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([cls]) => {
      const info = INGREDIENT_CLASSES[cls];
      const helps = p.concerns.filter((c) => (CLASS_CONCERNS[cls] ?? []).includes(c.key)).map((c) => CONCERNS[c.key]?.label ?? c.key);
      return {
        cls,
        label: info.label,
        benefit: CLASS_BENEFITS[cls] ?? '',
        slot: info.slot,
        strong: info.strong,
        helps,
        using: using.has(cls),
        note: info.strong ? 'Strong. Start slowly and patch test.' : '',
      };
    });
}
