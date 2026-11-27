import { projectTrajectory } from '../../app/lib/predict.js';
import { CONCERNS } from '../constants/profile.js';

/**
 * The onboarding "small steps add up" preview. It runs the same What-If model
 * the app uses for scans, on an EXAMPLE starting score (nobody has been scanned
 * yet), so the numbers show the shape of the effect and are never a promise.
 */
export const PREVIEW_START = 52;
export const PREVIEW_YEARS = 10;

const SCENARIOS = [
  { key: 'none', label: 'No routine', steps: 0, interventions: [] },
  { key: 'one', label: 'One step: daily sunscreen', steps: 1, interventions: ['daily_spf'] },
  { key: 'three', label: 'Three steps: cleanse, moisturise, sunscreen', steps: 3, interventions: ['cleanser', 'moisturizer', 'daily_spf'] },
];

/** The scan metric a concern is measured by, falling back to radiance when it has none. */
export function previewMetric(concernKey) {
  return CONCERNS[concernKey]?.scanMetric ?? 'radiance';
}

/**
 * @param {string} [concernKey] the person's top concern
 * @returns {{metric: string, start: number, years: number, rows: Array<{key: string, label: string, steps: number, score: number, change: number}>}}
 */
export function buildPreview(concernKey) {
  const metric = previewMetric(concernKey);
  const rows = SCENARIOS.map((s) => {
    const out = projectTrajectory({ [metric]: PREVIEW_START }, PREVIEW_YEARS, [], s.interventions);
    const score = Math.round(out.scores[metric]);
    return { key: s.key, label: s.label, steps: s.steps, score, change: score - PREVIEW_START };
  });
  return { metric, start: PREVIEW_START, years: PREVIEW_YEARS, rows };
}
