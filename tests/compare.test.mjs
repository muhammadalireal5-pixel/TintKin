import test from "node:test";
import assert from "node:assert/strict";
import { gapInDays, describeGap, delta, compareScans, formatDelta } from "../lib/compare.js";

test("gapInDays counts whole days and never goes negative", () => {
  assert.equal(gapInDays("2026-10-01", "2026-10-11"), 10);
  assert.equal(gapInDays("2026-10-11", "2026-10-01"), 0);
  assert.equal(gapInDays("nope", "2026-10-01"), null);
});

test("describeGap picks a readable unit", () => {
  assert.equal(describeGap(0), "Same day");
  assert.equal(describeGap(1), "1 day apart");
  assert.equal(describeGap(6), "6 days apart");
  assert.equal(describeGap(21), "3 weeks apart");
  assert.equal(describeGap(91), "3 months apart");
  assert.equal(describeGap(null), "");
});

test("delta and formatDelta handle missing values", () => {
  assert.equal(delta(60, 66), 6);
  assert.equal(delta(70, 64.5), -5.5);
  assert.equal(delta(null, 5), null);
  assert.equal(formatDelta(6), "+6");
  assert.equal(formatDelta(-2), "-2");
  assert.equal(formatDelta(0), "No change");
  assert.equal(formatDelta(null), "—");
});

test("compareScans returns null without two distinct scans", () => {
  const a = { _id: "1", takenAt: "2026-10-01", overallScore: 60 };
  assert.equal(compareScans(null, a), null);
  assert.equal(compareScans(a, a), null);
});

test("compareScans builds per-metric deltas", () => {
  const first = { _id: "1", takenAt: "2026-09-01", overallScore: 60, skinAge: 40, scores: { wrinkles: 50, firmness: 60 } };
  const latest = { _id: "2", takenAt: "2026-10-13", overallScore: 66, skinAge: 38, scores: { wrinkles: 55, firmness: 58, spots: 70 } };
  const r = compareScans(first, latest);
  assert.equal(r.gapDays, 42);
  assert.equal(r.gapLabel, "6 weeks apart");
  assert.equal(r.overall, 6);
  assert.equal(r.skinAge, -2);
  assert.equal(r.metrics.find((m) => m.key === "wrinkles").change, 5);
  assert.equal(r.metrics.find((m) => m.key === "firmness").change, -2);
  assert.equal(r.metrics.find((m) => m.key === "spots").change, null);
});
