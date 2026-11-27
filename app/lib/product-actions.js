"use server";

import { redirect } from "next/navigation";
import * as Sentry from "@sentry/nextjs";
import { getAuthenticatedUser, findSessionUser, SESSION_EXPIRED_PATH } from "@/app/lib/auth-server";
import { connectDb, ProductCheck, User } from "./mongoose";
import { checkRateLimit } from "./rate-limit";
import { findActivePlan } from "./plan";
import { readIngredientLabel } from "./qwen";
import { parseIngredients, checkProduct } from "@/lib/plan/product-check";
import { auditShelf, gateAudit, activeClasses, shelfBadge, SHELF_MAX } from "@/lib/plan/shelf";
import { suggestIngredients, isLikeable, LIKED_MAX } from "@/lib/plan/ingredients";
import { toPlainUser } from "@/lib/plan/engine";
import { getTierProductCheckLimit, getTierShelfAuditDetail } from "@/lib/constants/quotas";
import { effectiveTier } from "./feature-flags";
import { ONBOARDING_PATH } from "@/lib/journey";
import { getLocalMonthStart, normalizeTimezone } from "@/lib/utils/date";

const MAX_IMAGE_CHARS = 3_000_000;
const MIN_INGREDIENTS = 3;

async function getUser() {
  await connectDb();
  const decoded = await getAuthenticatedUser().catch(() => null);
  if (!decoded) redirect("/sign-in");
  const user = await findSessionUser(decoded);
  if (!user) redirect(SESSION_EXPIRED_PATH);
  if (!user.onboardingComplete) redirect(ONBOARDING_PATH);
  return user;
}

async function usage(user) {
  const limit = getTierProductCheckLimit(effectiveTier(user));
  if (limit == null) return { limit: null, used: null, left: null };
  const { monthStart } = getLocalMonthStart(normalizeTimezone(user.timezone));
  const used = await ProductCheck.countDocuments({ userId: user._id, createdAt: { $gte: monthStart } });
  return { limit, used, left: Math.max(0, limit - used) };
}

const view = (doc) => ({
  id: String(doc._id),
  name: doc.name || "",
  source: doc.source,
  ingredientCount: doc.ingredients?.length ?? 0,
  report: doc.report,
  createdAt: new Date(doc.createdAt).toISOString(),
  onShelf: Boolean(doc.onShelf),
  shelfNote: doc.shelfNote || "",
});

const EMPTY_AUDIT = { status: "clear", findings: [], headline: "", locked: 0 };

/**
 * Shelf items are re-checked against the person's current profile and plan, so a
 * product saved before they changed their answers (or before a new ingredient was
 * recognised) is audited on what is true now, not on the old saved report.
 */
async function shelfPayload(user) {
  const rows = await ProductCheck.find({ userId: user._id, onShelf: true }).sort({ shelvedAt: -1 }).limit(SHELF_MAX).lean();
  const plain = toPlainUser(user);
  const plan = rows.length ? await findActivePlan(user._id) : null;
  const fresh = rows.map((row) => ({
    row,
    report: row.ingredients?.length ? checkProduct(row.ingredients, plain, plan?.steps ?? []) : row.report,
  }));
  const audit = gateAudit(
    auditShelf(fresh.map(({ row, report }) => ({
      name: row.name,
      classes: activeClasses(report),
      verdict: report?.verdict,
      fit: report?.fit,
      flagMsg: report?.flags?.[0]?.msg,
    }))),
    getTierShelfAuditDetail(effectiveTier(user)),
  );
  return { shelf: fresh.map(({ row, report }) => ({ ...view({ ...row, report }), badge: shelfBadge(report?.verdict) })), audit };
}

export async function getShelf() {
  try {
    const user = await getUser();
    return { success: true, ...(await shelfPayload(user)) };
  } catch (err) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    Sentry.captureException(err, { tags: { scope: "shelf-list" } });
    return { success: false, shelf: [], audit: EMPTY_AUDIT };
  }
}

/** Ingredients worth looking for (never products), plus the ones the person already liked. */
export async function getIngredientInsights() {
  try {
    const user = await getUser();
    const liked = (user.likedIngredients ?? []).filter(isLikeable);
    return { success: true, suggestions: suggestIngredients(toPlainUser(user)), liked };
  } catch (err) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    Sentry.captureException(err, { tags: { scope: "ingredient-insights" } });
    return { success: false, suggestions: [], liked: [] };
  }
}

export async function toggleLikedIngredientAction({ cls, on } = {}) {
  try {
    const user = await getUser();
    if (!isLikeable(cls) || typeof on !== "boolean") return { success: false, error: "Unknown ingredient." };
    const rate = await checkRateLimit(user._id.toString(), "liked_ingredient", 30, 60000);
    if (!rate.allowed) return { success: false, error: `Slow down a little. Try again in ${rate.retryAfter}s.` };
    const current = (user.likedIngredients ?? []).filter(isLikeable);
    if (on && !current.includes(cls) && current.length >= LIKED_MAX) return { success: false, error: "You have saved the most ingredients you can." };
    const updated = await User.findByIdAndUpdate(
      user._id,
      on ? { $addToSet: { likedIngredients: cls } } : { $pull: { likedIngredients: cls } },
      { new: true },
    ).lean();
    return { success: true, liked: (updated?.likedIngredients ?? []).filter(isLikeable) };
  } catch (err) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    Sentry.captureException(err, { tags: { scope: "liked-ingredient" } });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

async function setShelf(id, on, note) {
  try {
    const user = await getUser();
    if (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id)) return { success: false, error: "Product not found." };
    const rate = await checkRateLimit(user._id.toString(), "shelf_edit", 30, 60000);
    if (!rate.allowed) return { success: false, error: `Slow down a little. Try again in ${rate.retryAfter}s.` };
    if (on) {
      const count = await ProductCheck.countDocuments({ userId: user._id, onShelf: true });
      if (count >= SHELF_MAX) return { success: false, error: `Your shelf is full (${SHELF_MAX}). Remove something first.` };
    }
    const set = on
      ? { onShelf: true, shelvedAt: new Date(), ...(typeof note === "string" ? { shelfNote: note.trim().slice(0, 200) } : {}) }
      : { onShelf: false };
    const doc = await ProductCheck.findOneAndUpdate({ _id: id, userId: user._id }, { $set: set }, { new: true }).lean();
    if (!doc) return { success: false, error: "Product not found." };
    return { success: true, ...(await shelfPayload(user)), check: view(doc) };
  } catch (err) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    Sentry.captureException(err, { tags: { scope: "shelf-edit" } });
    return { success: false, error: "Something went wrong updating your shelf. Please try again." };
  }
}

export async function addToShelfAction({ id, note = "" } = {}) {
  return setShelf(id, true, note);
}

export async function removeFromShelfAction({ id } = {}) {
  return setShelf(id, false);
}

export async function getProductChecks() {
  try {
    const user = await getUser();
    const [rows, quota] = await Promise.all([
      ProductCheck.find({ userId: user._id }).sort({ createdAt: -1 }).limit(8).lean(),
      usage(user),
    ]);
    return { success: true, checks: rows.map(view), quota };
  } catch (err) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    Sentry.captureException(err, { tags: { scope: "product-checks-list" } });
    return { success: false, checks: [], quota: null };
  }
}

export async function checkProductAction({ text = "", image = null, name = "" } = {}) {
  try {
    const user = await getUser();
    const rate = await checkRateLimit(user._id.toString(), "product_check", 6, 60000);
    if (!rate.allowed) return { success: false, error: `Too many checks at once. Please wait ${rate.retryAfter}s.` };

    const quota = await usage(user);
    if (quota.limit != null && quota.left <= 0) {
      return { success: false, error: `You've used your ${quota.limit} free product checks this month. Upgrade for unlimited checks.`, code: "LIMIT", quota };
    }

    let source = "paste";
    let raw = typeof text === "string" ? text.slice(0, 4000) : "";
    let productName = typeof name === "string" ? name.trim().slice(0, 120) : "";
    if (image) {
      if (typeof image !== "string" || image.length > MAX_IMAGE_CHARS) return { success: false, error: "That photo is too large. Try again a little further from the label." };
      source = "photo";
      const read = await readIngredientLabel(image).catch(() => null);
      if (!read) return { success: false, error: "We couldn't read that label right now. Try again, or paste the ingredients instead." };
      raw = read.ingredients;
      productName = productName || read.name;
    }

    const ingredients = parseIngredients(raw);
    if (ingredients.length < MIN_INGREDIENTS) {
      return {
        success: false,
        error: source === "photo"
          ? "We couldn't find an ingredient list in that photo. Get the full list in frame, in good light."
          : "Paste the full ingredient list, separated by commas.",
      };
    }

    const plan = await findActivePlan(user._id);
    const report = checkProduct(ingredients, toPlainUser(user), plan?.steps ?? []);
    const doc = await ProductCheck.create({ userId: user._id, name: productName, source, ingredients, report });
    await User.findByIdAndUpdate(user._id, { $addToSet: { badges: "ingredient_alchemist" } }).catch(() => {});

    return {
      success: true,
      check: view(doc.toObject()),
      quota: quota.limit == null ? quota : { ...quota, used: quota.used + 1, left: Math.max(0, quota.left - 1) },
    };
  } catch (err) {
    if (err?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    Sentry.captureException(err, { tags: { scope: "product-check" } });
    return { success: false, error: "Something went wrong checking that product. Please try again." };
  }
}
