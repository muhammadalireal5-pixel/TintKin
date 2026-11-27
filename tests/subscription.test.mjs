import { test } from "node:test";
import assert from "node:assert/strict";

const { ALLOWED_ADMIN_TIERS, TIERS } = await import("../lib/constants/tiers.js");
const { reduceSubscription, subscriptionStatusOf, manualTierFields, SUB_STATUS, SUB_EVENT } = await import("../lib/billing/subscription.js");

const t = (s) => new Date(`2026-11-${s}T00:00:00Z`);
const apply = (user, event) => {
  const set = reduceSubscription(user, event);
  return set ? { ...user, ...set } : user;
};

test("status is derived for accounts that predate the field", () => {
  assert.equal(subscriptionStatusOf({ tier: "premium", isSubscribed: true }), SUB_STATUS.ACTIVE);
  assert.equal(subscriptionStatusOf({ tier: "free", isSubscribed: false }), SUB_STATUS.NONE);
  assert.equal(subscriptionStatusOf({ tier: "standard", isSubscribed: false }), SUB_STATUS.NONE);
});

test("none -> active -> cancelling -> ended -> active", () => {
  let u = { tier: "free", isSubscribed: false };
  u = apply(u, { type: SUB_EVENT.ACTIVE, tier: "standard", subscriptionId: "sub_1", periodEnd: t("30"), at: t("01") });
  assert.deepEqual([u.tier, u.isSubscribed, u.subscriptionStatus, u.polarSubscriptionId], ["standard", true, "active", "sub_1"]);
  assert.ok(u.subscribedAt);

  u = apply(u, { type: SUB_EVENT.CANCELED, periodEnd: t("30"), at: t("05") });
  assert.equal(u.subscriptionStatus, SUB_STATUS.CANCELLING);
  assert.equal(u.tier, "standard", "access continues until the period ends");
  assert.equal(u.isSubscribed, true);

  u = apply(u, { type: SUB_EVENT.REVOKED, at: t("30") });
  assert.deepEqual([u.tier, u.isSubscribed, u.subscriptionStatus], ["free", false, "ended"]);

  u = apply(u, { type: SUB_EVENT.ACTIVE, tier: "premium", subscriptionId: "sub_2", periodEnd: t("31"), at: t("31") });
  assert.deepEqual([u.tier, u.isSubscribed, u.subscriptionStatus, u.polarSubscriptionId], ["premium", true, "active", "sub_2"]);
});

test("a late 'updated' after revoke cannot resurrect paid access", () => {
  let u = { tier: "premium", isSubscribed: true, subscriptionStatus: "active", lastBillingEventAt: t("01") };
  u = apply(u, { type: SUB_EVENT.REVOKED, at: t("10") });
  // delivered late, and stamped earlier than the revoke
  assert.equal(reduceSubscription(u, { type: SUB_EVENT.UPDATED, tier: "premium", at: t("09") }), null);
  // even with no timestamp at all, the state itself refuses it
  assert.equal(reduceSubscription(u, { type: SUB_EVENT.UPDATED, tier: "premium" }), null);
  assert.equal(u.tier, "free");
});

test("stale events are ignored by timestamp", () => {
  const u = { tier: "standard", isSubscribed: true, subscriptionStatus: "active", lastBillingEventAt: t("10") };
  assert.equal(reduceSubscription(u, { type: SUB_EVENT.ACTIVE, tier: "premium", at: t("09") }), null);
  assert.ok(reduceSubscription(u, { type: SUB_EVENT.ACTIVE, tier: "premium", at: t("11") }));
});

test("a plan change keeps a pending cancellation", () => {
  const u = { tier: "standard", isSubscribed: true, subscriptionStatus: "cancelling" };
  const next = apply(u, { type: SUB_EVENT.UPDATED, tier: "premium", periodEnd: t("30") });
  assert.equal(next.tier, "premium");
  assert.equal(next.subscriptionStatus, SUB_STATUS.CANCELLING);
});

test("cancel on a user with no subscription is ignored", () => {
  assert.equal(reduceSubscription({ tier: "free", isSubscribed: false }, { type: SUB_EVENT.CANCELED }), null);
  assert.equal(reduceSubscription({ tier: "free", subscriptionStatus: "ended" }, { type: SUB_EVENT.CANCELED }), null);
});

test("unknown product (no paid tier) and unknown events change nothing", () => {
  const u = { tier: "free", isSubscribed: false };
  assert.equal(reduceSubscription(u, { type: SUB_EVENT.ACTIVE, tier: undefined }), null);
  assert.equal(reduceSubscription(u, { type: "mystery", tier: "premium" }), null);
});

test("manual tier changes keep status in step with tier", () => {
  assert.deepEqual(manualTierFields("premium"), { tier: "premium", isSubscribed: true, subscriptionStatus: "active" });
  assert.deepEqual(manualTierFields("free"), { tier: "free", isSubscribed: false, subscriptionStatus: "none" });
  // "pending" was removed as a tier; admins can only pick real ones.
  assert.equal(ALLOWED_ADMIN_TIERS.includes("pending"), false);
  assert.equal("PENDING" in TIERS, false);
});
