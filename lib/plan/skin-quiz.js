import { SKIN_TYPES } from '../constants/profile.js';

/**
 * A short quiz to find a skin type. Each answer adds points to the types it
 * points at. The result is only a starting guess: the person confirms or
 * changes it on the next screen, so nothing here is final.
 */
export const SKIN_QUIZ = Object.freeze([
  {
    id: 'washed',
    question: 'An hour after washing your face, with nothing on it, it feels...',
    options: [
      { value: 'tight', label: 'Tight or flaky', points: { dry: 3 } },
      { value: 'comfy', label: 'Comfortable', points: { normal: 3 } },
      { value: 'tzone', label: 'Shiny on forehead and nose only', points: { combination: 3 } },
      { value: 'shiny', label: 'Shiny all over', points: { oily: 3 } },
    ],
  },
  {
    id: 'midday',
    question: 'By the afternoon, without touching up, your skin...',
    options: [
      { value: 'matte', label: 'Looks matte or a bit dull', points: { dry: 2, normal: 1 } },
      { value: 'fine', label: 'Looks about the same as morning', points: { normal: 2 } },
      { value: 'tzone', label: 'Is shiny in the T-zone', points: { combination: 2 } },
      { value: 'shiny', label: 'Is shiny and needs blotting', points: { oily: 2 } },
    ],
  },
  {
    id: 'pores',
    question: 'Your pores look...',
    options: [
      { value: 'tiny', label: 'Barely visible', points: { dry: 1, normal: 2 } },
      { value: 'nose', label: 'Visible on nose and chin', points: { combination: 2 } },
      { value: 'large', label: 'Large across cheeks too', points: { oily: 2 } },
    ],
  },
  {
    id: 'reacts',
    question: 'How often does your skin sting, redden or react to products?',
    options: [
      { value: 'rarely', label: 'Rarely', points: {} },
      { value: 'sometimes', label: 'Sometimes', points: {} },
      { value: 'often', label: 'Often', points: { sensitive: 8 } },
    ],
  },
]);

// When two types tie, lean toward the one that is gentlest to be wrong about.
const TIE_ORDER = ['sensitive', 'normal', 'combination', 'dry', 'oily'];

/**
 * @param {Record<string, string>} answers quiz question id -> option value
 * @returns {{type: string, complete: boolean, reason: string}|null} null until something is answered
 */
export function scoreSkinType(answers) {
  const a = answers && typeof answers === 'object' ? answers : {};
  const totals = Object.fromEntries(SKIN_TYPES.map((t) => [t, 0]));
  let answered = 0;
  for (const q of SKIN_QUIZ) {
    const opt = q.options.find((o) => o.value === a[q.id]);
    if (!opt) continue;
    answered++;
    for (const [type, pts] of Object.entries(opt.points)) totals[type] += pts;
  }
  if (!answered) return null;

  const type = [...SKIN_TYPES].sort((x, y) => totals[y] - totals[x] || TIE_ORDER.indexOf(x) - TIE_ORDER.indexOf(y))[0];
  // Nothing scored (only the reaction question answered with "rarely/sometimes"): not enough to say.
  if (totals[type] === 0) return { type: 'normal', complete: answered === SKIN_QUIZ.length, reason: 'Nothing stood out, so we started with normal.' };
  const reason = type === 'sensitive'
    ? 'Your skin reacts often, so we treat it as sensitive.'
    : `Your answers point to ${type} skin.`;
  return { type, complete: answered === SKIN_QUIZ.length, reason };
}
