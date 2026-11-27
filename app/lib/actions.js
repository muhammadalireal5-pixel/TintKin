"use server";

import { redirect } from "next/navigation";
import * as Sentry from "@sentry/nextjs";
import { getAuthenticatedUser, findSessionUser, findSessionUserCached, SESSION_EXPIRED_PATH } from "@/app/lib/auth-server";
import { connectDb, User, Selfie, Lifestyle, Simulation, RoutineLog, Report, Plan } from "./mongoose";
import { revalidatePath } from "next/cache";
import { verifyAdminOwner } from "./admin-auth";
import { analyzeSkin, simulateSkin, extractScoreInfo, SIM_CROP_OPTIONS } from "./youcam";
import { youcamBreakerOpen } from "./youcam-gate";
import { projectTrajectory } from "./predict";
import { loadWhatIfInputs, describeInputs, previewWhatIfInputs } from "./whatif-inputs";
import { assessReliability } from "@/lib/whatif/reliability";
import { IMPACT_KEYS } from "@/lib/whatif/lifestyle";
import { generatePersonalizedAdvice, analyzeProductIngredients } from "./qwen";
import { evaluateUserAchievements, pickNextBadge, MILESTONE_REWARDS } from "./achievements";
import { advanceStreak, displayStreak, summarizeActivity } from "@/lib/utils/streak";
import {
  isOwnedUserUpload,
  getUserUploadPrefix,
  getCloudinaryPublicId,
  applyFaceCropToCloudinary,
  signCloudinaryUrl,
  deleteCloudinaryAsset as deleteImageFromCloudinary,
} from "@/lib/utils/cloudinary";
import { denoiseSelfie } from "@/lib/utils/denoise";
import { checkRateLimit } from "./rate-limit";
import { recordScanOnPlan, getTodayRoutineKeys, sweepPlanSafety, setPlanMonths } from "./plan";
import { toPlanView, getPlanDay } from "@/lib/plan/state";
import { deriveProductsFromPlan } from "@/lib/plan/products";
import { sanitizeRecommendedProducts, makeAdviceSafe, makeProductsSafe } from "@/lib/plan/scan-safety";
import { toPlainUser } from "@/lib/plan/engine";
import { validateCheckIn, lifestyleFromCheckIn, DUPLICATE_WITHIN_DAYS } from "@/lib/checkin/freshness";
import { assessScanConfidence, sanitizeClientQuality, isLowConfidence } from "@/lib/utils/image-quality";
import { mirrorSummary } from "@/lib/plan/mirror";
import { reserveScanSlot, releaseScanSlot, reserveSimulationSlot, releaseSimulationSlot } from "./quota";
import { validateImageFile } from "@/lib/validations/image";

import { validateOnboarding } from "@/lib/validations/onboarding";
import { validateUserSettings } from "@/lib/validations/settings";
import {
  TIERS,
  ALLOWED_USER_TIERS,
  ACTIVE_SUBSCRIPTION_TIERS,
  TIER_PRODUCT_IDS,
} from "@/lib/constants/tiers";
import { CREDIT_COST } from "@/lib/constants/credits";
import { getPolarClient } from "@/lib/utils/polar";
import { resolveCreditGrant } from "@/lib/utils/shop";
import { updateSubscriptions } from "@polar-sh/sdk/2026-10/services/subscriptions";
import { listOrders, getOrders } from "@polar-sh/sdk/2026-10/services/orders";
import { createRefunds } from "@polar-sh/sdk/2026-10/services/refunds";
import { STATUS, ERROR_CODES } from "@/lib/constants/status";
import { okResult, errorResult, partialResult } from "@/lib/utils/result";
import { DENIAL_REASONS, getTierScanLimits, getTierSimLimit } from "@/lib/constants/quotas";
import { findPendingReport, buildCheckInReport } from "@/lib/plan/report";
import { loadReportInputs, getUserReportStatus, notifyReportReadyIfDue } from "./report-notify";
import { sealSkinProfile } from "@/lib/utils/field-crypto";
import { countryFields } from "@/lib/utils/country";
import { sendReportReadyEmail } from "./email";
import { ALLOWED_PHOTO_PRIVACY } from "@/lib/constants/privacy";
import {
  getLocalDayStart,
  getLocalISOWeekStart,
  getLocalMonthStart,
  getISOWeekStart,
  getLocalDayKey,
  getLocalMonthKey,
  normalizeTimezone,
  calculateAge,
} from "@/lib/utils/date";
import { resolvePeriod } from "@/lib/utils/quota-period";
import crypto from "crypto";
import { manualTierFields } from "@/lib/billing/subscription";
import { ONBOARDING_PATH } from "@/lib/journey";
import mongoose from "mongoose";
import { EMAIL_VERIFICATION_ENABLED, ALL_PREMIUM, effectiveTier } from "./feature-flags";

const CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
const CLOUDINARY_TIMEOUT_MS = 20000;
// Reservation outcomes that mean "over the limit"; anything else is a failed check.
const QUOTA_LIMIT_REASONS = new Set(["daily_limit", "monthly_limit"]);

const MAX_SIM_INTERVENTIONS = 10;
const MAX_SIM_LABEL_LENGTH = 200;
// Range the product-scan prompt asks Qwen for (app/lib/qwen.js); enforced here
// because interventions arrive from the client.
const MIN_CUSTOM_MULTIPLIER = 0.65;
const MAX_CUSTOM_MULTIPLIER = 0.95;

function clampString(value, maxLength) {
  return typeof value === "string" ? value.slice(0, maxLength) : undefined;
}

// Learns the user's real timezone passively from whichever action the client
// already called with its own Intl timezone — never prompted
// for. Best-effort: a failed write here must never break the caller's own flow.
async function syncUserTimezone(user, timezone) {
  if (!user || user.timezone === timezone) return;
  try {
    await User.findByIdAndUpdate(user._id, { timezone });
    user.timezone = timezone;
  } catch {
    // display falls back to UTC until the next successful write
  }
}

// Simulation interventions come from the client and are stored verbatim, so
// keep only known product fields with bounded sizes (valid inputs unchanged).
function sanitizeInterventions(list) {
  const items = Array.isArray(list) ? list : list ? [list] : [];
  return items.slice(0, MAX_SIM_INTERVENTIONS).flatMap((item) => {
    if (typeof item === "string") return item.length <= 40 ? [item] : [];
    if (!item || typeof item !== "object") return [];
    const clean = {
      type: clampString(item.type, 40),
      formula: clampString(item.formula, 200),
      description: clampString(item.description, 500),
    };
    if (item._id != null) clean._id = String(item._id).slice(0, 64);
    if (item.isCustom === true) clean.isCustom = true;
    if (item.isStarter === true) clean.isStarter = true;
    if (Number.isFinite(item.customMultiplier)) {
      clean.customMultiplier = Math.min(MAX_CUSTOM_MULTIPLIER, Math.max(MIN_CUSTOM_MULTIPLIER, item.customMultiplier));
    }
    return [clean];
  });
}

// Which YouCam skin-simulation concerns to illustrate for each product type.
// Radiance is deliberately absent: it brightens the whole face unevenly (white
// patches, shifted skin tone). Texture/wrinkle change fine detail rather than
// colour, redness only evens out redness, and age_spot is kept to the types
// that actually target pigment, at a low ceiling (it lightens dark patches).
// YouCam bills 4 units for up to 4 concerns, so each type stays within that.
const SIM_CONCERNS_BY_TYPE = {
  cleanser: ["texture", "redness"],
  serum: ["wrinkle", "texture"],
  retinol: ["wrinkle", "texture"],
  moisturizer: ["texture", "wrinkle"],
  sunscreen: ["redness", "age_spot"],
  daily_spf: ["redness", "age_spot"],
  exfoliant: ["texture", "age_spot"],
};
const DEFAULT_SIM_CONCERNS = ["texture"];
// Strength range per concern: [floor when the routine helps, ceiling].
const SIM_STRENGTH = {
  wrinkle: { min: 0.3, max: 0.6 },
  texture: { min: 0.3, max: 0.55 },
  redness: { min: 0.25, max: 0.5 },
  age_spot: { min: 0.2, max: 0.35 },
};

function simConcernsFor(interventions) {
  const concerns = new Set();
  for (const item of interventions) {
    const type = String(typeof item === "object" && item ? item.type : item).toLowerCase();
    for (const c of SIM_CONCERNS_BY_TYPE[type] || DEFAULT_SIM_CONCERNS) concerns.add(c);
  }
  return [...concerns];
}

function signCloudinaryParams(params) {
  return crypto.createHash("sha1").update(`${params}${process.env.CLOUDINARY_API_SECRET}`).digest("hex");
}

// Copies a remote (YouCam) result image into our Cloudinary under the user's
// prefix. Uses a server-signed upload rather than the unsigned "ml_default"
// preset, so the app no longer depends on an unsigned preset existing.
async function uploadUrlToCloudinary(imageUrl, userId) {
  if (!imageUrl || !imageUrl.startsWith('http')) return imageUrl;

  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `${getUserUploadPrefix(userId)}sim-${crypto.randomBytes(12).toString("hex")}`;
  const form = new FormData();
  form.append("file", imageUrl);
  form.append("api_key", process.env.CLOUDINARY_API_KEY);
  form.append("public_id", publicId);
  form.append("timestamp", timestamp);
  form.append("type", "authenticated");
  form.append("signature", signCloudinaryParams(`public_id=${publicId}&timestamp=${timestamp}&type=authenticated`));

  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(CLOUDINARY_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.secure_url;
  } catch (e) {
    // Keep the simulation usable, but the YouCam URL may expire later.
    Sentry.captureException(e, { tags: { scope: "upload-url-to-cloudinary" } });
    return imageUrl;
  }
}

// Uploads a denoised copy of the selfie for the skin simulation to run on, so
// its changes aren't lost in camera grain. Scans keep using the original, so
// scores stay comparable with earlier scans. Falls back to the original on
// any failure.
async function prepareSimulationSource(imageUrl, userId) {
  // Off by default: the median/blur pass softens real skin texture, which the
  // simulation output then inherits. Set SIM_DENOISE=1 to A/B it.
  if (process.env.SIM_DENOISE !== "1") return imageUrl;
  if (!imageUrl || !imageUrl.includes("cloudinary.com")) return imageUrl;
  try {
    // Must be signed, not just the signature stripped: an `authenticated`-type
    // asset 401s on any unsigned fetch. Re-signing a
    // legacy `upload`-type asset is harmless.
    const original = await fetch(signCloudinaryUrl(imageUrl), {
      signal: AbortSignal.timeout(CLOUDINARY_TIMEOUT_MS),
    });
    if (!original.ok) throw new Error(`fetch HTTP ${original.status}`);
    const cleaned = await denoiseSelfie(Buffer.from(await original.arrayBuffer()));

    const timestamp = Math.floor(Date.now() / 1000);
    const publicId = `${getUserUploadPrefix(userId)}simsrc-${crypto.randomBytes(12).toString("hex")}`;
    const form = new FormData();
    form.append("file", new Blob([cleaned], { type: "image/jpeg" }), "simsrc.jpg");
    form.append("api_key", process.env.CLOUDINARY_API_KEY);
    form.append("public_id", publicId);
    form.append("timestamp", timestamp);
    form.append("type", "authenticated");
    form.append("signature", signCloudinaryParams(`public_id=${publicId}&timestamp=${timestamp}&type=authenticated`));

    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(CLOUDINARY_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`upload HTTP ${res.status}`);
    return (await res.json()).secure_url;
  } catch (e) {
    Sentry.captureException(e, { tags: { scope: "prepare-simulation-source" } });
    return imageUrl;
  }
}

// The Selfie schema requires recommendedProducts to be empty or exactly 3 valid
// items. The AI advice call doesn't always honor that shape (missing fields,
// wrong count, an off-enum type string), which previously threw a Mongoose
// ValidationError and silently discarded the entire scan. Sanitize to the
// schema's contract, falling back to the curated defaults when the AI output
// doesn't qualify.
export async function getSelfieUploadSignature({ flip = false } = {}) {
  let decoded;
  try {
    decoded = await getAuthenticatedUser();
  } catch {
    return { success: false, error: "Please sign in again to continue." };
  }
  if (!decoded) return { success: false, error: "Please sign in again to continue." };
  const rateCheck = await checkRateLimit(decoded.uid, "upload", 5, 60000);
  if (!rateCheck.allowed) {
    return { success: false, error: `Too many upload attempts. Please try again in ${rateCheck.retryAfter}s.` };
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `${getUserUploadPrefix(decoded.uid)}${crypto.randomBytes(12).toString("hex")}`;
  const allowedFormats = "jpg,jpeg,png,webp";
  const signedParams = `allowed_formats=${allowedFormats}&public_id=${publicId}&timestamp=${timestamp}${flip ? "&transformation=a_hflip" : ""}&type=authenticated`;
  return {
    success: true,
    url: `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,
    fields: {
      api_key: process.env.CLOUDINARY_API_KEY,
      allowed_formats: allowedFormats,
      public_id: publicId,
      timestamp: String(timestamp),
      type: "authenticated",
      signature: signCloudinaryParams(signedParams),
      ...(flip ? { transformation: "a_hflip" } : {}),
    },
  };
}

export async function uploadSelfieServerAction(formData) {
  let decoded;
  try {
    decoded = await getAuthenticatedUser();
  } catch (e) {
    return { success: false, error: "Please sign in again to continue." };
  }
  if (!decoded) return { success: false, error: "Please sign in again to continue." };

  const rateCheck = await checkRateLimit(decoded.uid, "upload", 5, 60000);
  if (!rateCheck.allowed) {
    return { success: false, error: `Too many upload attempts. Please try again in ${rateCheck.retryAfter}s.` };
  }

  try {
    const file = formData.get("file");
    if (!file) return { success: false, error: "Please choose a photo first." };

    const fileValidation = validateImageFile(file);
    if (!fileValidation.isValid) {
      return { success: false, error: fileValidation.error };
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const isFlipped = formData.get("flip") === "true";
    // Explicit public_id (not `folder`) so the owner prefix ends up in the URL
    // under both fixed- and dynamic-folder Cloudinary modes.
    const publicId = `${getUserUploadPrefix(decoded.uid)}${crypto.randomBytes(12).toString("hex")}`;

    // Cloudinary requires signature parameters to be sorted alphabetically.
    // type=authenticated (not the default "upload") makes the asset require a
    // valid signature to be served at all.
    const signedParams = `public_id=${publicId}&timestamp=${timestamp}${isFlipped ? "&transformation=a_hflip" : ""}&type=authenticated`;
    const signature = signCloudinaryParams(signedParams);

    const cloudinaryForm = new FormData();
    cloudinaryForm.append("file", file);
    cloudinaryForm.append("api_key", process.env.CLOUDINARY_API_KEY);
    cloudinaryForm.append("public_id", publicId);
    cloudinaryForm.append("timestamp", timestamp);
    cloudinaryForm.append("type", "authenticated");
    cloudinaryForm.append("signature", signature);

    if (isFlipped) {
      cloudinaryForm.append("transformation", "a_hflip");
    }

    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
      method: "POST",
      body: cloudinaryForm,
      signal: AbortSignal.timeout(CLOUDINARY_TIMEOUT_MS),
    });

    if (!res.ok) {
      return { success: false, error: "Upload failed. Please try again later." };
    }

    const data = await res.json();
    return { success: true, url: data.secure_url };
  } catch (err) {
    return { success: false, error: "Upload failed. Please try again later." };
  }
}

async function getDbUser({ cached = false } = {}) {
  const [, auth] = await Promise.all([
    connectDb(),
    getAuthenticatedUser().then(
      (decoded) => ({ decoded }),
      () => ({ decoded: null })
    ),
  ]);
  const decoded = auth.decoded;
  if (!decoded) redirect("/sign-in");

  const user = cached
    ? await findSessionUserCached(decoded.uid, decoded.email, decoded.sv)
    : await findSessionUser(decoded);

  // Both sign-in providers create the DB user before issuing a session, so a
  // missing user means the account was deleted or the session revoked. Never
  // recreate it from the token (that resurrected deleted accounts).
  if (!user) redirect(SESSION_EXPIRED_PATH);

  if (!user.onboardingComplete) {
    redirect(ONBOARDING_PATH);
  }
  return user;
}

// Same checks as getDbUser(), but returns a status instead of calling
// redirect(). redirect() only produces a real navigation when thrown during
// an awaited render; a Server Component that kicks off a fetch and streams
// the unawaited promise to a Client Component (getWeeklyHistory/
// getLeaderboard's page.jsx callers) reads the result long after rendering
// has finished, so a thrown redirect() there would just silently reject the
// promise with no navigation ever happening. Callers that stream their
// result this way should use this instead and have the client redirect.
async function getDbUserOrStatus() {
  const [, auth] = await Promise.all([
    connectDb(),
    getAuthenticatedUser().then(
      (decoded) => ({ decoded }),
      () => ({ decoded: null })
    ),
  ]);
  const decoded = auth.decoded;
  if (!decoded) return { redirectTo: "/sign-in" };

  const user = await findSessionUser(decoded);
  if (!user) return { redirectTo: SESSION_EXPIRED_PATH };

  if (!user.onboardingComplete) return { redirectTo: ONBOARDING_PATH };

  return { user };
}

export async function checkOnboardingStatus() {
  await connectDb();
  let decoded;
  try {
    decoded = await getAuthenticatedUser();
  } catch (e) {
    return { complete: false };
  }
  if (!decoded) return { complete: false };
  
  const user = await findSessionUser(decoded);
  return { complete: user?.onboardingComplete || false };
}

const SCAN_TOTAL_BUDGET_MS = 105000;
const SCAN_YOUCAM_BUDGET_MS = 70000;
const SCAN_ADVICE_MIN_MS = 20000;
const SCAN_ADVICE_MARGIN_MS = 8000;

function adviceWithinBudget(promise, remainingMs) {
  if (remainingMs < SCAN_ADVICE_MIN_MS) {
    return Promise.resolve(errorResult(ERROR_CODES.AI_ADVICE_UNAVAILABLE, "Skipped to keep the scan fast"));
  }
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(
      () => resolve(errorResult(ERROR_CODES.AI_ADVICE_UNAVAILABLE, "Advice took too long")),
      remainingMs - SCAN_ADVICE_MARGIN_MS
    );
  });
  return Promise.race([promise.catch(() => errorResult(ERROR_CODES.AI_ADVICE_UNAVAILABLE, "Advice failed")), timeout])
    .finally(() => clearTimeout(timer));
}

export async function analyzeAndSaveSelfie(imageUrl, timezone = "UTC", imageQuality = null) {
  const scanStartedAt = Date.now();
  timezone = normalizeTimezone(timezone);
  const user = await getDbUser();
  await syncUserTimezone(user, timezone);

  // Any early return below means this scan attempt will never produce a
  // Selfie record, so the photo the client already uploaded to Cloudinary
  // (uploadSelfieServerAction, before this action even runs) would otherwise
  // sit there forever — regardless of photoPrivacy, since there's no Selfie
  // to apply that preference to. Checks ownership itself, so it's a safe
  // no-op if imageUrl is missing or isn't actually this user's upload.
  const cleanupOrphanedUpload = async () => {
    if (imageUrl && isOwnedUserUpload(imageUrl, user._id.toString())) {
      await deleteImageFromCloudinary(imageUrl).catch(() => {});
    }
  };

  const rateCheck = await checkRateLimit(user._id.toString(), "analyze", 3, 60000);
  if (!rateCheck.allowed) {
    await cleanupOrphanedUpload();
    return errorResult(
      ERROR_CODES.RATE_LIMIT || "RATE_LIMIT",
      `Too many scan requests. Please wait ${rateCheck.retryAfter}s before scanning again.`,
      { error: "RATE_LIMIT" }
    );
  }

  let extraScanConsumed = false;
  let creditsConsumed = false;
  let reservedScanSlot = null;
  let selfieCreated = false;
  try {
    if (!user.termsAcceptedAt) {
      await cleanupOrphanedUpload();
      return errorResult(ERROR_CODES.VALIDATION_ERROR, "Please accept the terms and choose your photo privacy option first.", { error: "CONSENT_REQUIRED" });
    }
    if (!imageUrl || !isOwnedUserUpload(imageUrl, user._id.toString())) {
      return errorResult(ERROR_CODES.VALIDATION_ERROR, "That image couldn't be used — please upload a new photo.", { error: "That image couldn't be used — please upload a new photo." });
    }
    if (sanitizeClientQuality(imageQuality)?.verdict === "retake") {
      await cleanupOrphanedUpload();
      return errorResult(ERROR_CODES.VALIDATION_ERROR, "That photo is too dark or blurry to measure. Retake it in even light, this one didn't use a scan.", { error: "RETAKE" });
    }

    const { dailyLimit: scanDailyLimit, monthlyLimit: scanMonthlyLimit } = getTierScanLimits(effectiveTier(user));

    let scanDenialReason = "";
    // Atomically reserves the slot before the expensive AI calls below so
    // concurrent requests can't both pass a stale check (see app/lib/quota.js).
    if (await youcamBreakerOpen()) {
      await cleanupOrphanedUpload();
      return errorResult(ERROR_CODES.ANALYSIS_FAILED, "Scans are busy right now. Please try again in a minute. This didn't use a scan.", { error: "YOUCAM_BUSY" });
    }
    const reservation = await reserveScanSlot(user._id, timezone, scanDailyLimit, scanMonthlyLimit);
    if (reservation.granted) {
      reservedScanSlot = { dayKey: reservation.dayKey, monthKey: reservation.monthKey };
    } else if (!QUOTA_LIMIT_REASONS.has(reservation.reason)) {
      // The check itself failed (DB/transaction error), not the user's limit:
      // don't silently spend their purchased extra scans on it.
      await cleanupOrphanedUpload();
      return errorResult(ERROR_CODES.SCAN_LIMIT, "We couldn't verify your scan allowance right now. Please try again in a moment.", { error: "QUOTA_CHECK_FAILED" });
    } else {
      scanDenialReason = reservation.reason === "daily_limit" ? DENIAL_REASONS.DAILY_LIMIT : DENIAL_REASONS.MONTHLY_LIMIT;
    }

    if (!reservedScanSlot) {
      const consumed = await User.findOneAndUpdate(
        { _id: user._id, extraScans: { $gt: 0 } },
        { $inc: { extraScans: -1 } }
      );
      if (consumed) {
        extraScanConsumed = true;
      } else {
        const paidWithCredits = await User.findOneAndUpdate(
          { _id: user._id, creditBalance: { $gte: CREDIT_COST.scan } },
          { $inc: { creditBalance: -CREDIT_COST.scan } }
        );
        if (!paidWithCredits) {
          let msg = "You've reached your scan limit.";
          if (scanDenialReason === DENIAL_REASONS.DAILY_LIMIT) msg = `You've reached today's limit of ${scanDailyLimit} scans. Skin changes slowly, so come back tomorrow for a cleaner read.`;
          if (scanDenialReason === DENIAL_REASONS.MONTHLY_LIMIT) msg = "You've used all your check-in scans for this month. Your routine keeps working. Your allowance renews next billing cycle.";
          await cleanupOrphanedUpload();
          return errorResult(ERROR_CODES.SCAN_LIMIT, msg, { error: "SCAN_LIMIT" });
        }
        creditsConsumed = true;
      }
    }

    const now = new Date();
    // A scan is an "active" day, same as ticking a routine step (see
    // lib/utils/streak.js and recordCareDay). Day-KEY maths, not elapsed
    // wall-clock time, so a DST day never counts as a 2-day gap; one missed day a week is forgiven.
    const todayKey = getLocalDayKey(timezone, now);
    const streakStep = advanceStreak({
      stored: user.currentStreak || 0,
      lastKey: lastActiveKeyOf(user, timezone),
      todayKey,
      freezeWeek: user.streakFreezeWeek || null,
    });
    const newStreak = streakStep.streak;

    // Badge logic: collect only the *new* ids so the user update below can
    // $addToSet them instead of overwriting the whole array.
    // Only the first scan is granted here; the rest of the milestone ladder
    // (some with rewards) is awarded by getLatestData, once, via grantMilestones.
    const existingBadges = user.badges || [];
    const newBadges = [];
    const addBadge = (id) => {
      if (!existingBadges.includes(id) && !newBadges.includes(id)) newBadges.push(id);
    };
    addBadge("first_glow");

    // YouCam fetches this URL from its own servers, so an `authenticated`-type
    // asset must be signed first, or every candidate
    // download 401s. Signing an already-public `upload`-type asset is a no-op.
    const youCamResult = await analyzeSkin(signCloudinaryUrl(imageUrl), { deadline: Date.now() + SCAN_YOUCAM_BUDGET_MS });

    const data = youCamResult.results || youCamResult.result || youCamResult.task_result || youCamResult;

    const scoreInfo = await extractScoreInfo(data);

    const readScore = (key, label) => {
      const entry = scoreInfo[key];
      if (!entry) {
        return null;
      }
      if (typeof entry === "number") return entry;
      const val = entry.ui_score ?? entry.raw_score ?? entry.score ?? entry.value;
      if (val === undefined || val === null) {
        return null;
      }
      return val;
    };

    const scores = {
      wrinkles: readScore("wrinkle", "wrinkles"),
      firmness: readScore("firmness", "firmness"),
      spots: readScore("age_spot", "spots"),
      radiance: readScore("radiance", "radiance"),
    };

    const confidence = assessScanConfidence({ clientQuality: sanitizeClientQuality(imageQuality), scores });

    const overallScore = scoreInfo.all?.score ?? scoreInfo.overall_score ?? null;
    const skinAge = scoreInfo.skin_age ?? scoreInfo.age ?? null;

    const lastSelfie = await Selfie.findOne({ userId: user._id }).sort({ takenAt: -1 });
    let useCachedAdvice = false;

    if (lastSelfie && lastSelfie.scores && lastSelfie.critique) {
      if (
        lastSelfie.overallScore === overallScore &&
        lastSelfie.skinAge === skinAge &&
        lastSelfie.scores.wrinkles === scores.wrinkles &&
        lastSelfie.scores.firmness === scores.firmness &&
        lastSelfie.scores.spots === scores.spots &&
        lastSelfie.scores.radiance === scores.radiance
      ) {
        useCachedAdvice = true;
      }
    }

    let advice;
    if (useCachedAdvice) {
      advice = okResult({
        critique: lastSelfie.critique,
        habits: lastSelfie.habits,
        amRoutine: lastSelfie.amRoutine,
        pmRoutine: lastSelfie.pmRoutine,
        facialWorkout: lastSelfie.facialWorkout,
        products: lastSelfie.recommendedProducts
      });
    } else {
      let uvIndex = null;
      if (user.location && user.location.lat && user.location.lng) {
        try {
          const uvRes = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(user.location.lat)}&longitude=${encodeURIComponent(user.location.lng)}&daily=uv_index_max&timezone=auto`,
            { signal: AbortSignal.timeout(3000) }
          );
          if (uvRes.ok) {
            const uvData = await uvRes.json();
            uvIndex = uvData?.daily?.uv_index_max?.[0] || null;
          }
        } catch {
          // UV index is best-effort
        }
      }
      advice = await adviceWithinBudget(
        generatePersonalizedAdvice(user, scores, overallScore, skinAge, uvIndex, confidence.level === "low"),
        SCAN_TOTAL_BUDGET_MS - (Date.now() - scanStartedAt)
      );
    }

    const adviceSucceeded = Boolean(advice && advice.status !== STATUS.ERROR && advice.success !== false);
    const adviceStatus = adviceSucceeded ? STATUS.OK : STATUS.ERROR;

    let recommendedProducts = adviceSucceeded && Array.isArray(advice.products) ? sanitizeRecommendedProducts(advice.products) : [];
    let habits = adviceSucceeded && Array.isArray(advice.habits) ? advice.habits : [];
    let facialWorkout = adviceSucceeded && typeof advice.facialWorkout === "string" ? advice.facialWorkout : "";
    let critique = adviceSucceeded && typeof advice.critique === "string" ? advice.critique : "";
    let amRoutine = adviceSucceeded && Array.isArray(advice.amRoutine) ? advice.amRoutine : [];
    let pmRoutine = adviceSucceeded && Array.isArray(advice.pmRoutine) ? advice.pmRoutine : [];

    let productsChanged = false;
    let habitsChanged = false;
    let workoutChanged = false;

    const recommendationsLocked = user.recommendationsLockedUntil && user.recommendationsLockedUntil > Date.now();
    const workoutLocked = user.workoutLockedUntil && user.workoutLockedUntil > Date.now();

    const updatesToUser = {};

    if (adviceSucceeded) {
      if (lastSelfie) {
        if (recommendationsLocked) {
          if (lastSelfie.recommendedProducts?.length > 0) recommendedProducts = lastSelfie.recommendedProducts;
          if (lastSelfie.habits?.length > 0) habits = lastSelfie.habits;
        } else {
          if (!useCachedAdvice && recommendedProducts.length === 3) {
            productsChanged = true;
            habitsChanged = true;
            updatesToUser.recommendationsLockedUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
          }
        }

        if (workoutLocked) {
          if (lastSelfie.facialWorkout) facialWorkout = lastSelfie.facialWorkout;
        } else {
          if (!useCachedAdvice && facialWorkout) {
            workoutChanged = true;
            updatesToUser.workoutLockedUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
          }
        }
      } else {
        if (!useCachedAdvice) {
          if (recommendedProducts.length === 3) {
            productsChanged = true;
            habitsChanged = true;
            updatesToUser.recommendationsLockedUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
          }
          if (facialWorkout) {
            workoutChanged = true;
            updatesToUser.workoutLockedUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
          }
        }
      }
    }

    if (adviceSucceeded) {
      const safeAdvice = makeAdviceSafe({ critique, habits, amRoutine, pmRoutine, facialWorkout, products: recommendedProducts }, user);
      critique = safeAdvice.critique;
      habits = safeAdvice.habits;
      amRoutine = safeAdvice.amRoutine;
      pmRoutine = safeAdvice.pmRoutine;
      facialWorkout = safeAdvice.facialWorkout;
      recommendedProducts = safeAdvice.products;
    }

    if (skinAge != null && user.birthDate) {
      const realAge = calculateAge(user.birthDate);
      if (realAge != null && skinAge < realAge) {
        addBadge("youth_catalyst");
      }
    }

    let finalImageUrl = imageUrl;
    if (user.photoPrivacy === 'delete') {
      await deleteImageFromCloudinary(imageUrl).catch(() => {});
      finalImageUrl = null;
    }

    // Create the new record, then update the user, then clean up the old
    // image — in that order, so a failure partway through never leaves the
    // user further along (a badge, an advanced streak) than an actual saved
    // scan justifies, and never deletes the old photo before the new scan's
    // own record is safely committed.
    const selfie = await Selfie.create({
      userId: user._id,
      imageUrl: finalImageUrl,
      overallScore,
      skinAge,
      scores,
      quality: confidence,
      adviceStatus,
      maskUrls: youCamResult.masks ?? {},
      youCamTaskId: youCamResult.task_id,
      critique,
      habits,
      amRoutine,
      pmRoutine,
      facialWorkout,
      recommendedProducts,
    });
    selfieCreated = true;

    const userUpdateOps = {
      $set: {
        ...updatesToUser,
        currentStreak: newStreak,
        longestStreak: newStreak > (user.longestStreak || 0) ? newStreak : user.longestStreak,
        lastUploadDate: now,
        lastActiveDayKey: todayKey,
        streakFreezeWeek: streakStep.freezeWeek,
        baselineSelfie: finalImageUrl,
      },
      $inc: { scanCount: 1, ...(streakStep.isNewDay ? { activeDays: 1 } : {}) },
    };
    if (newBadges.length > 0) {
      userUpdateOps.$addToSet = { badges: { $each: newBadges } };
    }
    await User.findByIdAndUpdate(user._id, userUpdateOps);

    // Keeps the plan's progress current and completes a due check-in. Cheap and
    // best-effort (it swallows its own errors), so it can't fail the scan.
    const planScan = await recordScanOnPlan(user, selfie, timezone);
    const checkInCompleted = planScan?.completedDay != null;

    if (lastSelfie && lastSelfie.imageUrl) {
      await deleteImageFromCloudinary(lastSelfie.imageUrl)
        .then(() => Selfie.updateOne({ _id: lastSelfie._id }, { $set: { imageUrl: null } }))
        .catch(() => {});
    }

    const report = await notifyReportReadyIfDue(user, checkInCompleted);

    // Every screen that shows scores, the plan or the streak must re-read, or the
    // client router cache keeps serving the pre-scan page after the redirect.
    for (const path of ["/dashboard", "/routine", "/progress", "/history", "/reports", "/leaderboard"]) revalidatePath(path);

    if (adviceSucceeded) {
      return okResult({
        selfieId: selfie._id.toString(),
        adviceStatus: STATUS.OK,
        productsChanged,
        habitsChanged,
        workoutChanged,
        reportReady: report.ready,
        reportJustUnlocked: report.justUnlocked,
        checkInCompleted,
        quality: { level: confidence.level, issues: confidence.issues },
      });
    }

    return partialResult({
      selfieId: selfie._id.toString(),
      adviceStatus: STATUS.ERROR,
      productsChanged: false,
      habitsChanged: false,
      workoutChanged: false,
      reportReady: report.ready,
      reportJustUnlocked: report.justUnlocked,
      checkInCompleted,
      quality: { level: confidence.level, issues: confidence.issues },
    },  ERROR_CODES.AI_ADVICE_UNAVAILABLE, "Biomarker scores captured successfully! AI personalized advice is temporarily unavailable and will refresh on your next scan.");
  } catch (err) {
    if (extraScanConsumed && !selfieCreated) {
      await User.findByIdAndUpdate(user._id, { $inc: { extraScans: 1 } }).catch(() => {});
    }
    if (creditsConsumed && !selfieCreated) {
      await User.findByIdAndUpdate(user._id, { $inc: { creditBalance: CREDIT_COST.scan } }).catch(() => {});
    }
    if (reservedScanSlot && !selfieCreated) {
      await releaseScanSlot(user._id, reservedScanSlot.dayKey, reservedScanSlot.monthKey).catch(() => {});
    }
    // Only roll back the upload if no Selfie record ended up referencing it —
    // otherwise a later failure (e.g. the user/badge update) would delete the
    // image out from under an already-saved scan.
    if (imageUrl && !selfieCreated) {
      await deleteImageFromCloudinary(imageUrl).catch(() => {});
    }
    const GENERIC_ANALYSIS_ERROR = "Analysis failed. Please try a clearer photo or try again later.";
    const displayError = (err?.isUserFacing && typeof err.message === "string" && err.message.length > 0)
      ? err.message
      : GENERIC_ANALYSIS_ERROR;
    Sentry.captureException(err, {
      tags: { scope: "analyze-and-save-selfie", userFacing: Boolean(err?.isUserFacing) },
      extra: { userId: user?._id?.toString() },
    });
    return errorResult(
      ERROR_CODES.ANALYSIS_FAILED,
      displayError,
      { error: displayError }
    );
  }
}


const SELFIE_LIST_FIELDS = "takenAt isAnalyzed overallScore skinAge scores quality";
const MAX_SELFIE_PAGE_SIZE = 100;
// Safety caps for the "full history" fetch (no selfieLimit given): years of
// daily use would otherwise load an ever-growing, unprojected result set.
// Both are far above what the trend/lifestyle math below actually weighs
// (see predict.js), so real users never notice the cap.
const MAX_SELFIE_HISTORY = 1000;
const MAX_LIFESTYLE_HISTORY = 400;

const clampPageSize = (value) =>
  Number.isInteger(value) ? Math.min(Math.max(value, 1), MAX_SELFIE_PAGE_SIZE) : null;

// `user.currentStreak` is only recomputed when a new scan lands, so a user
// who stops scanning keeps seeing their old streak forever. This derives what the streak would be shown as *right now*,
// without writing anything back — analyzeAndSaveSelfie's own gap logic is
// the one source of truth for the stored value.
function computeDisplayStreak(user, timezone) {
  return displayStreak({
    stored: user.currentStreak || 0,
    lastKey: lastActiveKeyOf(user, timezone),
    todayKey: getLocalDayKey(timezone, new Date()),
    freezeWeek: user.streakFreezeWeek || null,
  });
}

// Accounts from before routine days counted only have lastUploadDate.
function lastActiveKeyOf(user, timezone) {
  if (user.lastActiveDayKey) return user.lastActiveDayKey;
  return user.lastUploadDate ? getLocalDayKey(timezone, user.lastUploadDate) : null;
}

/**
 * A ticked routine step is an active day too. The `lastActiveDayKey != today`
 * filter makes the streak/active-day bump happen exactly once per day even
 * when several toggles (or a scan) race; routineDays gets the same treatment.
 */
async function recordCareDay(user, timezone) {
  const todayKey = getLocalDayKey(timezone);
  const step = advanceStreak({
    stored: user.currentStreak || 0,
    lastKey: lastActiveKeyOf(user, timezone),
    todayKey,
    freezeWeek: user.streakFreezeWeek || null,
  });
  if (step.isNewDay) {
    await User.updateOne(
      { _id: user._id, lastActiveDayKey: { $ne: todayKey } },
      {
        $set: { currentStreak: step.streak, lastActiveDayKey: todayKey, streakFreezeWeek: step.freezeWeek },
        $max: { longestStreak: step.streak },
        $inc: { activeDays: 1 },
      }
    );
  }
  await User.updateOne(
    { _id: user._id, lastRoutineDayKey: { $ne: todayKey } },
    { $set: { lastRoutineDayKey: todayKey }, $inc: { routineDays: 1 } }
  );
}

// `allSelfies` is always the newest `options.selfieLimit` (or MAX_SELFIE_HISTORY
// when omitted) selfies, list fields only, oldest-first; `lifestyleLogs` is
// capped the same way and skipped entirely when selfieLimit is set. Scan count
// and first-scan values depend on the full history, so they're always read via
// separate exact queries (totalSelfieCount/firstSelfie) rather than derived from
// the capped array.
export async function getLatestData(timezone = null, options = {}) {
  const user = await getDbUser({ cached: true });
  // No explicit override: use the timezone learned passively from the user's
  // own browser (see syncUserTimezone) instead of defaulting to UTC, or
  // "today's routine" reads a different day boundary than the one it was
  // written against.
  timezone = normalizeTimezone(timezone || user.timezone);
  // Display-only: never persisted, so the stored streak is untouched until
  // the user's next scan recomputes it for real.
  user.currentStreak = computeDisplayStreak(user, timezone);
  const selfieLimit = clampPageSize(options?.selfieLimit);

  const now = new Date();
  const currentWeekStart = getISOWeekStart(now).getTime();
  const currentWeekEnd = currentWeekStart + 7 * 24 * 60 * 60 * 1000;
  const todayStart = getLocalDayStart(timezone);
  const yesterdayStart = getLocalDayStart(timezone, new Date(now.getTime() - 24 * 60 * 60 * 1000));
  const sevenDaysAgoStart = getLocalDayStart(timezone, new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000));
  const activityWindowStart = getLocalMonthStart(timezone, new Date(getLocalMonthStart(timezone, now).monthStart.getTime() - 24 * 60 * 60 * 1000)).monthStart;

  // Only the achievements need these, so they start now (in parallel) but the
  // caller can choose not to wait for them (options.deferAchievements).
  const achievementInputs = Promise.all([
    Simulation.countDocuments({ userId: user._id }),
    Report.countDocuments({ userId: user._id }),
    // Personal baseline: the user's first few analyzed scans (their own
    // starting point, never compared against anyone else).
    Selfie.find({ userId: user._id, isAnalyzed: true }).select("overallScore").sort({ takenAt: 1 }).limit(3).lean(),
    Plan.find({ userId: user._id }).select("checkIns.status").limit(5).lean().catch(() => []),
  ]);
  achievementInputs.catch(() => {}); // surfaced where it is awaited

  const [
    latestSelfie,
    selfieRows,
    lifestyleLogs,
    todayRoutineLog,
    yesterdayRoutineLog,
    recentRoutineLogs,
    totalSelfieCount,
    activityScans,
    activityLogs,
    planRoutine,
  ] = await Promise.all([
    Selfie.findOne({ userId: user._id }).sort({ takenAt: -1 }).lean(),
    Selfie.find({ userId: user._id })
      .select(SELFIE_LIST_FIELDS)
      .sort({ takenAt: -1 })
      .limit(selfieLimit || MAX_SELFIE_HISTORY)
      .lean(),
    selfieLimit
      ? Promise.resolve([])
      : Lifestyle.find({ userId: user._id }).sort({ date: -1 }).limit(MAX_LIFESTYLE_HISTORY).lean(),
    RoutineLog.findOne({
      userId: user._id,
      date: { $gte: todayStart }
    }).lean(),
    RoutineLog.findOne({
      userId: user._id,
      date: { $gte: yesterdayStart, $lt: todayStart }
    }).select("amCompleted pmCompleted").lean(),
    // Used only to derive a rolling "consistency" percentage — how many of
    // the last 7 completed days had any routine step logged.
    RoutineLog.find({
      userId: user._id,
      date: { $gte: sevenDaysAgoStart, $lt: todayStart }
    }).select("date amCompleted pmCompleted").lean(),
    // Exact regardless of the cap above, so achievements/scan-count stay
    // correct even for a history longer than MAX_SELFIE_HISTORY.
    Selfie.countDocuments({ userId: user._id }),
    // Last month + this month of activity, for the weekly goal and the
    // "you vs. you" card. Also supplies this week's scans (the window always
    // starts before the current ISO week), so no separate week query.
    Selfie.find({ userId: user._id, takenAt: { $gte: activityWindowStart } })
      .select(SELFIE_LIST_FIELDS)
      .lean(),
    RoutineLog.find({ userId: user._id, date: { $gte: activityWindowStart } })
      .select("date amCompleted pmCompleted mirror")
      .lean(),
    // With a plan, "today's routine" is the plan's steps for today (keyed by step
    // id); without one it is the latest scan's routine (keyed by its text).
    // Fetched alongside the rest rather than after it: no dependency on them.
    getTodayRoutineKeys(user._id, timezone, now, { cached: true }),
  ]);

  const allSelfies = selfieRows.reverse();
  const weekRows = selfieLimit
    ? activityScans.filter((s) => {
        const t = new Date(s.takenAt).getTime();
        return t >= currentWeekStart && t < currentWeekEnd;
      })
    : null;
  // The newest analysed scan is the newest scan in the common case; only a
  // user whose latest photo was a skipped analysis needs the extra lookup.
  // (A copy, because both are post-processed independently below.)
  const latestAnalyzedSelfie = latestSelfie?.isAnalyzed === true
    ? { ...latestSelfie }
    : latestSelfie
      ? await Selfie.findOne({ userId: user._id, isAnalyzed: true }).sort({ takenAt: -1 }).lean()
      : null;

  const realAge = user.birthDate ? calculateAge(user.birthDate) : null;

  let weeklyAverage = null;

  const thisWeekSelfies = (selfieLimit ? weekRows : allSelfies).filter(s => {
    if (s.isAnalyzed === false) return false;
    const t = new Date(s.takenAt).getTime();
    return t >= currentWeekStart && t < currentWeekEnd;
  });

  if (thisWeekSelfies.length > 0) {
    let sumOverall = 0, sumWrinkles = 0, sumFirmness = 0, sumSpots = 0, sumRadiance = 0;
    let countOverall = 0, countWrinkles = 0, countFirmness = 0, countSpots = 0, countRadiance = 0;
    thisWeekSelfies.forEach(s => {
      if (typeof s.overallScore === "number") { sumOverall += s.overallScore; countOverall++; }
      if (typeof s.scores?.wrinkles === "number") { sumWrinkles += s.scores.wrinkles; countWrinkles++; }
      if (typeof s.scores?.firmness === "number") { sumFirmness += s.scores.firmness; countFirmness++; }
      if (typeof s.scores?.spots === "number") { sumSpots += s.scores.spots; countSpots++; }
      if (typeof s.scores?.radiance === "number") { sumRadiance += s.scores.radiance; countRadiance++; }
    });
    weeklyAverage = {
      scanCount: thisWeekSelfies.length,
      overallScore: countOverall > 0 ? Math.round(sumOverall / countOverall) : null,
      scores: {
        wrinkles: countWrinkles > 0 ? Math.round(sumWrinkles / countWrinkles) : null,
        firmness: countFirmness > 0 ? Math.round(sumFirmness / countFirmness) : null,
        spots: countSpots > 0 ? Math.round(sumSpots / countSpots) : null,
        radiance: countRadiance > 0 ? Math.round(sumRadiance / countRadiance) : null
      }
    };
  }

  const todayRoutine = {
    am: planRoutine ? planRoutine.am : latestAnalyzedSelfie?.amRoutine || [],
    pm: planRoutine ? planRoutine.pm : latestAnalyzedSelfie?.pmRoutine || [],
    fromPlan: Boolean(planRoutine),
  };
  const habitTotalSteps = todayRoutine.am.length + todayRoutine.pm.length;
  const yesterdayDone = yesterdayRoutineLog
    ? (yesterdayRoutineLog.amCompleted?.length || 0) + (yesterdayRoutineLog.pmCompleted?.length || 0)
    : null;
  const daysInWindow = Math.max(1, Math.round((todayStart.getTime() - sevenDaysAgoStart.getTime()) / 86400000));
  const activeDaysInWindow = new Set(
    recentRoutineLogs
      .filter(l => (l.amCompleted?.length || 0) + (l.pmCompleted?.length || 0) > 0)
      .map(l => new Date(l.date).toDateString())
  ).size;
  const habitConsistency = {
    yesterdayDone,
    yesterdayTotal: habitTotalSteps,
    consistencyPct: recentRoutineLogs.length > 0 ? Math.round((activeDaysInWindow / daysInWindow) * 100) : null,
  };

  const activity = summarizeActivity({
    scans: activityScans,
    logs: activityLogs,
    todayKey: getLocalDayKey(timezone, now),
    dayKeyOf: (d) => getLocalDayKey(timezone, d),
  });

  const mirror = mirrorSummary(
    activityLogs.filter((l) => l.mirror != null).map((l) => ({ dayKey: getLocalDayKey(timezone, new Date(l.date)), value: l.mirror })),
    {
      todayKey: getLocalDayKey(timezone, now),
      lastScanKey: latestAnalyzedSelfie?.takenAt ? getLocalDayKey(timezone, new Date(latestAnalyzedSelfie.takenAt)) : null,
    }
  );

  const analyzedScores = (rows) => rows.filter(s => s.isAnalyzed !== false && typeof s.overallScore === "number").map(s => s.overallScore);

  // Evaluates the milestones and pays any new reward. Needs the extra counts, so
  // a caller that wants to paint first can take the promise and stream it in.
  const resolveAchievements = async () => {
    const [simCount, reportCount, firstSelfies, userPlans] = await achievementInputs;
    const { evaluatedAchievements, unlockedCount, totalCount, newlyUnlockedIds } = evaluateUserAchievements({
      hasPlan: userPlans.length > 0,
      checkInsDone: userPlans.reduce((n, p) => n + (p.checkIns || []).filter((c) => c.status === "done").length, 0),
      user,
      allSelfies,
      simulationCount: simCount,
      todayRoutineLog,
      amRoutine: todayRoutine.am,
      pmRoutine: todayRoutine.pm,
      selfieCount: totalSelfieCount,
      reportCount,
      baselineScores: analyzedScores(firstSelfies),
      recentScores: analyzedScores(allSelfies).slice(-3),
    });

    if (newlyUnlockedIds && newlyUnlockedIds.length > 0) {
      // One atomic write per id: the `badges: { $ne: id }` guard means a reward
      // (a free what-if) can only ever be paid once, even if two requests race.
      await Promise.all(newlyUnlockedIds.map((id) => {
        const rewardSims = MILESTONE_REWARDS[id]?.simulations || 0;
        return User.updateOne(
          { _id: user._id, badges: { $ne: id } },
          { $addToSet: { badges: id }, ...(rewardSims ? { $inc: { extraSimulations: rewardSims } } : {}) }
        ).catch(() => {});
      }));
      if (!user.badges) user.badges = [];
      newlyUnlockedIds.forEach(id => {
        if (!user.badges.includes(id)) user.badges.push(id);
      });
    }
    return {
      achievements: evaluatedAchievements,
      achievementStats: { unlockedCount, totalCount, next: pickNextBadge(evaluatedAchievements) },
      newlyUnlockedTitles: evaluatedAchievements.filter((a) => newlyUnlockedIds.includes(a.id)).map((a) => a.title),
    };
  };
  const achievementsPromise = resolveAchievements();
  achievementsPromise.catch(() => {}); // surfaced where it is awaited
  const achievementData = options?.deferAchievements ? null : await achievementsPromise;

  const plainUser = toPlainUser(user);
  for (const row of [latestSelfie, latestAnalyzedSelfie]) {
    if (row && Array.isArray(row.recommendedProducts) && row.recommendedProducts.length) {
      row.recommendedProducts = makeProductsSafe(row.recommendedProducts, plainUser);
    }
  }
  const recommendedProducts = planRoutine
    ? deriveProductsFromPlan(planRoutine.plan, getPlanDay(planRoutine.plan, getLocalDayKey(timezone, now)))
    : latestSelfie?.recommendedProducts ?? [];

  if (latestSelfie?.imageUrl) {
    latestSelfie.imageUrl = signCloudinaryUrl(latestSelfie.imageUrl);
  }
  if (latestAnalyzedSelfie?.imageUrl) {
    latestAnalyzedSelfie.imageUrl = signCloudinaryUrl(latestAnalyzedSelfie.imageUrl);
  }
  // allSelfies is always the SELFIE_LIST_FIELDS projection (no imageUrl);
  // only latestSelfie/latestAnalyzedSelfie carry a signable image.

  const data = { 
    user, 
    latestSelfie, 
    latestAnalyzedSelfie, 
    allSelfies, 
    lifestyleLogs, 
    realAge, 
    weeklyAverage,
    todayRoutineLog,
    todayRoutine,
    habitConsistency,
    mirror,
    recommendedProducts,
    ...(achievementData ?? { achievements: [], achievementStats: null, newlyUnlockedTitles: [] }),
    // Cheap, unsynced view of the active plan for pages that stream the synced one separately.
    planPreview: planRoutine ? toPlanView(planRoutine.plan, getLocalDayKey(timezone, now)) : null,
    activity,
    ...(selfieLimit ? { hasMoreSelfies: totalSelfieCount > allSelfies.length } : {}),
  };
  const serialized = JSON.parse(JSON.stringify(data));
  if (serialized.user) serialized.user.effectiveTier = effectiveTier(user);
  // Not serialisable and never sent to the browser: only server components may use it.
  if (options?.deferAchievements) serialized.achievementsPromise = achievementsPromise;
  return serialized;
}

/** Redirects to sign-in / onboarding as needed; returns nothing. For pages that only need the guard. */
export async function requireOnboardedUser() {
  await getDbUser({ cached: true });
}

export async function getOlderSelfies(beforeTakenAt, pageSize = 20) {
  const user = await getDbUser();
  const before = new Date(beforeTakenAt);
  const limit = clampPageSize(pageSize) || 20;
  if (Number.isNaN(before.getTime())) {
    return { success: false, selfies: [], hasMore: false };
  }

  const rows = await Selfie.find({ userId: user._id, takenAt: { $lt: before } })
    .select(SELFIE_LIST_FIELDS)
    .sort({ takenAt: -1 })
    .limit(limit + 1)
    .lean();

  return JSON.parse(JSON.stringify({
    success: true,
    selfies: rows.slice(0, limit).reverse(),
    hasMore: rows.length > limit,
  }));
}

export async function submitFreshnessCheckIn(kind, answers, timezone = "UTC") {
  timezone = normalizeTimezone(timezone);
  const user = await getDbUser();
  const clean = validateCheckIn(answers, kind);
  if (!clean) return { success: false, error: "Please answer each question." };
  if (kind === "quarterly" && !user.skinProfile?.concerns?.length) return { success: false, error: "Please complete your skin profile first." };

  const rateCheck = await checkRateLimit(user._id.toString(), "checkin", 10, 60000);
  if (!rateCheck.allowed) return { success: false, error: "Too many requests. Please wait a moment." };

  try {
    const now = new Date();
    const entry = lifestyleFromCheckIn(clean, now);
    const latest = await Lifestyle.findOne({ userId: user._id }).sort({ date: -1 }).select("date").lean();
    if (latest && now.getTime() - new Date(latest.date).getTime() < DUPLICATE_WITHIN_DAYS * 86400000) {
      await Lifestyle.updateOne({ _id: latest._id }, { $set: entry });
    } else {
      await Lifestyle.create({ userId: user._id, ...entry });
    }
    if (kind === "quarterly") {
      await User.updateOne(
        { _id: user._id },
        { $set: { "skinProfile.sleep": clean.sleep, "skinProfile.stress": clean.stress, "skinProfile.outdoor": clean.outdoor, "skinProfile.smoker": clean.smoker, "skinProfile.refreshedAt": now } }
      );
    }
    revalidatePath("/dashboard");
    revalidatePath("/what-if");
    return { success: true };
  } catch (err) {
    Sentry.captureException(err, { tags: { scope: "freshness-check-in" } });
    return { success: false, error: "We couldn't save that. Please try again." };
  }
}

export async function getWhatIfInputs(timezone = "UTC", overrides = {}) {
  timezone = normalizeTimezone(timezone);
  const user = await getDbUser();
  try {
    const { built, reliability, scanCount } = await previewWhatIfInputs(user, timezone, overrides && typeof overrides === "object" ? overrides : {});
    return { success: true, inputs: describeInputs(built), reliability, scanCount };
  } catch (err) {
    Sentry.captureException(err, { tags: { scope: "whatif-inputs" } });
    return { success: false };
  }
}

export async function runWhatIfSim(interventionsA = [], interventionsB = [], labelA = "", labelB = "", timezone = "UTC", customImageUrl = null, lifestyleOverrides = {}) {
  timezone = normalizeTimezone(timezone);
  const { user, latestSelfie, allSelfies, realAge } = await getLatestData();
  await syncUserTimezone(user, timezone);

  const rateCheck = await checkRateLimit(user._id.toString(), "simulate", 5, 60000);
  if (!rateCheck.allowed) {
    return errorResult(
      ERROR_CODES.RATE_LIMIT || "RATE_LIMIT",
      `Too many simulation requests. Please wait ${rateCheck.retryAfter}s before running another simulation.`,
      { error: "RATE_LIMIT" }
    );
  }

  const sourceImageUrl = customImageUrl || latestSelfie?.imageUrl;
  if (customImageUrl && !isOwnedUserUpload(customImageUrl, user._id.toString())) {
    return errorResult(ERROR_CODES.VALIDATION_ERROR, "That image couldn't be used — please upload a new photo.", { error: "That image couldn't be used — please upload a new photo." });
  }

  let extraSimConsumed = false;
  let creditsConsumed = false;
  let reservedSimSlot = null;
  let simSourceUrl = null;
  try {
    const simLimit = getTierSimLimit(effectiveTier(user));
    if (await youcamBreakerOpen()) {
      return errorResult(ERROR_CODES.ANALYSIS_FAILED, "Simulations are busy right now. Please try again in a minute. This didn't use a simulation.", { error: "YOUCAM_BUSY" });
    }
    // Atomically reserves the slot before the expensive AI calls below so
    // concurrent requests can't both pass a stale check (see app/lib/quota.js).
    const reservation = await reserveSimulationSlot(user._id, timezone, simLimit);
    if (reservation.granted) {
      reservedSimSlot = { monthKey: reservation.monthKey };
    } else if (!QUOTA_LIMIT_REASONS.has(reservation.reason)) {
      // The check itself failed, not the user's limit: keep their extras.
      return errorResult(ERROR_CODES.SIM_LIMIT, "We couldn't verify your simulation allowance right now. Please try again in a moment.", { error: "QUOTA_CHECK_FAILED" });
    } else {
      const consumed = await User.findOneAndUpdate(
        { _id: user._id, extraSimulations: { $gt: 0 } },
        { $inc: { extraSimulations: -1 } }
      );
      if (consumed) {
        extraSimConsumed = true;
      } else {
        const paidWithCredits = await User.findOneAndUpdate(
          { _id: user._id, creditBalance: { $gte: CREDIT_COST.simulation } },
          { $inc: { creditBalance: -CREDIT_COST.simulation } }
        );
        if (!paidWithCredits) {
          return errorResult(
            ERROR_CODES.SIM_LIMIT,
            simLimit === 1 && effectiveTier(user) === 'free'
              ? "You've used your 1 free simulation for this month. Upgrade to Standard or Pro, or buy credits, for more!"
              : `You've used all ${simLimit} simulations for this month.`,
            { error: "SIM_LIMIT" }
          );
        }
        creditsConsumed = true;
      }
    }

    const rollbackSimQuota = async () => {
      if (extraSimConsumed) {
        await User.findByIdAndUpdate(user._id, { $inc: { extraSimulations: 1 } }).catch(() => {});
      }
      if (creditsConsumed) {
        await User.findByIdAndUpdate(user._id, { $inc: { creditBalance: CREDIT_COST.simulation } }).catch(() => {});
      }
      if (reservedSimSlot) {
        await releaseSimulationSlot(user._id, reservedSimSlot.monthKey);
      }
    };

    if (!latestSelfie?.scores || typeof latestSelfie.scores.wrinkles !== "number") {
      await rollbackSimQuota();
      return errorResult(
        ERROR_CODES.NO_BASELINE,
        "Please complete a baseline skin analysis scan before running What-If simulations.",
        { error: "NO_BASELINE" }
      );
    }

    if (!sourceImageUrl) {
      await rollbackSimQuota();
      return errorResult(
        ERROR_CODES.NO_BASELINE,
        "No photo available to run the AI simulation on!",
        { error: "No photo available to run the AI simulation on!" }
      );
    }

    simSourceUrl = await prepareSimulationSource(sourceImageUrl, user._id.toString());

    const TARGET_YEARS = 1;
    const confidentScan = [...(allSelfies || [])].reverse().find((x) => x.scores && typeof x.scores.wrinkles === "number" && !isLowConfidence(x));
    const baseline = confidentScan?.scores ?? latestSelfie.scores;

    const listA = sanitizeInterventions(interventionsA);
    const listB = sanitizeInterventions(interventionsB);
    labelA = typeof labelA === "string" ? labelA.slice(0, MAX_SIM_LABEL_LENGTH) : "";
    labelB = typeof labelB === "string" ? labelB.slice(0, MAX_SIM_LABEL_LENGTH) : "";

    // "Do nothing" projection: a routine is judged against this, not against
    // today's score. Projections normally decline from today (skin ages), so
    // projected - today was always <= 0 and zeroed every intensity, leaving
    // the simulated photo essentially unchanged.
    const built = await loadWhatIfInputs(user, timezone, lifestyleOverrides && typeof lifestyleOverrides === "object" ? lifestyleOverrides : {});
    const lifestyle = { ...built.values, source: IMPACT_KEYS.every((k) => built.sources[k] !== "default") ? "user" : "partial" };
    const projNone = projectTrajectory(baseline, TARGET_YEARS, lifestyle, [], allSelfies);
    const reliability = assessReliability({ velocitySource: projNone.meta.velocitySource, sources: built.sources });
    const inputs = describeInputs(built).map(({ key, value, source, detail }) => ({ key, value, source, detail }));

    const buildScenario = async (interventions, label) => {
      const proj = projectTrajectory(baseline, TARGET_YEARS, lifestyle, interventions, allSelfies);
      // A 1-year projection moves scores by only a point or two, too faint to
      // see on a raw 0-1 scale, so the *illustration* is boosted, within each
      // concern's own ceiling (high values look over-processed). How much the
      // routine slows aging beyond doing nothing sets where in that range it
      // lands. Scores shown stay the honest projection.
      const benefit = Math.max(
        0,
        ...["wrinkles", "firmness", "spots", "radiance"].map(
          (k) => (proj.scores[k] ?? 0) - (projNone.scores[k] ?? 0)
        )
      );
      const intensities = {};
      if (benefit > 0) {
        for (const concern of simConcernsFor(interventions)) {
          const { min, max } = SIM_STRENGTH[concern];
          intensities[concern] = Math.min(max, min + benefit / 8);
        }
      }
      
      let finalUrl = simSourceUrl;
      if (interventions.length === 0 && finalUrl) {
        // Apply the same crop that simulateSkin uses to ensure Slider alignment
        finalUrl = applyFaceCropToCloudinary(finalUrl, 1.05, SIM_CROP_OPTIONS);
      }
      
      if (interventions.length > 0) {
        // Ensure at least minor simulation intensity so YouCam API requirement is satisfied
        if (Object.keys(intensities).length === 0) {
          intensities.texture = 0.05;
        }

        // simSourceUrl is Cloudinary's raw (unsigned) upload response; YouCam
        // fetches it directly, so an `authenticated`-type asset needs it
        // signed first.
        const sim = await simulateSkin(signCloudinaryUrl(simSourceUrl), intensities);

        const extractSimUrl = (sim) => {
          if (sim.results?.url) return sim.results.url;
          if (sim.output_image_url) return sim.output_image_url;
          if (sim.results?.output_image_url) return sim.results.output_image_url;
          if (Array.isArray(sim.results?.output) && sim.results.output.length > 0) {
            return sim.results.output[0].url;
          }
          if (sim.result?.url) return sim.result.url;
          if (sim.result?.output_image_url) return sim.result.output_image_url;
          if (sim.data?.url) return sim.data.url;
          if (sim.data?.output_image_url) return sim.data.output_image_url;
          if (sim.url) return sim.url;

          return null;
        };

        finalUrl = extractSimUrl(sim);
        if (!finalUrl) {
          throw new Error("SIMULATION_IMAGE_FAILED");
        }

        if (finalUrl && finalUrl !== simSourceUrl) {
          finalUrl = await uploadUrlToCloudinary(finalUrl, user._id.toString());
        }
      }

      return {
        label,
        projectedScores: proj.scores,
        skinAgeDelta: proj.skinAgeDelta,
        finalSkinAge: realAge + TARGET_YEARS + proj.skinAgeDelta,
        imageUrl: finalUrl,
      };
    };

    const nameA = labelA || (listA.length > 0 ? `With ${listA.map(p => typeof p === 'object' ? p.type : p).join(" + ")}` : "Baseline Routine");
    const nameB = labelB || (listB.length > 0 ? `With ${listB.map(p => typeof p === 'object' ? p.type : p).join(" + ")}` : "Without Routine");

    const scenarioA = await buildScenario(listA, nameA);
    const scenarioB = await buildScenario(listB, nameB);

    // The cleaned copy is kept only while a scenario shows it (a no-routine
    // baseline); account and privacy deletion find it through that URL.
    if (simSourceUrl !== sourceImageUrl) {
      const cleanId = getCloudinaryPublicId(simSourceUrl);
      const referenced = [scenarioA, scenarioB].some((s) => getCloudinaryPublicId(s.imageUrl) === cleanId);
      if (!referenced) await deleteImageFromCloudinary(simSourceUrl).catch(() => {});
    }

    const deltas = computeDeltas(scenarioA, scenarioB);

    const simRecord = await Simulation.create({
      userId: user._id,
      name: `${nameA} vs ${nameB}`,
      scenarioA: { ...scenarioA, products: listA },
      scenarioB: { ...scenarioB, products: listB },
      deltas,
      inputs,
      reliability,
      targetAge: realAge + TARGET_YEARS
    });

    await User.findByIdAndUpdate(user._id, { $addToSet: { badges: "future_gazer" } }).catch(() => {});

    return okResult({ 
      id: simRecord._id.toString(), 
      scenarioA, 
      scenarioB, 
      deltas, 
      inputs,
      reliability,
      targetAge: realAge + TARGET_YEARS 
    });
  } catch (err) {
    console.error("[runWhatIfSim] failed:", err);
    Sentry.captureException(err, { tags: { scope: "run-what-if-sim" }, extra: { userId: user._id?.toString() } });
    if (simSourceUrl && simSourceUrl !== sourceImageUrl) {
      await deleteImageFromCloudinary(simSourceUrl).catch(() => {});
    }
    if (extraSimConsumed) {
      await User.findByIdAndUpdate(user._id, { $inc: { extraSimulations: 1 } }).catch(() => {});
    }
    if (creditsConsumed) {
      await User.findByIdAndUpdate(user._id, { $inc: { creditBalance: CREDIT_COST.simulation } }).catch(() => {});
    }
    if (reservedSimSlot) {
      await releaseSimulationSlot(user._id, reservedSimSlot.monthKey).catch(() => {});
    }
    const isImageFailure = err && err.message === "SIMULATION_IMAGE_FAILED";
    return errorResult(
      isImageFailure ? ERROR_CODES.SIMULATION_IMAGE_FAILED : ERROR_CODES.SIMULATION_FAILED,
      isImageFailure
        ? "AI visual simulation could not be generated. Your simulation quota has been refunded."
        : "Simulation failed. Please try again later.",
      { error: isImageFailure ? "SIMULATION_IMAGE_FAILED" : "Simulation failed. Please try again later." }
    );
  }
}

export async function updateSimulationPrivacy(simId, keepPhoto) {
  try {
    await connectDb();
    const decoded = await getAuthenticatedUser();
    if (!decoded) return { success: false, error: "Please sign in again to continue." };
    
    const user = await findSessionUser(decoded);
    if (!user) return { success: false, error: "We couldn't find your account. Try signing in again." };

    if (!simId || !mongoose.Types.ObjectId.isValid(simId)) {
      return { success: false, error: "We couldn't find that simulation." };
    }

    const sim = await Simulation.findOne({ _id: simId, userId: user._id });
    if (!sim) return { success: false, error: "Simulation not found" };

    // The photo-keep decision is a one-time, one-way choice. Re-opening an
    // already-decided simulation from history and hitting "Save" again must
    // never re-run the deletion branch — that silently destroyed photos the
    // user had already chosen to keep, because the client re-defaults
    // `keepPhoto` to unchecked every time a saved sim is reopened.
    if (sim.confirmed) {
      return { success: true, sim: JSON.parse(JSON.stringify({ ...sim.toObject(), id: sim._id.toString() })) };
    }

    if (!keepPhoto) {
      const baselineId = getCloudinaryPublicId(user.baselineSelfie);

      if (sim.scenarioA?.imageUrl) {
        const idA = getCloudinaryPublicId(sim.scenarioA.imageUrl);
        if (idA && idA !== baselineId) {
          await deleteImageFromCloudinary(sim.scenarioA.imageUrl).catch(() => {});
        }
      }
      if (sim.scenarioB?.imageUrl) {
        const idB = getCloudinaryPublicId(sim.scenarioB.imageUrl);
        if (idB && idB !== baselineId) {
          await deleteImageFromCloudinary(sim.scenarioB.imageUrl).catch(() => {});
        }
      }

      // We always remove them from the sim record if they didn't want to keep them for the sim
      if (sim.scenarioA) sim.scenarioA.imageUrl = null;
      if (sim.scenarioB) sim.scenarioB.imageUrl = null;
    }

    sim.confirmed = true;
    await sim.save();

    // Server actions can only return plain data: a live Mongoose document
    // made the call reject on the client after the write had already happened.
    return { success: true, sim: JSON.parse(JSON.stringify({ ...sim.toObject(), id: sim._id.toString() })) };
  } catch (err) {
    return { success: false, error: "Failed to update simulation" };
  }
}

function computeDeltas(scenarioA, scenarioB) {
  const deltas = {};
  for (const key of Object.keys(scenarioA.projectedScores)) {
    deltas[key] = Math.round((scenarioA.projectedScores[key] - scenarioB.projectedScores[key]) * 10) / 10;
  }
  deltas.skinAge = Math.round((scenarioB.finalSkinAge - scenarioA.finalSkinAge) * 10) / 10;
  return deltas;
}

export async function completeOnboarding(data) {
  try {
    await connectDb();
    const decoded = await getAuthenticatedUser();
    if (!decoded) redirect('/sign-in');

    const validation = validateOnboarding(data);
    if (!validation.isValid) {
      return { success: false, error: validation.error };
    }

    const { birthDate: parsedDate, sex: normalizedSex, skinType: normalizedSkinType, goals: validGoals, customGoal: cleanCustomGoal, skinProfile, countryCode, profileVersion } = validation.sanitized;
    
    const targetUser = await findSessionUser(decoded);

    const updateFields = {
      email: decoded.email ? decoded.email.toLowerCase().trim() : undefined,
      birthDate: parsedDate,
      sex: normalizedSex, 
      skinType: normalizedSkinType, 
      goals: validGoals, 
      customGoal: cleanCustomGoal,
      onboardingComplete: true,
      // Only the goal-first flow sets these; the original flow leaves them alone.
      ...(profileVersion ? { profileVersion } : {}),
      ...(countryCode ? countryFields(countryCode) : {}),
      ...(skinProfile ? { skinProfile: sealSkinProfile({ ...skinProfile, refreshedAt: new Date() }) } : {}),
    };

    if (!targetUser) {
      return { success: false, error: "Your session has ended. Please sign in again." };
    }
    await User.findByIdAndUpdate(targetUser._id, updateFields);

    return { success: true };
  } catch (err) {
    return { success: false, error: "Something went wrong, please try again later" };
  }
}

/**
 * Whether the one-time "accept terms + choose photo storage" prompt still
 * needs to be shown, checked right before the capture flow opens the
 * camera/gallery picker (not at sign-up — no photo has been collected yet).
 */
export async function getScanConsentStatus() {
  try {
    // Deliberately doesn't use getDbUser(): it's called alongside
    // checkOnboardingStatus() from a Server Component that streams both
    // results to the client unawaited (app/capture/page.jsx), where a
    // thrown redirect() would just silently reject the promise instead of
    // navigating anywhere — see getDbUserOrStatus()'s comment. Onboarding
    // routing is already handled by checkOnboardingStatus's result.
    const dbResult = await getDbUserOrStatus();
    if (dbResult.redirectTo) return { needsConsent: false };
    return { needsConsent: !dbResult.user.termsAcceptedAt };
  } catch {
    return { needsConsent: false };
  }
}

/**
 * Records terms acceptance (once, for audit purposes) and the user's photo
 * storage choice, before their first scan ever uploads a photo.
 */
export async function acceptScanConsent(photoPrivacy) {
  try {
    const user = await getDbUser();
    if (!ALLOWED_PHOTO_PRIVACY.includes(photoPrivacy)) {
      return { success: false, error: "That privacy option isn't valid — please refresh and try again." };
    }
    const update = { photoPrivacy };
    if (!user.termsAcceptedAt) update.termsAcceptedAt = new Date();
    await User.findByIdAndUpdate(user._id, update);
    return { success: true };
  } catch {
    return { success: false, error: "Failed to save your choice. Please try again." };
  }
}

export async function updatePrivacySettings(photoPrivacy) {
  try {
    await connectDb();
    const decoded = await getAuthenticatedUser();
    if (!decoded) return { success: false, error: "Please sign in again to continue." };

    if (!ALLOWED_PHOTO_PRIVACY.includes(photoPrivacy)) {
      return { success: false, error: "That privacy option isn't valid — please refresh and try again." };
    }

    const user = await findSessionUser(decoded);
    if (!user) return { success: false, error: "We couldn't find your account. Try signing in again." };

    const switchingToDelete = photoPrivacy === "delete" && user.photoPrivacy !== "delete";

    user.photoPrivacy = photoPrivacy;
    await user.save();

    // Switching into "delete immediately" also wipes whatever photo was kept
    // under the previous "store" setting — the user is told this happens
    // before confirming (ScanConsentModal/SettingsModal), so it must actually
    // happen here, not just flip the flag going forward.
    if (switchingToDelete) {
      const storedSelfies = await Selfie.find({ userId: user._id, imageUrl: { $ne: null } }).select("imageUrl");
      await Promise.allSettled(storedSelfies.map((s) => deleteImageFromCloudinary(s.imageUrl)));
      if (storedSelfies.length > 0) {
        await Selfie.updateMany({ userId: user._id, imageUrl: { $ne: null } }, { $set: { imageUrl: null } });
      }
      if (user.baselineSelfie) {
        await deleteImageFromCloudinary(user.baselineSelfie).catch(() => {});
        await User.findByIdAndUpdate(user._id, { $set: { baselineSelfie: null } });
      }
    }

    return { success: true };
  } catch (err) {
    return { success: false, error: "Failed to update settings" };
  }
}

export async function getUsageQuotas(timezone) {
  const user = await getDbUser();
  // Server-rendered callers have no browser timezone, so fall back to the one
  // last saved on the user (see syncUserTimezone).
  timezone = normalizeTimezone(timezone ?? user.timezone);

  // Read the same counters reserveScanSlot/reserveSimulationSlot enforce
  // against (app/lib/quota.js), not a fresh countDocuments(): those drifted
  // from the enforced count whenever a scan/sim was deleted afterward, since deleting a document never decrements the counter.
  const scanUsage = user.scanUsage || {};
  const simUsage = user.simUsage || {};
  const dayKey = getLocalDayKey(timezone);
  const monthKey = getLocalMonthKey(timezone);

  const scansToday = resolvePeriod(scanUsage.dayKey, scanUsage.dayCount, dayKey).count;
  const scansThisMonth = resolvePeriod(scanUsage.monthKey, scanUsage.monthCount, monthKey).count;
  const simsThisMonth = resolvePeriod(simUsage.monthKey, simUsage.monthCount, monthKey).count;

  const { dailyLimit: scanDailyLimit, monthlyLimit: scanMonthlyLimit } = getTierScanLimits(effectiveTier(user));
  const simLimit = getTierSimLimit(effectiveTier(user));

  const extraScans = user.extraScans || 0;
  const extraSimulations = user.extraSimulations || 0;
  const creditBalance = user.creditBalance || 0;

  let canScanToday = true;
  let scanDenialReason = "";
  let wouldBeDenied = false;

  if (scansToday >= scanDailyLimit) {
     canScanToday = false;
     scanDenialReason = DENIAL_REASONS.DAILY_LIMIT;
     wouldBeDenied = true;
  } else if (scansThisMonth >= scanMonthlyLimit) {
     canScanToday = false;
     scanDenialReason = DENIAL_REASONS.MONTHLY_LIMIT;
     wouldBeDenied = true;
  }

  // If they would be denied but have extra scans or enough credits, allow them
  if (wouldBeDenied && (extraScans > 0 || creditBalance >= CREDIT_COST.scan)) {
     canScanToday = true;
     scanDenialReason = "";
  }

  const simWouldBeDenied = simsThisMonth >= simLimit;
  const canSimulate = !simWouldBeDenied || extraSimulations > 0 || creditBalance >= CREDIT_COST.simulation;

  return {
    scans: {
      usedToday: scansToday,
      usedMonth: scansThisMonth,
      dailyLimit: scanDailyLimit,
      monthlyLimit: scanMonthlyLimit,
      canScanToday,
      denialReason: scanDenialReason,
      wouldBeDenied
    },
    simulations: { used: simsThisMonth, limit: simLimit, canSimulate, wouldBeDenied: simWouldBeDenied },
    creditBalance,
  };
}

export async function getSavedSimulations() {
  const user = await getDbUser();
  try {
    const sims = await Simulation.find({ userId: user._id })
      .sort({ createdAt: -1 })
      .lean();
    
    return {
      success: true,
      simulations: sims.map(sim => ({
        ...sim,
        _id: sim._id.toString(),
        userId: sim.userId.toString(),
        resultA: sim.resultA ? { ...sim.resultA, imageUrl: signCloudinaryUrl(sim.resultA.imageUrl) } : sim.resultA,
        resultB: sim.resultB ? { ...sim.resultB, imageUrl: signCloudinaryUrl(sim.resultB.imageUrl) } : sim.resultB,
        scenarioA: sim.scenarioA ? { ...sim.scenarioA, imageUrl: signCloudinaryUrl(sim.scenarioA.imageUrl) } : sim.scenarioA,
        scenarioB: sim.scenarioB ? { ...sim.scenarioB, imageUrl: signCloudinaryUrl(sim.scenarioB.imageUrl) } : sim.scenarioB,
      }))
    };
  } catch (err) {
    return { success: false, error: "Failed to load simulations." };
  }
}

export async function deleteSavedSimulation(simId) {
  try {
    const user = await getDbUser();
    if (!simId || !mongoose.Types.ObjectId.isValid(simId)) {
      return { success: false, error: "We couldn't find that simulation." };
    }

    const sim = await Simulation.findOne({ _id: simId, userId: user._id });
    if (!sim) {
      return { success: false, error: "Simulation not found" };
    }

    // A no-routine scenario stores a crop of the user's live scan photo, which
    // shares its Cloudinary public id — never destroy that one (same guard as
    // updateSimulationPrivacy).
    const latestSelfie = await Selfie.findOne({ userId: user._id }).sort({ takenAt: -1 }).select("imageUrl").lean();
    const protectedIds = new Set(
      [getCloudinaryPublicId(user.baselineSelfie), getCloudinaryPublicId(latestSelfie?.imageUrl)].filter(Boolean)
    );
    for (const scenario of [sim.scenarioA, sim.scenarioB]) {
      if (!scenario?.imageUrl) continue;
      const id = getCloudinaryPublicId(scenario.imageUrl);
      if (id && protectedIds.has(id)) continue;
      await deleteImageFromCloudinary(scenario.imageUrl).catch(() => {});
    }

    await Simulation.deleteOne({ _id: simId, userId: user._id });
    return { success: true };
  } catch (err) {
    return { success: false, error: "Failed to delete simulation." };
  }
}

export async function getWeeklyHistory() {
  try {
    const dbResult = await getDbUserOrStatus();
    if (dbResult.redirectTo) {
      return errorResult(ERROR_CODES.UNAUTHORIZED, "Please sign in again to continue.", { redirectTo: dbResult.redirectTo });
    }
    const user = dbResult.user;
    // Only the most recent 12 weeks are ever displayed (see .slice(0, 12)
    // below), but this used to load the user's entire scan history —
    // unbounded, unprojected and non-lean — to compute it every time. 100 days covers 12+ calendar weeks with room for week-
    // boundary edge effects.
    const since = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
    const allSelfies = await Selfie.find({ userId: user._id, isAnalyzed: { $ne: false }, takenAt: { $gte: since } })
      .select("takenAt overallScore scores")
      .sort({ takenAt: -1 })
      .lean();

    const weeksMap = new Map();
    const formatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

    allSelfies.forEach(s => {
      const d = new Date(s.takenAt);
      const day = d.getDay() || 7;
      const start = new Date(d);
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - day + 1);
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      
      const weekKey = start.getTime();
      if (!weeksMap.has(weekKey)) {
        weeksMap.set(weekKey, {
          weekLabel: `${formatter.format(start)} (Mon) – ${formatter.format(end)} (Sun)`,
          timestamp: weekKey,
          selfies: []
        });
      }
      weeksMap.get(weekKey).selfies.push(s);
    });

    const history = Array.from(weeksMap.values())
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 12)
      .map(week => {
        let sumOverall = 0, sumWrinkles = 0, sumFirmness = 0, sumSpots = 0, sumRadiance = 0;
        let countOverall = 0, countWrinkles = 0, countFirmness = 0, countSpots = 0, countRadiance = 0;
        week.selfies.forEach(s => {
          if (typeof s.overallScore === "number") { sumOverall += s.overallScore; countOverall++; }
          if (typeof s.scores?.wrinkles === "number") { sumWrinkles += s.scores.wrinkles; countWrinkles++; }
          if (typeof s.scores?.firmness === "number") { sumFirmness += s.scores.firmness; countFirmness++; }
          if (typeof s.scores?.spots === "number") { sumSpots += s.scores.spots; countSpots++; }
          if (typeof s.scores?.radiance === "number") { sumRadiance += s.scores.radiance; countRadiance++; }
        });
        const count = week.selfies.length;
        return {
          weekLabel: week.weekLabel,
          scanCount: count,
          avgOverall: countOverall > 0 ? Math.round(sumOverall / countOverall) : null,
          avgScores: {
            wrinkles: countWrinkles > 0 ? Math.round(sumWrinkles / countWrinkles) : null,
            firmness: countFirmness > 0 ? Math.round(sumFirmness / countFirmness) : null,
            spots: countSpots > 0 ? Math.round(sumSpots / countSpots) : null,
            radiance: countRadiance > 0 ? Math.round(sumRadiance / countRadiance) : null
          }
        };
      });

    return okResult({ history: JSON.parse(JSON.stringify(history)) });
  } catch {
    return errorResult(ERROR_CODES.ANALYSIS_FAILED, "Failed to load score history.");
  }
}
export async function analyzeProductImage(base64Image) {
  try {
    const authUser = await getAuthenticatedUser();
    if (!authUser) throw new Error("Please sign in again to continue.");

    const rateCheck = await checkRateLimit(authUser.uid, "product_ocr", 3, 60000);
    if (!rateCheck.allowed) {
      return { success: false, error: `Too many scan attempts. Please wait ${rateCheck.retryAfter}s before scanning another product.` };
    }

    const result = await analyzeProductIngredients(base64Image);

    await connectDb();
    await User.findByIdAndUpdate(
      authUser.uid,
      { $addToSet: { badges: "ingredient_alchemist" } }
    ).catch(() => {});

    return { success: true, product: result };
  } catch {
    return { success: false, error: "Failed to analyze product image" };
  }
}

// Our real per-unit cost (YouCam's own 500-credits-for-$24 rate: $0.048/credit,
// 9 credits/scan, 4/simulation — see lib/constants/credits.js), used only to
// protect margin when a refund is issued; has nothing to do with retail pricing.
const YOUCAM_COST_PER_SCAN = 0.432;
const YOUCAM_COST_PER_SIMULATION = 0.192;

/**
 * Upgrades or downgrades an existing Polar subscription in place. Upgrade
 * charges the prorated difference immediately; downgrade applies at the next
 * renewal with no immediate charge (the user only specified upgrade behavior
 * explicitly — downgrade's "no charge now" default is ours).
 * Does not write user.tier itself: onSubscriptionUpdated (the billing
 * webhook) is the single source of truth for that, same as every other tier
 * write in this file.
 */
export async function changeSubscriptionTier(newTier) {
  try {
    const user = await getDbUser();
    if (!user) return { success: false, error: "Please sign in again to continue." };

    if (!ACTIVE_SUBSCRIPTION_TIERS.includes(newTier)) {
      return { success: false, error: "Invalid plan." };
    }
    if (newTier === user.tier) {
      return { success: false, error: "You're already on this plan." };
    }
    if (!ACTIVE_SUBSCRIPTION_TIERS.includes(user.tier) || !user.polarSubscriptionId) {
      return { success: false, error: "You don't have an active subscription to change. Choose a plan from Pricing instead." };
    }

    const productId = TIER_PRODUCT_IDS[newTier];
    if (!productId || !process.env.POLAR_ACCESS_TOKEN) {
      return { success: false, error: "Plan changes aren't available right now. Please try again later." };
    }

    const isUpgrade = newTier === TIERS.PREMIUM;
    const polar = getPolarClient();
    await updateSubscriptions(polar)(user.polarSubscriptionId, {
      product_id: productId,
      proration_behavior: isUpgrade ? "invoice" : "next_period",
    });

    return { success: true };
  } catch (err) {
    Sentry.captureException(err, { tags: { scope: "change-subscription-tier" } });
    return { success: false, error: "Failed to change your plan. Please try again." };
  }
}

/**
 * Shared by previewRefund/adminIssueRefund: looks up the user's latest
 * subscription order and computes the suggested refund (its net amount minus
 * what this period's scans/simulations already cost us at our real YouCam
 * rate, floored at 0).
 */
async function computeSuggestedRefund(user) {
  const tz = normalizeTimezone(user.timezone);
  const monthKey = getLocalMonthKey(tz);
  const scansUsed = resolvePeriod(user.scanUsage?.monthKey, user.scanUsage?.monthCount, monthKey).count;
  const simsUsed = resolvePeriod(user.simUsage?.monthKey, user.simUsage?.monthCount, monthKey).count;
  const usageCostCents = Math.round((scansUsed * YOUCAM_COST_PER_SCAN + simsUsed * YOUCAM_COST_PER_SIMULATION) * 100);

  const polar = getPolarClient();
  const orders = await listOrders(polar)({
    external_customer_id: user._id.toString(),
    subscription_id: user.polarSubscriptionId,
    limit: 1,
    sorting: ["-created_at"],
  });
  const order = orders?.items?.[0];
  if (!order) return { error: "No billing order found for this user's subscription." };

  return { order, suggestedAmountCents: Math.max(0, order.net_amount - usageCostCents), scansUsed, simsUsed };
}

/**
 * Admin-only, read-only. Returns the suggested refund amount for a user
 * without touching Polar's refund API — the admin UI shows this and lets the
 * admin confirm (optionally overriding the amount) before adminIssueRefund
 * actually issues anything.
 * @param {string} userId
 */
export async function previewRefund(userId) {
  try {
    const session = await verifyAdminOwner();
    if (!session) return { success: false, error: "Please sign in again to continue." };

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return { success: false, error: "Invalid user ID" };
    }

    await connectDb();
    const user = await User.findById(userId);
    if (!user) return { success: false, error: "User not found." };
    if (!user.polarSubscriptionId) {
      return { success: false, error: "This user has no subscription on file to refund against." };
    }

    const result = await computeSuggestedRefund(user);
    if (result.error) return { success: false, error: result.error };

    return { success: true, suggestedAmountCents: result.suggestedAmountCents, scansUsed: result.scansUsed, simsUsed: result.simsUsed };
  } catch (err) {
    Sentry.captureException(err, { tags: { scope: "preview-refund" } });
    return { success: false, error: "Failed to compute refund preview." };
  }
}

/**
 * Admin-only. Issues a refund via Polar for the amount the admin confirmed
 * (defaults to the computed suggestion from previewRefund if omitted). Never
 * triggered automatically; cancellation itself carries no refund (confirmed
 * product policy) — this is only for a manual, admin-confirmed case.
 * @param {string} userId
 * @param {{ reason?: string, amountCents?: number }} [options]
 */
export async function adminIssueRefund(userId, options = {}) {
  try {
    const session = await verifyAdminOwner();
    if (!session) return { success: false, error: "Please sign in again to continue." };

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return { success: false, error: "Invalid user ID" };
    }

    await connectDb();
    const user = await User.findById(userId);
    if (!user) return { success: false, error: "User not found." };
    if (!user.polarSubscriptionId) {
      return { success: false, error: "This user has no subscription on file to refund against." };
    }

    const result = await computeSuggestedRefund(user);
    if (result.error) return { success: false, error: result.error };

    const amountCents = Number.isFinite(options.amountCents) ? Math.round(options.amountCents) : result.suggestedAmountCents;
    if (amountCents <= 0) {
      return {
        success: false,
        error: "Computed refund is zero or negative — this period's usage already covers what they paid.",
        suggestedAmountCents: result.suggestedAmountCents,
        scansUsed: result.scansUsed,
        simsUsed: result.simsUsed,
      };
    }

    const polar = getPolarClient();
    const refund = await createRefunds(polar)({
      order_id: result.order.id,
      reason: options.reason || "customer_request",
      amount: amountCents,
    });

    return { success: true, refundId: refund.id, amountCents, suggestedAmountCents: result.suggestedAmountCents, scansUsed: result.scansUsed, simsUsed: result.simsUsed };
  } catch (err) {
    Sentry.captureException(err, { tags: { scope: "admin-issue-refund" } });
    return { success: false, error: "Failed to issue refund." };
  }
}

/**
 * Admin-only, read-only. Lists a user's one-time credit purchases (fixed
 * packs or a custom amount) that still have something left to refund
 * (Polar's `refundable_amount` already accounts for any prior partial
 * refund). Subscription orders are excluded — those go through
 * previewRefund/adminIssueRefund instead.
 * @param {string} userId
 */
export async function listCreditOrders(userId) {
  try {
    const session = await verifyAdminOwner();
    if (!session) return { success: false, error: "Please sign in again to continue." };

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return { success: false, error: "Invalid user ID" };
    }

    await connectDb();
    const user = await User.findById(userId);
    if (!user) return { success: false, error: "User not found." };

    const polar = getPolarClient();
    const orders = await listOrders(polar)({
      external_customer_id: user._id.toString(),
      limit: 20,
      sorting: ["-created_at"],
    });

    const candidates = orders?.items || [];
    const grants = await Promise.all(candidates.map((order) => resolveCreditGrant(order)));
    const creditOrders = candidates
      .map((order, i) => ({ order, grant: grants[i] }))
      .filter(({ order, grant }) => grant && grant.credits > 0 && order.refundable_amount > 0)
      .map(({ order, grant }) => ({
        orderId: order.id,
        credits: grant.credits,
        refundableAmountCents: order.refundable_amount,
        createdAt: order.created_at,
      }));

    return { success: true, orders: creditOrders };
  } catch (err) {
    Sentry.captureException(err, { tags: { scope: "list-credit-orders" } });
    return { success: false, error: "Failed to load credit purchases." };
  }
}

/**
 * Admin-only. Refunds a single one-time credit order (fixed pack or custom
 * amount) in full via Polar, then claws back the credits it granted. Credits
 * pool together once granted, so this can't know how many of *this* order's
 * credits are still unspent — it claws back min(order's credits, current
 * balance) as the closest approximation, same spirit as the usage-aware
 * subscription refund above.
 * @param {string} userId
 * @param {string} orderId
 */
export async function adminIssueCreditRefund(userId, orderId) {
  try {
    const session = await verifyAdminOwner();
    if (!session) return { success: false, error: "Please sign in again to continue." };

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return { success: false, error: "Invalid user ID" };
    }
    if (!orderId) return { success: false, error: "Invalid order ID" };

    await connectDb();
    const user = await User.findById(userId);
    if (!user) return { success: false, error: "User not found." };

    const polar = getPolarClient();
    const order = await getOrders(polar)(orderId);
    if (!order || order.customer?.external_id !== user._id.toString()) {
      return { success: false, error: "Order does not belong to this user." };
    }
    const grant = await resolveCreditGrant(order);
    if (!grant || !grant.credits) {
      return { success: false, error: "This order is not a refundable credit purchase." };
    }
    if (!(order.refundable_amount > 0)) {
      return { success: false, error: "This order has already been fully refunded." };
    }

    const refund = await createRefunds(polar)({
      order_id: order.id,
      reason: "customer_request",
      amount: order.refundable_amount,
    });

    const creditsClawedBack = Math.min(grant.credits, user.creditBalance || 0);
    if (creditsClawedBack > 0) {
      await User.updateOne({ _id: user._id }, { $inc: { creditBalance: -creditsClawedBack } });
    }

    return { success: true, refundId: refund.id, amountCents: order.refundable_amount, creditsClawedBack };
  } catch (err) {
    Sentry.captureException(err, { tags: { scope: "admin-issue-credit-refund" } });
    return { success: false, error: "Failed to issue refund." };
  }
}

export async function saveLocation(locationData) {
  try {
    const user = await getDbUser();
    if (!user) return { success: false, error: "Please sign in again to continue." };
    
    let { lat, lng, city, country, countryCode } = locationData || {};

    if (lat && lng && (!city || !country)) {
      try {
        const res = await fetch(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (res.ok) {
          const data = await res.json();
          if (!city) city = data.city || data.locality || data.principalSubdivision || "Unknown Location";
          if (!country) country = data.countryName || null;
          if (!countryCode) countryCode = data.countryCode || null;
        }
      } catch {
        // Reverse geocoding is best-effort
      }
    } else if (city && (!lat || !lng || !country)) {
      try {
        const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`, {
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.results && data.results.length > 0) {
            lat = lat || data.results[0].latitude;
            lng = lng || data.results[0].longitude;
            city = data.results[0].name;
            country = country || data.results[0].country || null;
            countryCode = countryCode || data.results[0].country_code || null;
          } else if (!lat || !lng) {
            return { success: false, error: "City not found. Please try another city." };
          }
        } else if (!lat || !lng) {
          return { success: false, error: "Geocoding service unavailable." };
        }
      } catch {
        // Forward geocoding failed
        if (!lat || !lng) {
          return { success: false, error: "Error connecting to geocoding service." };
        }
      }
    }

    if (!lat || !lng) {
      return { success: false, error: "Could not determine location coordinates." };
    }

    const updatedLocation = { lat, lng, city, country, countryCode };
    await User.findByIdAndUpdate(user._id, { location: updatedLocation });
    return { success: true, location: updatedLocation };
  } catch {
    return { success: false, error: "Something went wrong on our end. Please try again shortly." };
  }
}

export async function getUserProfile() {
  try {
    const user = await getDbUser();
    if (!user) return null;
    return {
      displayName: user.displayName || "",
      email: user.email || "",
      photoURL: user.photoURL || "",
      location: user.location ? {
        city: user.location.city || null,
        country: user.location.country || null,
        countryCode: user.location.countryCode || null,
        lat: user.location.lat || null,
        lng: user.location.lng || null,
      } : null,
      tier: user.tier || "free",
      effectiveTier: effectiveTier(user),
      hackathonAccess: ALL_PREMIUM,
      isSubscribed: Boolean(user.isSubscribed),
      creditBalance: user.creditBalance || 0,
      skinType: user.skinType || null,
      // False for accounts made before the skin questionnaire: they are asked to update it.
      hasSkinProfile: Boolean(user.skinProfile?.concerns?.length),
      optInComparison: user.optInComparison || false,
      photoPrivacy: user.photoPrivacy || "store",
      // Reported as verified while confirmation emails are switched off, so no
      // "please confirm your email" prompt shows.
      emailVerified: EMAIL_VERIFICATION_ENABLED ? Boolean(user.emailVerified) : true,
    };
  } catch {
    return null;
  }
}

/**
 * Current answers for the "update my skin profile" form. Accounts made before
 * the questionnaire are prefilled from what they did tell us (birth date, sex,
 * skin type, goals) and ask for the rest.
 */
export async function getSkinProfileForEdit() {
  try {
    const user = await getDbUser();
    if (!user) return { success: false, error: "Please sign in again to continue." };
    const sp = user.skinProfile ?? {};
    const concerns = Array.isArray(sp.concerns) && sp.concerns.length
      ? sp.concerns.map((c) => ({ key: c.key, rating: c.rating }))
      : [];
    return {
      success: true,
      hasProfile: concerns.length > 0,
      initial: {
        birthDate: user.birthDate ? new Date(user.birthDate).toISOString().slice(0, 10) : "",
        sex: user.sex || "",
        skinType: user.skinType || "",
        sensitivity: sp.sensitivity || "",
        phototype: sp.phototype || 0,
        concerns: concerns.map((c) => c.key),
        ratings: Object.fromEntries(concerns.map((c) => [c.key, c.rating])),
        currentProducts: Array.isArray(sp.currentProducts) ? [...sp.currentProducts] : [],
        sleep: sp.sleep || "",
        outdoor: sp.outdoor || "",
        smoker: typeof sp.smoker === "boolean" ? sp.smoker : null,
        stress: sp.stress || "",
        pregnancy: sp.pregnancy || "",
        routineTime: sp.routineTime || "",
        planMonths: sp.planMonths || 0,
        primaryChallenge: sp.primaryChallenge || "",
        age: user.birthDate ? calculateAge(user.birthDate) || sp.ageYears || 0 : sp.ageYears || 0,
        countryCode: user.location?.countryCode || "",
      },
      profileVersion: user.profileVersion ?? 1,
    };
  } catch {
    return { success: false, error: "We couldn't load your answers. Please try again." };
  }
}

/**
 * Saves new questionnaire answers. Same validation as onboarding. It does not
 * touch the current plan: the caller then offers to rebuild it.
 */
export async function updateSkinProfile(data) {
  try {
    const user = await getDbUser();
    if (!user) return { success: false, error: "Please sign in again to continue." };

    const validation = validateOnboarding(data);
    if (!validation.isValid || !validation.sanitized.skinProfile) {
      return { success: false, error: validation.error || "Please check your answers." };
    }
    const { birthDate, sex, skinType, goals, customGoal, skinProfile, countryCode, profileVersion } = validation.sanitized;
    // Keep an earlier length choice if this form did not send one.
    const planMonths = skinProfile.planMonths ?? user.skinProfile?.planMonths;
    // Same for the optional goal-first answers.
    const primaryChallenge = skinProfile.primaryChallenge ?? user.skinProfile?.primaryChallenge;
    const ageYears = skinProfile.ageYears ?? user.skinProfile?.ageYears;
    const updated = await User.findByIdAndUpdate(user._id, { birthDate, sex, skinType, goals, customGoal, skinProfile: sealSkinProfile({ ...skinProfile, planMonths, primaryChallenge, ageYears, refreshedAt: new Date() }), recommendationsLockedUntil: null, ...(profileVersion ? { profileVersion } : {}), ...(countryCode ? countryFields(countryCode) : {}) }, { new: true });
    // A different country makes the saved city and coordinates wrong, so they go.
    if (countryCode && user.location?.countryCode && user.location.countryCode !== countryCode) {
      await User.updateOne({ _id: user._id }, { $unset: { 'location.lat': 1, 'location.lng': 1, 'location.city': 1 } }).catch(() => {});
    }
    // Safety first: a step the new answers rule out stops now, whatever they
    // choose to do with the rest of the plan.
    // A new length applies to the running plan too (never below the month they are in).
    if (skinProfile.planMonths) await setPlanMonths(updated, skinProfile.planMonths).catch(() => {});
    const stopped = await sweepPlanSafety(updated, normalizeTimezone(updated.timezone)).catch((err) => {
      Sentry.captureException(err, { tags: { scope: "profile-safety-sweep" } });
      return 0;
    });
    revalidatePath("/profile");
    revalidatePath("/dashboard");
    revalidatePath("/routine");
    return { success: true, stopped };
  } catch (err) {
    Sentry.captureException(err, { tags: { scope: "update-skin-profile" } });
    return { success: false, error: "Something went wrong, please try again." };
  }
}

export async function updateUserSettings(settings) {
  try {
    const user = await getDbUser();
    if (!user) return { success: false, error: "Please sign in again to continue." };

    const validation = validateUserSettings(settings);
    if (!validation.isValid) {
      return { success: false, error: validation.error || "Failed to update settings." };
    }

    if (Object.keys(validation.sanitized).length > 0) {
      await User.findByIdAndUpdate(user._id, validation.sanitized);
    }
    return { success: true };
  } catch {
    return { success: false, error: "Failed to update settings. Please try again." };
  }
}

export async function updateUserTier(tier) {
  try {
    const user = await getDbUser();
    if (!user) return { success: false, error: "Please sign in again to continue." };

    if (!ALLOWED_USER_TIERS.includes(tier)) return { success: false, error: "That plan isn't available." };

    // In production, direct client-side upgrading can be locked down
    const demoMode = process.env.ENABLE_DEMO_TIER_SWITCHING === "true";
    if (!demoMode && tier !== TIERS.FREE) {
      return { 
        success: false, 
        error: "Direct tier switching is disabled. Subscriptions must be processed via the checkout portal." 
      };
    }

    const updates = manualTierFields(tier);

    await User.findByIdAndUpdate(user._id, updates);
    return { success: true };
  } catch {
    return { success: false, error: "Failed to update tier" };
  }
}

export async function adminAddExtraScans(userId, amount = 1) {
  try {
    const session = await verifyAdminOwner();
    if (!session) return { success: false, error: "Please sign in again to continue." };

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return { success: false, error: "Invalid user ID" };
    }

    const delta = Number(amount);
    if (!Number.isInteger(delta) || Math.abs(delta) > 1000) {
      return { success: false, error: "Invalid amount" };
    }

    const updated = await User.findByIdAndUpdate(
      userId,
      { $inc: { extraScans: delta } },
      { new: true }
    ).select("extraScans");
    if (!updated) return { success: false, error: "We couldn't find your account. Try signing in again." };

    return { success: true, extraScans: updated.extraScans };
  } catch {
    return { success: false, error: "Failed to add extra scans" };
  }
}

// Matches the legacy, pre-authenticated public delivery type. Not a /g regex, so Mongoose
// can use it directly as a query value and repeated .test() calls are safe.
const LEGACY_UPLOAD_URL = /\/image\/upload\//;
const SIMULATION_IMAGE_FIELDS = ["scenarioA", "scenarioB", "resultA", "resultB"];
const legacySimulationFilter = {
  $or: SIMULATION_IMAGE_FIELDS.map((field) => ({ [`${field}.imageUrl`]: LEGACY_UPLOAD_URL })),
};

async function renamePublicIdToAuthenticated(publicId) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signedParams = `from_public_id=${publicId}&timestamp=${timestamp}&to_public_id=${publicId}&to_type=authenticated&type=upload`;
  const signature = signCloudinaryParams(signedParams);

  const form = new FormData();
  form.append("api_key", process.env.CLOUDINARY_API_KEY);
  form.append("from_public_id", publicId);
  form.append("timestamp", timestamp);
  form.append("to_public_id", publicId);
  form.append("to_type", "authenticated");
  form.append("type", "upload");
  form.append("signature", signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/rename`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(CLOUDINARY_TIMEOUT_MS),
  });
  const body = await res.json().catch(() => null);
  return res.ok && body?.public_id === publicId;
}

/**
 * One-time migration: selfies/simulation images uploaded
 * before that fix are Cloudinary's public `upload` type. This flips an
 * already-uploaded asset to `authenticated` in place via Cloudinary's rename
 * API (no re-upload of image bytes), then updates the stored URL so this
 * app's own signing/display code treats it as private going forward.
 *
 * Idempotent and resumable: each call only selects documents still containing
 * "/image/upload/", so repeated dryRun:false calls process the next batch
 * until nothing is left. Always run dryRun:true first to see the counts.
 */
export async function migrateImagesToAuthenticated({ dryRun = true, limit = 25 } = {}) {
  const session = await verifyAdminOwner();
  if (!session) return { success: false, error: "Please sign in again to continue." };

  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
  await connectDb();

  if (dryRun) {
    const [selfiesInBatch, simulationsInBatch, remainingSelfies, remainingSimulations] = await Promise.all([
      Selfie.countDocuments({ imageUrl: LEGACY_UPLOAD_URL }).limit(safeLimit),
      Simulation.countDocuments(legacySimulationFilter).limit(safeLimit),
      Selfie.countDocuments({ imageUrl: LEGACY_UPLOAD_URL }),
      Simulation.countDocuments(legacySimulationFilter),
    ]);
    return { success: true, dryRun: true, selfiesInBatch, simulationsInBatch, remainingSelfies, remainingSimulations };
  }

  const [selfies, simulations] = await Promise.all([
    Selfie.find({ imageUrl: LEGACY_UPLOAD_URL }).select("imageUrl").limit(safeLimit).lean(),
    Simulation.find(legacySimulationFilter).select(SIMULATION_IMAGE_FIELDS.join(" ")).limit(safeLimit).lean(),
  ]);

  let migrated = 0;
  let failed = 0;

  for (const selfie of selfies) {
    const publicId = getCloudinaryPublicId(selfie.imageUrl);
    if (!publicId) { failed++; continue; }
    try {
      if (!(await renamePublicIdToAuthenticated(publicId))) { failed++; continue; }
      await Selfie.updateOne(
        { _id: selfie._id },
        { $set: { imageUrl: selfie.imageUrl.replace(LEGACY_UPLOAD_URL, "/image/authenticated/") } }
      );
      migrated++;
    } catch {
      failed++;
    }
  }

  for (const sim of simulations) {
    const update = {};
    for (const field of SIMULATION_IMAGE_FIELDS) {
      const obj = sim[field];
      if (!obj?.imageUrl || !LEGACY_UPLOAD_URL.test(obj.imageUrl)) continue;
      const publicId = getCloudinaryPublicId(obj.imageUrl);
      if (!publicId) { failed++; continue; }
      try {
        if (!(await renamePublicIdToAuthenticated(publicId))) { failed++; continue; }
        update[field] = { ...obj, imageUrl: obj.imageUrl.replace(LEGACY_UPLOAD_URL, "/image/authenticated/") };
        migrated++;
      } catch {
        failed++;
      }
    }
    if (Object.keys(update).length > 0) {
      await Simulation.updateOne({ _id: sim._id }, { $set: update });
    }
  }

  const [remainingSelfies, remainingSimulations] = await Promise.all([
    Selfie.countDocuments({ imageUrl: LEGACY_UPLOAD_URL }),
    Simulation.countDocuments(legacySimulationFilter),
  ]);

  return { success: true, dryRun: false, migrated, failed, remainingSelfies, remainingSimulations };
}

export async function saveRoutineSkip(time, step, timezone = "UTC") {
  timezone = normalizeTimezone(timezone);
  if (time !== "am" && time !== "pm") return { success: false };
  if (typeof step !== "string" || !/^s\d{1,4}$/.test(step)) return { success: false };
  try {
    const user = await getDbUser();
    const planRoutine = await getTodayRoutineKeys(user._id, timezone);
    if (!planRoutine || !planRoutine[time].includes(step)) return { success: false, error: "Unknown routine step." };
    const field = time === "am" ? "amSkipped" : "pmSkipped";
    await RoutineLog.findOneAndUpdate(
      { userId: user._id, date: { $gte: getLocalDayStart(timezone) } },
      { $setOnInsert: { userId: user._id, date: new Date() }, $addToSet: { [field]: step } },
      { upsert: true }
    );
    return { success: true };
  } catch (err) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    Sentry.captureException(err, { tags: { scope: "routine-skip" } });
    return { success: false };
  }
}

export async function saveMirrorCheck(rating, timezone = "UTC") {
  timezone = normalizeTimezone(timezone);
  const value = Number(rating);
  if (!Number.isInteger(value) || value < 1 || value > 5) return { success: false };
  try {
    const user = await getDbUser();
    await RoutineLog.findOneAndUpdate(
      { userId: user._id, date: { $gte: getLocalDayStart(timezone) } },
      { $setOnInsert: { userId: user._id, date: new Date() }, $set: { mirror: value } },
      { upsert: true }
    );
    await recordCareDay(user, timezone).catch(() => {});
    revalidatePath("/dashboard");
    revalidatePath("/progress");
    return { success: true };
  } catch (err) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    Sentry.captureException(err, { tags: { scope: "mirror-check" } });
    return { success: false };
  }
}

export async function saveRoutineCompletion(time, step, isCompleted, timezone = "UTC") {
  timezone = normalizeTimezone(timezone);
  if (time !== "am" && time !== "pm") return { success: false };
  if (typeof step !== "string" || step.length === 0 || step.length > 200) return { success: false };

  try {
    const user = await getDbUser();
    if (!user) return { success: false };
    await syncUserTimezone(user, timezone);

    // Whitelist against the routine actually recommended to this user, rather
    // than trusting a client-supplied string verbatim — also
    // what bounds amCompleted/pmCompleted to a handful of real entries. With a
    // plan the keys are today's step ids; otherwise the latest scan's text.
    const planRoutine = await getTodayRoutineKeys(user._id, timezone);
    let amRoutine;
    let pmRoutine;
    if (planRoutine) {
      amRoutine = planRoutine.am;
      pmRoutine = planRoutine.pm;
    } else {
      const latestSelfie = await Selfie.findOne({ userId: user._id, isAnalyzed: true })
        .sort({ takenAt: -1 })
        .select("amRoutine pmRoutine")
        .lean();
      amRoutine = Array.isArray(latestSelfie?.amRoutine) ? latestSelfie.amRoutine : [];
      pmRoutine = Array.isArray(latestSelfie?.pmRoutine) ? latestSelfie.pmRoutine : [];
    }
    const routineSteps = time === "am" ? amRoutine : pmRoutine;
    if (!routineSteps.includes(step)) {
      return { success: false, error: "Unknown routine step." };
    }

    const todayStart = getLocalDayStart(timezone);
    const field = time === "am" ? "amCompleted" : "pmCompleted";

    // findOneAndUpdate(upsert) is one atomic operation — a plain findOne then
    // conditional create() raced two concurrent toggles into creating two
    // RoutineLog documents for the same day.
    const log = await RoutineLog.findOneAndUpdate(
      { userId: user._id, date: { $gte: todayStart } },
      {
        $setOnInsert: { userId: user._id, date: new Date() },
        [isCompleted ? "$addToSet" : "$pull"]: { [field]: step },
      },
      { upsert: true, new: true }
    );

    // "All done", not "started" — the achievement is Routine Master, not
    // Routine Starter (this used to fire once either list
    // had a single entry).
    const amAllDone = amRoutine.length > 0 && amRoutine.every((s) => log.amCompleted.includes(s));
    const pmAllDone = pmRoutine.length > 0 && pmRoutine.every((s) => log.pmCompleted.includes(s));
    if (amAllDone && pmAllDone) {
      await User.findByIdAndUpdate(user._id, {
        $addToSet: { badges: "routine_master" }
      }).catch(() => {});
    }

    // The very first tick ever earns "Plan started" on the spot, so the app can
    // answer it with an instant win instead of waiting for the next dashboard load.
    const firstTick = Boolean(isCompleted) && !(user.routineDays > 0) && !(user.badges || []).includes("plan_started");
    if (firstTick) await User.updateOne({ _id: user._id }, { $addToSet: { badges: "plan_started" } }).catch(() => {});

    if (isCompleted) await recordCareDay(user, timezone).catch(() => {});

    // Today shows these steps and the streak; drop its cached copy so it is fresh on arrival.
    revalidatePath("/dashboard");

    return { success: true, ...(firstTick ? { firstTick: true } : {}) };
  } catch (err) {
    return { success: false };
  }
}

/** Ticks (or un-ticks) today's facial workout. It is not a routine step, so it has its own flag. */
export async function saveWorkoutCompletion(isCompleted, timezone = "UTC") {
  timezone = normalizeTimezone(timezone);
  try {
    const user = await getDbUser();
    if (!user) return { success: false };
    await syncUserTimezone(user, timezone);
    await RoutineLog.findOneAndUpdate(
      { userId: user._id, date: { $gte: getLocalDayStart(timezone) } },
      { $setOnInsert: { userId: user._id, date: new Date() }, $set: { workoutDone: Boolean(isCompleted) } },
      { upsert: true }
    );
    if (isCompleted) await recordCareDay(user, timezone).catch(() => {});
    revalidatePath("/dashboard");
    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function optInComparison(optIn) {
  try {
    const user = await getDbUser();
    if (!user) return { success: false };
    await User.findByIdAndUpdate(user._id, { optInComparison: optIn });
    return { success: true };
  } catch (err) {
    return { success: false };
  }
}

/**
 * Report status for nav badges and the dashboard prompt: ready when a plan
 * check-in has been completed without a report. Never redirects (it runs in the
 * background from client components), so it returns null when there is no
 * signed-in, onboarded user.
 */
export async function getReportStatus() {
  try {
    await connectDb();
    const decoded = await getAuthenticatedUser().catch(() => null);
    if (!decoded) return null;
    const user = await findSessionUserCached(decoded.uid, decoded.email, decoded.sv);
    if (!user?.onboardingComplete) return null;
    return await getUserReportStatus(user._id);
  } catch {
    return null;
  }
}

/**
 * Small snapshot the on-screen companion uses to decide what to say (first
 * scan guidance, "no scan today", unfinished routine steps...). Cheap on
 * purpose: counts and lengths only. Never redirects — null when signed out.
 */
export async function getCompanionState() {
  try {
    await connectDb();
    const decoded = await getAuthenticatedUser().catch(() => null);
    if (!decoded) return null;
    const user = await findSessionUser(decoded);
    if (!user?.onboardingComplete) return null;

    const tz = normalizeTimezone(user.timezone);
    const todayStart = getLocalDayStart(tz);

    const [scanCount, latest, latestAnalyzed, todayLog, planRoutine] = await Promise.all([
      Selfie.countDocuments({ userId: user._id }),
      Selfie.findOne({ userId: user._id }).sort({ takenAt: -1 }).select("takenAt").lean(),
      Selfie.findOne({ userId: user._id, isAnalyzed: true }).sort({ takenAt: -1 }).select("amRoutine pmRoutine").lean(),
      RoutineLog.findOne({ userId: user._id, date: { $gte: todayStart } }).select("amCompleted pmCompleted").lean(),
      getTodayRoutineKeys(user._id, tz),
    ]);

    const amTotal = planRoutine ? planRoutine.am.length : latestAnalyzed?.amRoutine?.length || 0;
    const pmTotal = planRoutine ? planRoutine.pm.length : latestAnalyzed?.pmRoutine?.length || 0;
    const planView = planRoutine ? toPlanView(planRoutine.plan, getLocalDayKey(tz)) : null;
    return {
      hasPlan: Boolean(planView),
      hasProfile: Boolean(user.skinProfile?.concerns?.length),
      checkInDue: Boolean(planView?.nextCheckIn?.isDue),
      // Walkthroughs already finished or declined, remembered per account (not per browser).
      seenTours: Array.isArray(user.seenTours) ? [...user.seenTours] : [],
      firstName: (user.displayName || "").trim().split(/\s+/)[0] || "",
      scanCount,
      scannedToday: Boolean(latest?.takenAt && new Date(latest.takenAt) >= todayStart),
      // A ticked routine step keeps the streak alive too, so it counts as
      // "showed up today" for the streak nudge.
      activeToday:
        Boolean(latest?.takenAt && new Date(latest.takenAt) >= todayStart) ||
        (todayLog?.amCompleted?.length || 0) + (todayLog?.pmCompleted?.length || 0) > 0,
      streak: computeDisplayStreak(user, tz),
      longestStreak: user.longestStreak || 0,
      am: { done: Math.min(amTotal, todayLog?.amCompleted?.length || 0), total: amTotal },
      pm: { done: Math.min(pmTotal, todayLog?.pmCompleted?.length || 0), total: pmTotal },
    };
  } catch {
    return null;
  }
}

export async function generateReport(prevState, formData) {
  try {
    const user = await getDbUser();
    if (!user) return { success: false, error: "Please sign in again to continue." };

    const { plans, reports } = await loadReportInputs(user._id);
    const pending = findPendingReport(plans, reports);
    if (!pending) {
      return {
        success: false,
        error: "Your next report unlocks when you complete your next plan check-in. Check your plan for the date.",
      };
    }
    const { plan, checkIn, prevCheckIn } = pending;

    const takenAt = checkIn.completedAt ? new Date(checkIn.completedAt) : new Date();
    const dateLabel = takenAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    const content = buildCheckInReport(plan, checkIn, prevCheckIn, { dateLabel });
    const scanCount = await Selfie.countDocuments({ userId: user._id, isAnalyzed: true, takenAt: { $gte: plan.startedAt, $lte: takenAt } });

    let reportDoc;
    try {
      reportDoc = await Report.create({
        userId: user._id,
        type: "checkin",
        planId: plan._id,
        checkInDay: checkIn.day,
        ...content,
        scanCount,
        aiGenerated: false,
      });
    } catch (err) {
      // A double tap: the unique index already holds this check-in's report.
      if (err?.code === 11000) return { success: true, message: "Your report is ready." };
      throw err;
    }

    // Only clear the "ready" flag once no other check-in is waiting.
    const remaining = findPendingReport(plans, [...reports, { planId: plan._id, checkInDay: checkIn.day }]);
    if (!remaining) await User.updateOne({ _id: user._id }, { $set: { reportReadyAt: null } });

    revalidatePath("/reports");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: "Report generated successfully!",
      report: {
        id: reportDoc._id.toString(),
        type: reportDoc.type,
        title: reportDoc.title,
        date: reportDoc.createdAt,
        summary: reportDoc.summary,
        highlights: reportDoc.highlights,
        compliments: reportDoc.compliments,
        aiGenerated: reportDoc.aiGenerated,
      },
    };
  } catch (err) {
    Sentry.captureException(err, { tags: { scope: "generate-report" } });
    return { success: false, error: "Failed to generate report. Please try again." };
  }
}

export async function getUserReports() {
  const user = await getDbUser();
  const reports = await Report.find({ userId: user._id }).sort({ createdAt: -1 }).limit(20).lean();
  return reports.map((r) => ({
    id: r._id.toString(),
    type: r.type,
    title: r.title,
    date: r.createdAt,
    summary: r.summary,
    highlights: r.highlights || [],
    compliments: r.compliments || [],
    aiGenerated: r.aiGenerated,
    scanCount: r.scanCount ?? null,
    averageScore: r.averageScore ?? null,
    trend: r.trend || null,
    trendValue: r.trendValue ?? null,
  }));
}

const BOARD_TTL_MS = 5 * 60 * 1000;
const BOARD_MAX_KEYS = 200;
const boardCache = new Map();

async function activeDaysByUser(ids, monthStart) {
  const [scanDays, routineDays] = await Promise.all([
    Selfie.aggregate([
      { $match: { userId: { $in: ids }, takenAt: { $gte: monthStart } } },
      { $group: { _id: { userId: "$userId", day: { $dateToString: { format: "%Y-%m-%d", date: "$takenAt" } } } } },
    ]),
    RoutineLog.aggregate([
      { $match: { userId: { $in: ids }, date: { $gte: monthStart } } },
      {
        $match: {
          $expr: {
            $gt: [
              { $add: [{ $size: { $ifNull: ["$amCompleted", []] } }, { $size: { $ifNull: ["$pmCompleted", []] } }] },
              0,
            ],
          },
        },
      },
      { $group: { _id: { userId: "$userId", day: { $dateToString: { format: "%Y-%m-%d", date: "$date" } } } } },
    ]),
  ]);
  const days = new Map();
  for (const row of [...scanDays, ...routineDays]) {
    const id = row._id.userId.toString();
    if (!days.has(id)) days.set(id, new Set());
    days.get(id).add(row._id.day);
  }
  return days;
}

async function leaderboardBoard(userFilter, monthStart) {
  const key = JSON.stringify(userFilter, (k, v) => (v instanceof RegExp ? v.toString() : v)) + monthStart.toISOString();
  const hit = boardCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const users = await User.find({ $and: [userFilter, { optInComparison: true }] })
    .select('_id displayName photoURL location currentStreak optInComparison')
    .limit(5000)
    .lean();
  const days = users.length ? await activeDaysByUser(users.map((u) => u._id), monthStart) : new Map();
  const value = { users, days: [...days] };
  if (boardCache.size >= BOARD_MAX_KEYS) boardCache.delete(boardCache.keys().next().value);
  boardCache.set(key, { value, expires: Date.now() + BOARD_TTL_MS });
  return value;
}

export async function getLeaderboard(scope = 'city') {
  try {
    const dbResult = await getDbUserOrStatus();
    if (dbResult.redirectTo) return { success: false, error: "Please sign in again to continue.", redirectTo: dbResult.redirectTo };
    const user = dbResult.user;

    const rawCity = user.location?.city || "";
    const rawCountry = user.location?.country || "";

    // Extract clean primary city name (e.g. "Karachi, Sindh" -> "Karachi")
    const cleanUserCity = rawCity ? rawCity.split(',')[0].trim() : "";
    let cleanUserCountry = rawCountry ? rawCountry.trim() : "";

    // If country is missing from location.country, see if city string contains a recognizable country
    if (!cleanUserCountry && rawCity) {
      const parts = rawCity.split(',').map(p => p.trim());
      if (parts.length >= 2) {
        cleanUserCountry = parts[parts.length - 1];
      }
    }

    // Check if city/country scope requested but user has not set location
    if (scope === 'city' && !cleanUserCity) {
      return {
        success: true,
        scope: 'city',
        needsLocation: true,
        activeScopeLabel: 'Your City',
        userCount: 0,
        entries: [],
        myRank: null
      };
    }

    if (scope === 'country' && !cleanUserCountry && !cleanUserCity) {
      return {
        success: true,
        scope: 'country',
        needsLocation: true,
        activeScopeLabel: 'Your Country',
        userCount: 0,
        entries: [],
        myRank: null
      };
    }

    // Build location match query
    let userFilter = {};

    if (scope === 'city') {
      const escapedCity = cleanUserCity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      userFilter = {
        'location.city': { $regex: new RegExp(`^${escapedCity}(,|$)`, 'i') }
      };
    } else if (scope === 'country') {
      const countryTarget = cleanUserCountry || cleanUserCity;
      const escapedCountry = countryTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const userCountryCode = user.location?.countryCode || "";
      userFilter = {
        $or: [
          { 'location.country': { $regex: new RegExp(`^${escapedCountry}$`, 'i') } },
          { 'location.city': { $regex: new RegExp(`^${escapedCountry}$`, 'i') } },
          // location.country is sometimes missing even when the city was
          // resolved (e.g. the location prompt only returned a city/coords).
          // Those users still have a reliable countryCode from geocoding, so
          // match on that too — otherwise they silently never appear in the
          // country scope even though location.city plainly puts them there.
          ...(userCountryCode ? [{ 'location.countryCode': userCountryCode }] : [])
        ]
      };
    } else {
      // International / Global: all users
      userFilter = {};
    }

    // Find users who opted in to comparison (or self, so current user can see their own rank)
    // $and, not a spread: the country scope's filter is itself an $or, and a
    // second $or key would silently replace it (returning every country).
    // Candidates are ranked by days active below, so this limit must be a DoS
    // safety valve only, never a pre-sort cutoff.
    const { monthStart, daysInMonth } = getLocalMonthStart(normalizeTimezone(user.timezone));
    const board = await leaderboardBoard(userFilter, monthStart);
    const selfIncluded = board.users.some((u) => String(u._id) === String(user._id));
    const matchingUsers = selfIncluded
      ? board.users
      : [...board.users, { _id: user._id, displayName: user.displayName, photoURL: user.photoURL, location: user.location, currentStreak: user.currentStreak, optInComparison: user.optInComparison }];
    const daysByUser = new Map(board.days);
    if (!selfIncluded) {
      const own = await activeDaysByUser([user._id], monthStart);
      for (const [id, days] of own) daysByUser.set(id, days);
    }

    if (!matchingUsers.length) {
      return {
        success: true,
        scope,
        activeScopeLabel: scope === 'city' ? cleanUserCity : scope === 'country' ? (cleanUserCountry || cleanUserCity) : 'Worldwide',
        userCount: 0,
        entries: [],
        myRank: null
      };
    }

    const ranked = [];
    matchingUsers.forEach(u => {
      const id = u._id.toString();
      const isMe = id === user._id.toString();
      // If it's self, only show if user has optInComparison enabled
      if (!isMe && !u.optInComparison) return;
      const daysActive = daysByUser.get(id)?.size || 0;
      if (daysActive === 0) return;

      ranked.push({
        userId: id,
        isMe,
        displayName: u.displayName || "Wellness Seeker",
        photoURL: u.photoURL || null,
        city: u.location?.city ? u.location.city.split(',')[0].trim() : "",
        country: u.location?.country || "",
        streak: u.currentStreak || 0,
        daysActive,
        daysInMonth,
      });
    });

    // Most days active first, then longer streak. Members on the same number
    // of days share a rank, so a one-day difference of streak never reads as
    // a gap in effort.
    ranked.sort((a, b) => b.daysActive - a.daysActive || b.streak - a.streak);
    const rankedEntries = ranked.map((item) => ({
      ...item,
      rank: ranked.findIndex((r) => r.daysActive === item.daysActive) + 1,
    }));

    const myEntry = user.optInComparison ? rankedEntries.find(e => e.isMe) : null;
    const myRank = myEntry ? myEntry.rank : null;

    let activeScopeLabel = 'Worldwide';
    if (scope === 'city') activeScopeLabel = cleanUserCity || 'City';
    else if (scope === 'country') activeScopeLabel = cleanUserCountry || cleanUserCity || 'Country';

    return {
      success: true,
      scope,
      activeScopeLabel,
      userCount: rankedEntries.length,
      entries: rankedEntries.slice(0, 50),
      daysInMonth,
      myRank
    };
  } catch (err) {
    Sentry.captureException(err, { tags: { scope: "leaderboard" } });
    return { success: false, error: "Failed to fetch leaderboard. Please try again later." };
  }
}

