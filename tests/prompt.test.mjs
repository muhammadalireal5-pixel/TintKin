import { test } from "node:test";
import assert from "node:assert/strict";

const { planPrompt } = await import("../lib/plan/state.js");

const base = { needsRatings: false, pendingReview: false, expired: false, nextCheckIn: null };

test("nothing pending -> none", () => {
  assert.equal(planPrompt(base), "none");
  assert.equal(planPrompt({ ...base, nextCheckIn: { isDue: false } }), "none");
});

test("each flag alone maps to its prompt", () => {
  assert.equal(planPrompt({ ...base, needsRatings: true }), "ratings");
  assert.equal(planPrompt({ ...base, pendingReview: true }), "review");
  assert.equal(planPrompt({ ...base, expired: true }), "next_plan");
  assert.equal(planPrompt({ ...base, nextCheckIn: { isDue: true } }), "check_in");
});

test("overlapping flags resolve in one fixed order: ratings > review > next_plan > check_in", () => {
  assert.equal(planPrompt({ needsRatings: true, pendingReview: true, expired: true, nextCheckIn: { isDue: true } }), "ratings");
  assert.equal(planPrompt({ ...base, pendingReview: true, expired: true, nextCheckIn: { isDue: true } }), "review");
  assert.equal(planPrompt({ ...base, expired: true, nextCheckIn: { isDue: true } }), "next_plan");
});
