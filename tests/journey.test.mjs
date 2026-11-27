import { test } from "node:test";
import assert from "node:assert/strict";

const { journeyStage, routeForStage, STAGE } = await import("../lib/journey.js");

test("stage follows onboarding then plan", () => {
  assert.equal(journeyStage({ onboardingComplete: false, hasPlan: false }), STAGE.NEEDS_ONBOARDING);
  assert.equal(journeyStage({ onboardingComplete: true, hasPlan: false }), STAGE.NEEDS_PLAN);
  assert.equal(journeyStage({ onboardingComplete: true, hasPlan: true }), STAGE.ACTIVE);
});

test("a plan without finished onboarding still means onboarding", () => {
  assert.equal(journeyStage({ onboardingComplete: false, hasPlan: true }), STAGE.NEEDS_ONBOARDING);
});

test("each stage has one home route", () => {
  assert.equal(routeForStage(STAGE.NEEDS_ONBOARDING), "/onboarding");
  assert.equal(routeForStage(STAGE.NEEDS_PLAN), "/welcome");
  assert.equal(routeForStage(STAGE.ACTIVE), "/dashboard");
});
