"use server";

import { redirect } from "next/navigation";
import * as Sentry from "@sentry/nextjs";
import { getAuthenticatedUser, findSessionUser, SESSION_EXPIRED_PATH } from "@/app/lib/auth-server";
import { connectDb, User } from "./mongoose";
import { checkRateLimit } from "./rate-limit";
import { findActivePlan } from "./plan";
import { generateKinAnswer } from "./qwen";
import { effectiveTier } from "./feature-flags";
import { classifyProfile, safetyBrief, toPlainUser } from "@/lib/plan/engine";
import { getPlanDay, isLive } from "@/lib/plan/state";
import { getTierKinChatLimit } from "@/lib/constants/quotas";
import { getLocalDayKey, getLocalMonthKey, normalizeTimezone } from "@/lib/utils/date";
import { sanitizeForPrompt } from "@/lib/utils/sanitize";
import { ONBOARDING_PATH } from "@/lib/journey";
import { buildKinSystemPrompt, sanitizeHistory, kinQuotaLeft, clampWords, KIN_MAX_QUESTION, KIN_BADGE } from "@/lib/plan/kin-chat";

async function getUser() {
  await connectDb();
  const decoded = await getAuthenticatedUser().catch(() => null);
  if (!decoded) redirect("/sign-in");
  const user = await findSessionUser(decoded);
  if (!user) redirect(SESSION_EXPIRED_PATH);
  if (!user.onboardingComplete) redirect(ONBOARDING_PATH);
  return user;
}

/** How many Ask Kin messages this person has left this month. */
export async function getKinUsage() {
  try {
    const user = await getUser();
    const monthKey = getLocalMonthKey(normalizeTimezone(user.timezone));
    return { success: true, ...kinQuotaLeft(getTierKinChatLimit(effectiveTier(user)), user.kinUsage, monthKey) };
  } catch (err) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    return { success: false, error: "We couldn't load your chat allowance." };
  }
}

// Atomically takes one message from this month's allowance. Resets a stale
// month first, then increments only while under the limit.
async function reserve(userId, monthKey, limit) {
  await User.updateOne({ _id: userId, "kinUsage.monthKey": { $ne: monthKey } }, { $set: { kinUsage: { monthKey, monthCount: 0 } } });
  const doc = await User.findOneAndUpdate(
    { _id: userId, "kinUsage.monthKey": monthKey, "kinUsage.monthCount": { $lt: limit } },
    { $inc: { "kinUsage.monthCount": 1 } },
    { new: true }
  ).select("kinUsage").lean();
  return doc;
}

/**
 * Free-form skincare Q&A. `history` is the client's recent turns (no server
 * persistence); the reply is grounded in the profile, plan and safety rules.
 */
export async function askKin(question, history = []) {
  try {
    const user = await getUser();
    const text = typeof question === "string" ? sanitizeForPrompt(question, KIN_MAX_QUESTION) : "";
    if (!text) return { success: false, error: "Ask me something about your skin." };

    const rate = await checkRateLimit(user._id.toString(), "kin-ask", 15, 60 * 60 * 1000);
    if (!rate.allowed) return { success: false, error: `Let's pause for a moment. Try again in ${rate.retryAfter}s.` };

    const tz = normalizeTimezone(user.timezone);
    const monthKey = getLocalMonthKey(tz);
    const limit = getTierKinChatLimit(effectiveTier(user));
    const reserved = await reserve(user._id, monthKey, limit);
    if (!reserved) {
      return { success: false, limitReached: true, left: 0, limit, error: "You've used this month's Ask Kin messages. They refresh next month." };
    }

    const plain = toPlainUser(user);
    const p = classifyProfile(plain);
    const plan = await findActivePlan(user._id).catch(() => null);
    const day = plan ? getPlanDay(plan, getLocalDayKey(tz)) : 0;
    const system = buildKinSystemPrompt({
      profile: `skin type ${p.skinType || "unknown"}, concerns: ${p.concerns.map((c) => c.key).join(", ") || "general"}, sensitivity ${p.sensitive ? "high" : "normal"}`,
      focus: plan?.focus?.map((f) => f.label).join(", ") || "",
      steps: plan ? plan.steps.filter((s) => isLive(s, day)).slice(0, 12).map((s) => `[${s.slot}] ${sanitizeForPrompt(s.text, 120)}`) : [],
      safety: safetyBrief(plain),
      pregnant: Boolean(p.avoidUnsafe),
      sensitive: Boolean(p.sensitive),
    });
    const turns = [...sanitizeHistory(history), { role: "user", content: text }];

    const result = await generateKinAnswer(system, turns);
    if (!result.success) {
      // The AI call failed: give the message back.
      await User.updateOne({ _id: user._id, "kinUsage.monthKey": monthKey, "kinUsage.monthCount": { $gt: 0 } }, { $inc: { "kinUsage.monthCount": -1 } }).catch(() => {});
      return { success: false, error: "Kin couldn't answer just now. Please try again." };
    }

    await User.updateOne({ _id: user._id }, { $addToSet: { badges: KIN_BADGE } }).catch(() => {});
    return { success: true, reply: clampWords(result.reply), ...kinQuotaLeft(limit, reserved.kinUsage, monthKey) };
  } catch (err) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    Sentry.captureException(err, { tags: { scope: "kin-ask" } });
    return { success: false, error: "Kin couldn't answer just now. Please try again." };
  }
}
