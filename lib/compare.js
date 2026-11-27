// Pure helpers for the first-scan vs latest-scan comparison.

export const COMPARE_METRICS = ["wrinkles", "firmness", "spots", "radiance"];
const DAY_MS = 86400000;

/**
 * Whole days between two dates (never negative); null if either is invalid.
 * @param {string|number|Date} from
 * @param {string|number|Date} to
 */
export function gapInDays(from, to) {
  const a = new Date(from).getTime();
  const b = new Date(to).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / DAY_MS));
}

/**
 * "Same day", "5 days apart", "3 weeks apart", "4 months apart".
 * @param {number|null|undefined} days
 */
export function describeGap(days) {
  if (typeof days !== "number" || Number.isNaN(days)) return "";
  if (days < 1) return "Same day";
  if (days < 14) return `${days} ${days === 1 ? "day" : "days"} apart`;
  if (days < 60) return `${Math.round(days / 7)} weeks apart`;
  const months = Math.round(days / 30.4);
  return `${months} ${months === 1 ? "month" : "months"} apart`;
}

/** @param {unknown} v @returns {number|null} */
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * later minus earlier, or null when either side is missing.
 * @param {unknown} earlier
 * @param {unknown} later
 */
export function delta(earlier, later) {
  const a = num(earlier);
  const b = num(later);
  return a === null || b === null ? null : Math.round((b - a) * 10) / 10;
}

/**
 * Compares two analyzed scans. Returns null unless there are two distinct
 * scans, so callers can show an empty state.
 * @typedef {{_id?: string, takenAt: string|Date, overallScore?: number|null, skinAge?: number|null, scores?: Record<string, number>|null}} ScanLike
 * @param {ScanLike|null|undefined} first
 * @param {ScanLike|null|undefined} latest
 */
export function compareScans(first, latest) {
  if (!first || !latest) return null;
  if (first._id && latest._id && first._id === latest._id) return null;
  const gapDays = gapInDays(first.takenAt, latest.takenAt);
  if (gapDays === null) return null;
  return {
    gapDays,
    gapLabel: describeGap(gapDays),
    overall: delta(first.overallScore, latest.overallScore),
    skinAge: delta(first.skinAge, latest.skinAge),
    metrics: COMPARE_METRICS.map((key) => ({
      key,
      from: num(first.scores?.[key]),
      to: num(latest.scores?.[key]),
      change: delta(first.scores?.[key], latest.scores?.[key]),
    })),
  };
}

/**
 * "+3", "-2", "No change", or a dash.
 * @param {number|null|undefined} d
 */
export function formatDelta(d) {
  if (d === null || d === undefined) return "—";
  if (d === 0) return "No change";
  return d > 0 ? `+${d}` : `${d}`;
}
