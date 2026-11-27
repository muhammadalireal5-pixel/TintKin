import test from "node:test";
import assert from "node:assert/strict";
import { CONFLICT_PAIRS, findConflict, conflictsAmong } from "../lib/plan/conflicts.js";
import { CONFLICTS, conflicts, classOf, classesIn, INGREDIENT_CLASSES, CLASS_BENEFITS, CLASS_CONCERNS } from "../lib/plan/knowledge.js";
import { validateOnboarding } from "../lib/validations/onboarding.js";
import { normalizeTier, PLAN_TIERS } from "../lib/constants/plan.js";

test("plan-blocking conflicts are unchanged by the new table", () => {
  assert.deepEqual(CONFLICTS, [["retinoid", "acid"], ["retinoid", "vitc"], ["acid", "vitc"]]);
  assert.equal(conflicts("acid", "retinoid"), true);
  assert.equal(conflicts("retinoid", "bpo"), false); // shelf warning only, not a plan rule
  assert.equal(conflicts("niacinamide", "retinoid"), false);
});

test("findConflict works in either order and ignores junk", () => {
  assert.ok(findConflict("bpo", "retinoid").fix);
  assert.equal(findConflict("retinoid", "retinoid"), null);
  assert.equal(findConflict(null, "acid"), null);
  assert.equal(conflictsAmong(["vitc", "bpo", "niacinamide"]).length, 1);
  assert.deepEqual(conflictsAmong(null), []);
});

test("every conflict pair uses real classes and has a fix", () => {
  for (const p of CONFLICT_PAIRS) {
    assert.ok(INGREDIENT_CLASSES[p.a] && INGREDIENT_CLASSES[p.b], `${p.a}/${p.b}`);
    assert.ok(p.fix && p.why);
  }
});

test("benzoyl peroxide is recognised and every class has benefit text", () => {
  assert.equal(classOf("2.5% Benzoyl Peroxide gel"), "bpo");
  assert.deepEqual(classesIn("Benzoyl Peroxide, Glycerin"), ["hydrator", "bpo"]);
  assert.ok(CLASS_CONCERNS.bpo.includes("acne"));
  for (const cls of Object.keys(INGREDIENT_CLASSES)) {
    if (cls === "habit") continue;
    assert.ok(CLASS_BENEFITS[cls], cls);
  }
});

const base = { birthDate: "1995-05-05", sex: "female", skinType: "oily", concerns: [{ key: "acne", rating: 2 }] };

test("old onboarding payloads still validate and leave new fields unset", () => {
  const r = validateOnboarding(base);
  assert.equal(r.isValid, true);
  assert.equal(r.sanitized.skinProfile.primaryChallenge, undefined);
  assert.equal(r.sanitized.skinProfile.ageYears, undefined);
});

test("new optional fields are accepted when valid and dropped when not", () => {
  const ok = validateOnboarding({ ...base, primaryChallenge: "acne", ageYears: 29 });
  assert.equal(ok.sanitized.skinProfile.primaryChallenge, "acne");
  assert.equal(ok.sanitized.skinProfile.ageYears, 29);
  const bad = validateOnboarding({ ...base, primaryChallenge: "nonsense", ageYears: 12 });
  assert.equal(bad.isValid, true);
  assert.equal(bad.sanitized.skinProfile.primaryChallenge, undefined);
  assert.equal(bad.sanitized.skinProfile.ageYears, undefined);
});

test("plan tier falls back to medium", () => {
  assert.deepEqual(PLAN_TIERS, ["basic", "medium", "advanced"]);
  assert.equal(normalizeTier("advanced"), "advanced");
  assert.equal(normalizeTier("huge"), "medium");
  assert.equal(normalizeTier(undefined), "medium");
});
