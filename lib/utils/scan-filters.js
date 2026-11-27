import { isLowConfidence } from "./image-quality.js";

/**
 * What counts as a scan the plan can use. Analysed, has an overall score, and
 * its photo quality is not "low" (a low-quality scan is saved but never counts
 * toward a check-in or a baseline). One definition for the queries and the
 * in-memory check, so they cannot drift apart.
 *
 * A function, not a shared object: Mongoose may cast query conditions in
 * place, so every query gets its own fresh copy.
 */
export const usableScanFilter = (extra = {}) => ({
  ...extra,
  isAnalyzed: true,
  overallScore: { $ne: null },
  "quality.level": { $ne: "low" },
});

/** In-memory twin of usableScanFilter. */
export const isUsableScan = (scan) =>
  Boolean(scan) && scan.isAnalyzed !== false && typeof scan.overallScore === "number" && !isLowConfidence(scan);
