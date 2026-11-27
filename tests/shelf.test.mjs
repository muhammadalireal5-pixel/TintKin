import test from "node:test";
import assert from "node:assert/strict";
import { auditShelf, activeClasses, shelfBadge } from "../lib/plan/shelf.js";
import { prepareGuestInput, guestReport, GUEST_EXAMPLE, GUEST_MAX_CHARS } from "../lib/plan/guest-check.js";
import { parseIngredients } from "../lib/plan/product-check.js";

test("badge collapses to three states", () => {
  assert.equal(shelfBadge("good").label, "Good fit");
  assert.equal(shelfBadge("neutral").key, "fit");
  assert.equal(shelfBadge("caution").label, "Use with care");
  assert.equal(shelfBadge("avoid").label, "Not for you right now");
});

test("activeClasses skips trace and unknown classes", () => {
  const out = activeClasses({ classes: [{ cls: "retinoid", trace: false }, { cls: "acid", trace: true }, { cls: "nope" }, { cls: "retinoid" }] });
  assert.deepEqual(out, ["retinoid"]);
});

test("retinoid plus AHA/BHA on one shelf is flagged", () => {
  const r = auditShelf([{ name: "Retinol", classes: ["retinoid"] }, { name: "BHA", classes: ["acid"] }]);
  assert.equal(r.status, "review");
  assert.ok(r.findings.some((f) => /same routine/.test(f.msg)));
});

test("two products with the same strong class are flagged", () => {
  const r = auditShelf([{ name: "A", classes: ["acid"] }, { name: "B", classes: ["acid"] }]);
  assert.equal(r.status, "review");
});

test("gentle shelf is clear; empty and junk input is safe", () => {
  assert.equal(auditShelf([{ name: "A", classes: ["niacinamide"] }, { name: "B", classes: ["hydrator", "spf"] }]).status, "clear");
  assert.equal(auditShelf([]).status, "clear");
  assert.equal(auditShelf(null).status, "clear");
  assert.equal(auditShelf([{ classes: ["bogus"] }]).status, "clear");
});

test("azelaic next to a strong active gets an info note only", () => {
  const r = auditShelf([{ name: "Aza", classes: ["azelaic"] }, { name: "Ret", classes: ["retinoid"] }]);
  assert.equal(r.status, "clear");
  assert.equal(r.findings[0].level, "info");
});

test("guest input validation", () => {
  assert.ok(prepareGuestInput(42).error);
  assert.ok(prepareGuestInput("Aqua, Glycerin").error);
  assert.equal(prepareGuestInput(GUEST_EXAMPLE).ingredients.length, 8);
  const long = Array.from({ length: 900 }, (_, i) => `Ingredient${i}`).join(", ");
  assert.ok(long.length > GUEST_MAX_CHARS);
  assert.ok(prepareGuestInput(long).ingredients.length <= 80);
});

test("guest report is general and carries strong-active caution", () => {
  const r = guestReport(parseIngredients(GUEST_EXAMPLE));
  assert.equal(r.general, true);
  assert.match(r.note, /Sign up/);
  assert.equal(r.verdict, "caution");
  assert.ok(r.cautions.some((c) => /strong active/.test(c)));
});

test("guest report for a plain moisturiser has no caution", () => {
  const r = guestReport(parseIngredients("Aqua, Glycerin, Squalane, Cetyl Alcohol, Phenoxyethanol"));
  assert.ok(["neutral", "good"].includes(r.verdict));
  assert.equal(r.cautions.length, 0);
});
