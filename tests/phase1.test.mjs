import test from "node:test";
import assert from "node:assert/strict";
import { parseIngredients, checkProduct, scoreProduct, scoreLabel } from "../lib/plan/product-check.js";
import { auditShelf, gateAudit, AUDIT_KINDS } from "../lib/plan/shelf.js";
import { suggestIngredients, isLikeable } from "../lib/plan/ingredients.js";
import { getTierShelfAuditDetail } from "../lib/constants/quotas.js";

const user = (sp = {}, over = {}) => ({
  sex: "female",
  skinType: "combination",
  skinProfile: { concerns: [{ key: "acne", rating: 2 }, { key: "dryness", rating: 3 }], sensitivity: "low", phototype: 3, pregnancy: "no", currentProducts: [], ...sp },
  ...over,
});

const RETINOL = "Aqua, Glycerin, Squalane, Retinol, Niacinamide, Phenoxyethanol";
const CLEANSER = "Aqua, Sodium Cocoyl Isethionate, Cocamidopropyl Betaine, Citric Acid";

test("score is 0-100, explained, and adds up", () => {
  const out = checkProduct(parseIngredients(RETINOL), user());
  assert.ok(Number.isInteger(out.score) && out.score >= 0 && out.score <= 100);
  assert.equal(out.scoreParts.reduce((s, x) => s + x.points, 0), out.score);
  assert.equal(out.scoreLabel, scoreLabel(out.score));
  assert.ok(out.score > 50, "a product that targets your goals beats the neutral baseline");
});

test("an avoid verdict can never score well", () => {
  const out = checkProduct(parseIngredients(RETINOL), user({ pregnancy: "yes" }));
  assert.equal(out.verdict, "avoid");
  assert.ok(out.score <= 25);
  assert.ok(out.scoreParts.some((x) => x.label === "Safety limit") || out.score < 25);
});

test("a plain base product sits on the neutral baseline", () => {
  const out = checkProduct(parseIngredients(CLEANSER), user());
  assert.equal(out.verdict, "neutral");
  assert.equal(out.score, 50);
});

test("scoreProduct caps and clamps", () => {
  assert.equal(scoreProduct({ verdict: "good", fit: [1, 2], flags: [], conflicts: [], concernCount: 2, hasActives: true }).score, 90);
  assert.equal(scoreProduct({ verdict: "caution", fit: [1, 2], flags: [{ level: "caution" }], conflicts: [], concernCount: 2, hasActives: true }).score, 75 - 1);
  assert.equal(scoreProduct({ verdict: "avoid", fit: [], flags: [{ level: "avoid" }, { level: "avoid" }], conflicts: ["x"], concernCount: 1, hasActives: true }).score, 0);
  assert.equal(scoreLabel(95), "Great match");
  assert.equal(scoreLabel(5), "Not for you");
});

test("each detected ingredient carries its benefit text", () => {
  const out = checkProduct(parseIngredients(RETINOL), user());
  for (const c of out.classes) assert.ok(c.benefit, c.cls);
});

test("a plan step that clashes with the product gets a fix, even when only one is strong", () => {
  const steps = [{ cls: "vitc", text: "Apply a vitamin C serum", endDay: null }];
  const out = checkProduct(parseIngredients(RETINOL), user(), steps);
  assert.ok(out.conflicts.some((c) => /Vitamin C in the morning, retinoid at night/.test(c)), out.conflicts.join("|"));
});

test("shelf: benzoyl peroxide with a retinoid, in separate products, gets a fix", () => {
  const r = auditShelf([{ name: "Spot gel", classes: ["bpo"] }, { name: "Retinol", classes: ["retinoid"] }]);
  const f = r.findings.find((x) => x.kind === AUDIT_KINDS.CONFLICT && /benzoyl/i.test(x.msg));
  assert.ok(f);
  assert.match(f.fix, /morning/);
  assert.equal(r.status, "review");
});

test("shelf: one product holding both actives is not a clash between products", () => {
  const r = auditShelf([{ name: "Combo", classes: ["bpo", "retinoid"] }]);
  assert.equal(r.findings.filter((f) => /clash/.test(f.msg)).length, 0);
});

test("shelf: two niacinamide products are doubled up", () => {
  const r = auditShelf([{ name: "A", classes: ["niacinamide"] }, { name: "B", classes: ["niacinamide"] }]);
  const f = r.findings.find((x) => x.kind === AUDIT_KINDS.REDUNDANT);
  assert.ok(f && f.fix);
  assert.match(r.headline, /doubled up/);
});

test("shelf: two products with hydrators are not called redundant", () => {
  const r = auditShelf([{ name: "A", classes: ["hydrator"] }, { name: "B", classes: ["hydrator"] }]);
  assert.equal(r.findings.length, 0);
  assert.equal(r.headline, "Your shelf looks good.");
});

test("shelf: avoid and no-fit items are mismatches; unchecked items are skipped", () => {
  const r = auditShelf([
    { name: "Strong", classes: ["retinoid"], verdict: "avoid", fit: [], flagMsg: "Too strong for sensitive skin." },
    { name: "Random", classes: ["spf"], verdict: "neutral", fit: [] },
    { name: "Fine", classes: ["niacinamide"], verdict: "good", fit: [{ label: "Breakouts" }] },
    { name: "Old", classes: ["vitc"] },
  ]);
  const mismatches = r.findings.filter((f) => f.kind === AUDIT_KINDS.MISMATCH);
  assert.equal(mismatches.length, 2);
  assert.ok(mismatches[0].msg.includes("Too strong"));
});

test("free tier keeps clash warnings but only counts the rest", () => {
  const audit = auditShelf([
    { name: "A", classes: ["niacinamide"] },
    { name: "B", classes: ["niacinamide"] },
    { name: "Ret", classes: ["retinoid"] },
    { name: "BHA", classes: ["acid"] },
  ]);
  const free = gateAudit(audit, false);
  assert.ok(free.findings.length > 0 && free.findings.every((f) => f.kind === AUDIT_KINDS.CONFLICT));
  assert.equal(free.locked, 1);
  const paid = gateAudit(audit, true);
  assert.equal(paid.locked, 0);
  assert.equal(paid.findings.length, audit.findings.length);
  assert.equal(getTierShelfAuditDetail("free"), false);
  assert.equal(getTierShelfAuditDetail("standard"), true);
  assert.equal(getTierShelfAuditDetail("premium"), true);
});

test("ingredient suggestions match concerns and are ingredients, not products", () => {
  const out = suggestIngredients(user());
  assert.ok(out.length > 0 && out.length <= 5);
  assert.ok(out.some((s) => ["niacinamide", "azelaic", "bpo", "retinoid", "acid"].includes(s.cls)));
  for (const s of out) {
    assert.ok(s.label && s.benefit);
    assert.equal(s.cls === "habit", false);
  }
});

test("suggestions leave strong actives out when pregnant, unsure or sensitive", () => {
  for (const u of [user({ pregnancy: "yes" }), user({ sensitivity: "high" }), user({ pregnancy: "prefer_not" })]) {
    const out = suggestIngredients(u);
    assert.equal(out.some((s) => s.strong), false);
  }
});

test("only real ingredient classes can be liked", () => {
  assert.equal(isLikeable("niacinamide"), true);
  assert.equal(isLikeable("habit"), false);
  assert.equal(isLikeable("__proto__"), false);
  assert.equal(isLikeable("toString"), false);
  assert.equal(isLikeable(42), false);
});
