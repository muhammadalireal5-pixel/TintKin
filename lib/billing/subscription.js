import { ACTIVE_SUBSCRIPTION_TIERS, TIERS } from "../constants/tiers.js";

/**
 * Subscription lifecycle as one explicit state machine.
 *
 *   none ──active──▶ active ──canceled──▶ cancelling ──revoked──▶ ended
 *                      │  ▲                   │                     │
 *                      │  └────── active ─────┘ (re-subscribed)     │
 *                      └──────────── revoked ─────────────▶ ended   │
 *   ended ──active──▶ active (comes back)                           │
 *
 * `updated` (plan change) only applies while active or cancelling; a late one
 * after the subscription ended is ignored. Events older than the last one we
 * applied are ignored too, so out-of-order delivery cannot resurrect access.
 *
 * Pure: takes the stored fields and one event, returns the fields to set (or
 * null for "ignore"). The webhook route does the I/O.
 */
export const SUB_STATUS = Object.freeze({
  NONE: "none",
  ACTIVE: "active",
  CANCELLING: "cancelling", // paid access continues until currentPeriodEnd
  ENDED: "ended",
});

export const SUB_EVENT = Object.freeze({
  ACTIVE: "active",
  UPDATED: "updated",
  CANCELED: "canceled",
  REVOKED: "revoked",
});

/** Status of a user, deriving it for accounts created before the field existed. */
export function subscriptionStatusOf(user) {
  if (user?.subscriptionStatus) return user.subscriptionStatus;
  return user?.isSubscribed && ACTIVE_SUBSCRIPTION_TIERS.includes(user.tier) ? SUB_STATUS.ACTIVE : SUB_STATUS.NONE;
}

const toDate = (v) => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * @param {object} user   stored fields: tier, isSubscribed, subscriptionStatus, subscribedAt, lastBillingEventAt
 * @param {{type: string, tier?: string, subscriptionId?: string, periodEnd?: any, at?: any}} event
 * @returns {object|null} fields to $set, or null when the event must be ignored
 */
export function reduceSubscription(user, event) {
  const status = subscriptionStatusOf(user);
  const at = toDate(event.at);
  const last = toDate(user?.lastBillingEventAt);
  if (at && last && at < last) return null; // stale

  const stamp = at ? { lastBillingEventAt: at } : {};
  const periodEnd = toDate(event.periodEnd);

  switch (event.type) {
    case SUB_EVENT.ACTIVE: {
      if (!ACTIVE_SUBSCRIPTION_TIERS.includes(event.tier)) return null;
      return {
        tier: event.tier,
        isSubscribed: true,
        subscriptionStatus: SUB_STATUS.ACTIVE,
        ...(periodEnd ? { currentPeriodEnd: periodEnd } : {}),
        ...(event.subscriptionId ? { polarSubscriptionId: event.subscriptionId } : {}),
        ...(user?.subscribedAt ? {} : { subscribedAt: new Date() }),
        ...stamp,
      };
    }
    case SUB_EVENT.UPDATED: {
      if (status !== SUB_STATUS.ACTIVE && status !== SUB_STATUS.CANCELLING) return null;
      if (!ACTIVE_SUBSCRIPTION_TIERS.includes(event.tier)) return null;
      return {
        tier: event.tier,
        isSubscribed: true,
        subscriptionStatus: status, // a plan change does not undo a pending cancellation
        ...(periodEnd ? { currentPeriodEnd: periodEnd } : {}),
        ...stamp,
      };
    }
    case SUB_EVENT.CANCELED: {
      if (status === SUB_STATUS.ENDED || status === SUB_STATUS.NONE) return null;
      return {
        subscriptionStatus: SUB_STATUS.CANCELLING,
        ...(periodEnd ? { currentPeriodEnd: periodEnd } : {}),
        ...stamp,
      };
    }
    case SUB_EVENT.REVOKED:
      return {
        tier: TIERS.FREE,
        isSubscribed: false,
        subscriptionStatus: SUB_STATUS.ENDED,
        ...stamp,
      };
    default:
      return null;
  }
}

/** Fields for a manual tier change (admin override, demo switch) so status never drifts from tier. */
export function manualTierFields(tier) {
  const paid = ACTIVE_SUBSCRIPTION_TIERS.includes(tier);
  return { tier, isSubscribed: paid, subscriptionStatus: paid ? SUB_STATUS.ACTIVE : SUB_STATUS.NONE };
}
