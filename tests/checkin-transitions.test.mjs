import { test } from "node:test";
import assert from "node:assert/strict";

const { CHECKIN_TRANSITIONS, canMoveCheckIn, dueCheckIn, completeCheckIn, applyScanToPlan, applySelfCheckIn } = await import("../lib/plan/state.js");
const { CHECKIN_STATUS } = await import("../lib/constants/plan.js");
const { usableScanFilter, isUsableScan } = await import("../lib/utils/scan-filters.js");

const { UPCOMING, DONE, MISSED } = CHECKIN_STATUS;
const ci = (day, status = UPCOMING, extra = {}) => ({ day, status, ...extra });
const plan = (checkIns, extra = {}) => ({ checkIns, focus: [], latest: null, ...extra });

test("the table only allows upcoming -> done | missed", () => {
  assert.deepEqual(CHECKIN_TRANSITIONS[UPCOMING], [DONE, MISSED]);
  assert.deepEqual(CHECKIN_TRANSITIONS[DONE], []);
  assert.deepEqual(CHECKIN_TRANSITIONS[MISSED], []);
  assert.equal(canMoveCheckIn(UPCOMING, DONE), true);
  assert.equal(canMoveCheckIn(DONE, UPCOMING), false);
  assert.equal(canMoveCheckIn(MISSED, DONE), false, "a missed check-in cannot be completed later");
  assert.equal(canMoveCheckIn(DONE, MISSED), false);
  assert.equal(canMoveCheckIn("nonsense", DONE), false);
});

test("dueCheckIn picks the latest upcoming one that is due, never on day 1", () => {
  const list = [ci(7), ci(14), ci(21)];
  assert.equal(dueCheckIn(list, 1), null, "day 1 is the baseline");
  assert.equal(dueCheckIn(list, 3), null, "nothing due yet");
  assert.equal(dueCheckIn(list, 7).day, 7);
  assert.equal(dueCheckIn(list, 15).day, 14, "the latest one that is due, not the earliest");
  assert.equal(dueCheckIn([ci(7, DONE), ci(14, MISSED)], 30), null, "decided check-ins are never due again");
});

test("completeCheckIn finishes the target and misses earlier upcoming ones", () => {
  const list = [ci(7), ci(14), ci(21)];
  const out = completeCheckIn(list, list[1], { method: "scan", completedAt: "t" });
  assert.deepEqual(out.map((c) => c.status), [MISSED, DONE, UPCOMING]);
  assert.equal(out[1].method, "scan");
  assert.notStrictEqual(out[0], list[0], "returns copies, never the inputs");
  assert.equal(list[0].status, UPCOMING, "the input is not mutated");
});

test("completeCheckIn cannot re-decide a check-in that is already done or missed", () => {
  const list = [ci(7, MISSED), ci(14, DONE, { method: "scan", ratings: { a: 1 } }), ci(21)];
  const out = completeCheckIn(list, list[1], { method: "self", ratings: { a: 5 } });
  assert.equal(out[1].method, "scan", "an already-done check-in keeps its data");
  assert.deepEqual(out[1].ratings, { a: 1 });
  assert.equal(out[0].status, MISSED);
  assert.equal(out[2].status, UPCOMING);
});

test("applyScanToPlan: same behaviour as before the refactor", () => {
  const p = plan([ci(7), ci(14)]);
  const scan = { selfieId: "s1", takenAt: new Date("2026-11-20"), overallScore: 70, scores: { wrinkles: 60 } };
  const r = applyScanToPlan(p, scan, 14);
  assert.equal(r.completedDay, 14);
  assert.deepEqual(r.checkIns.map((c) => c.status), [MISSED, DONE]);
  assert.equal(r.checkIns[1].method, "scan");
  assert.equal(r.checkIns[1].selfieId, "s1");
  assert.equal(r.checkIns[1].overallScore, 70);
  assert.equal(r.latest.selfieId, "s1");

  const baseline = applyScanToPlan(p, scan, 1);
  assert.equal(baseline.completedDay, null, "a day-1 scan never completes a check-in");
  assert.deepEqual(baseline.checkIns.map((c) => c.status), [UPCOMING, UPCOMING]);
  assert.equal(baseline.latest.selfieId, "s1", "but it still refreshes latest");
});

test("applySelfCheckIn: same behaviour as before the refactor", () => {
  const p = plan([ci(7), ci(14)], { focus: [{ metric: "acne", scale: "rating", baseline: 2, target: 4 }] });
  const none = applySelfCheckIn(p, {}, 14);
  assert.equal(none.completedDay, null, "no valid ratings, nothing completes");
  assert.deepEqual(none.checkIns.map((c) => c.status), [UPCOMING, UPCOMING]);

  const early = applySelfCheckIn(p, { acne: 3 }, 1);
  assert.equal(early.completedDay, null, "never on day 1");

  const r = applySelfCheckIn(p, { acne: 3 }, 14, new Date("2026-11-20"));
  assert.equal(r.completedDay, 14);
  assert.deepEqual(r.checkIns.map((c) => c.status), [MISSED, DONE]);
  assert.equal(r.checkIns[1].method, "self");
  assert.deepEqual(r.checkIns[1].ratings, { acne: 3 });
});

test("usableScanFilter matches the in-memory check and gives a fresh object each time", () => {
  const f = usableScanFilter({ userId: "u1" });
  assert.deepEqual(f, { userId: "u1", isAnalyzed: true, overallScore: { $ne: null }, "quality.level": { $ne: "low" } });
  const g = usableScanFilter({ userId: "u1" });
  assert.notStrictEqual(f, g);
  assert.notStrictEqual(f.overallScore, g.overallScore, "nested conditions are not shared, so casting in place is safe");
  assert.equal(Object.isFrozen(f.overallScore), false);

  assert.equal(isUsableScan({ isAnalyzed: true, overallScore: 71, quality: { level: "good" } }), true);
  assert.equal(isUsableScan({ overallScore: 71 }), true, "quality is optional");
  assert.equal(isUsableScan({ isAnalyzed: true, overallScore: 71, quality: { level: "low" } }), false);
  assert.equal(isUsableScan({ isAnalyzed: true, overallScore: null }), false);
  assert.equal(isUsableScan({ isAnalyzed: false, overallScore: 60 }), false);
  assert.equal(isUsableScan(null), false);
});
