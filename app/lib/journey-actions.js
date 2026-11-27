"use server";

import { redirect } from "next/navigation";
import crypto from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { getAuthenticatedUser, findSessionUser, SESSION_EXPIRED_PATH } from "@/app/lib/auth-server";
import { connectDb, User, JournalEntry, ProductCheck } from "./mongoose";
import { checkRateLimit } from "./rate-limit";
import { findActivePlan } from "./plan";
import { getBaseUrl } from "./url";
import { getLocalDayKey, normalizeTimezone } from "@/lib/utils/date";
import { encryptField } from "@/lib/utils/field-crypto";
import { parseEntry, isDayKey, JOURNAL_LIST_LIMIT } from "@/lib/journal";
import {
  generateReferralCode, normalizeReferralCode, referralLink, rewardsLeft,
  REFERRAL_REWARD_SCANS, REFERRAL_MAX_REWARDS,
} from "@/lib/referral";
import { INGREDIENT_CLASSES } from "@/lib/plan/knowledge";
import { SHELF_MAX } from "@/lib/plan/shelf";

async function getUser() {
  await connectDb();
  const decoded = await getAuthenticatedUser().catch(() => null);
  if (!decoded) redirect("/sign-in");
  const user = await findSessionUser(decoded);
  if (!user) redirect(SESSION_EXPIRED_PATH);
  return user;
}

const rethrowRedirect = (err) => {
  if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
};

const entryView = (doc) => ({
  id: String(doc._id),
  dayKey: doc.dayKey,
  text: doc.text || "",
  feeling: doc.feeling || null,
});

/** The most recent journal entries, newest first. */
export async function getJournal() {
  try {
    const user = await getUser();
    const docs = await JournalEntry.find({ userId: user._id }).sort({ dayKey: -1 }).limit(JOURNAL_LIST_LIMIT);
    const today = getLocalDayKey(normalizeTimezone(user.timezone));
    return { success: true, today, entries: docs.map((d) => entryView(d.toObject({ getters: true }))) };
  } catch (err) {
    rethrowRedirect(err);
    Sentry.captureException(err, { tags: { scope: "journal-list" } });
    return { success: false, today: "", entries: [] };
  }
}

/** Saves (or replaces) the note for a day. Defaults to the user's today. */
export async function saveJournalEntry({ text, feeling, dayKey } = {}) {
  try {
    const user = await getUser();
    const rate = await checkRateLimit(String(user._id), "journal_save", 30, 60000);
    if (!rate.allowed) return { success: false, error: `Slow down a little. Try again in ${rate.retryAfter}s.` };
    const parsed = parseEntry({ text, feeling });
    if (!parsed.ok) return { success: false, error: parsed.error };

    const today = getLocalDayKey(normalizeTimezone(user.timezone));
    // Only today or a past day (never the future), so the journal stays honest.
    const day = dayKey == null ? today : dayKey;
    if (!isDayKey(day) || day > today) return { success: false, error: "That day isn't valid." };

    const doc = await JournalEntry.findOneAndUpdate(
      { userId: user._id, dayKey: day },
      { $set: { text: encryptField(parsed.text), feeling: parsed.feeling, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
      { upsert: true, new: true },
    );
    return { success: true, entry: entryView(doc.toObject({ getters: true })) };
  } catch (err) {
    rethrowRedirect(err);
    Sentry.captureException(err, { tags: { scope: "journal-save" } });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

export async function deleteJournalEntry(id) {
  try {
    const user = await getUser();
    if (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id)) return { success: false, error: "Entry not found." };
    await JournalEntry.deleteOne({ _id: id, userId: user._id });
    return { success: true };
  } catch (err) {
    rethrowRedirect(err);
    Sentry.captureException(err, { tags: { scope: "journal-delete" } });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

/** Routine, saved products and liked ingredients: the read-only half of the profile hub. */
export async function getJourneyOverview() {
  try {
    const user = await getUser();
    const [plan, shelf] = await Promise.all([
      findActivePlan(user._id),
      ProductCheck.find({ userId: user._id, onShelf: true }).sort({ shelvedAt: -1 }).limit(SHELF_MAX).select("name report.verdict shelfNote").lean(),
    ]);
    const steps = plan?.steps ?? [];
    const pick = (slot) => steps.filter((s) => s.slot === slot && s.endDay == null).map((s) => ({ id: s.id, text: s.text, why: s.why || "" }));
    return {
      success: true,
      routine: plan ? { am: pick("am"), pm: pick("pm") } : null,
      products: shelf.map((p) => ({ id: String(p._id), name: p.name || "Unnamed product", verdict: p.report?.verdict || null, note: p.shelfNote || "" })),
      liked: (user.likedIngredients ?? [])
        .filter((cls) => Object.hasOwn(INGREDIENT_CLASSES, cls))
        .map((cls) => ({ cls, label: INGREDIENT_CLASSES[cls].label || cls })),
    };
  } catch (err) {
    rethrowRedirect(err);
    Sentry.captureException(err, { tags: { scope: "journey-overview" } });
    return { success: false, routine: null, products: [], liked: [] };
  }
}

// ---- Referrals -----------------------------------------------------------

async function ensureReferralCode(user) {
  if (user.referralCode) return user.referralCode;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateReferralCode((n) => crypto.randomInt(n));
    try {
      const updated = await User.findOneAndUpdate(
        { _id: user._id, referralCode: { $exists: false } },
        { $set: { referralCode: code } },
        { new: true },
      ).select("referralCode").lean();
      if (updated?.referralCode) return updated.referralCode;
      // A parallel request set it first.
      const current = await User.findById(user._id).select("referralCode").lean();
      if (current?.referralCode) return current.referralCode;
    } catch (err) {
      if (err?.code !== 11000) throw err; // duplicate code: draw another
    }
  }
  throw new Error("Could not allocate a referral code");
}

/** This person's code, share link and how many friends they have brought in. */
export async function getReferralInfo() {
  try {
    const user = await getUser();
    const code = await ensureReferralCode(user);
    return {
      success: true,
      code,
      link: referralLink(getBaseUrl(), code),
      count: user.referralCount || 0,
      rewardsLeft: rewardsLeft(user.referralCount),
      rewardScans: REFERRAL_REWARD_SCANS,
      maxRewards: REFERRAL_MAX_REWARDS,
      alreadyReferred: Boolean(user.referredBy),
    };
  } catch (err) {
    rethrowRedirect(err);
    Sentry.captureException(err, { tags: { scope: "referral-info" } });
    return { success: false };
  }
}

/**
 * Applies a friend's code to the signed-in account, once. Both sides get extra
 * scans (the referrer only up to REFERRAL_MAX_REWARDS friends). Only accounts
 * that haven't scanned yet can redeem, so it can't be bolted on later.
 */
export async function applyReferralCode(rawCode) {
  try {
    const user = await getUser();
    const code = normalizeReferralCode(rawCode);
    if (!code) return { success: false, error: "That code doesn't look right." };
    const rate = await checkRateLimit(String(user._id), "referral_apply", 8, 60 * 60 * 1000);
    if (!rate.allowed) return { success: false, error: "Too many tries. Please try again later." };
    if (user.referredBy) return { success: false, error: "You have already used a referral code." };
    if ((user.scanCount || 0) > 0) return { success: false, error: "Codes can only be used before your first scan." };

    const referrer = await User.findOne({ referralCode: code }).select("_id").lean();
    if (!referrer || String(referrer._id) === String(user._id)) return { success: false, error: "That code doesn't look right." };

    // Claim first (atomic, only if still unreferred), then pay out.
    const claimed = await User.findOneAndUpdate(
      { _id: user._id, referredBy: null, scanCount: { $lte: 0 } },
      { $set: { referredBy: referrer._id }, $inc: { extraScans: REFERRAL_REWARD_SCANS } },
      { new: true },
    ).select("_id").lean();
    if (!claimed) return { success: false, error: "You have already used a referral code." };

    // The referrer's reward is capped: the increment only applies below the cap.
    await User.updateOne(
      { _id: referrer._id, referralCount: { $lt: REFERRAL_MAX_REWARDS } },
      { $inc: { referralCount: 1, extraScans: REFERRAL_REWARD_SCANS } },
    );
    return { success: true, reward: REFERRAL_REWARD_SCANS };
  } catch (err) {
    rethrowRedirect(err);
    Sentry.captureException(err, { tags: { scope: "referral-apply" } });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}
