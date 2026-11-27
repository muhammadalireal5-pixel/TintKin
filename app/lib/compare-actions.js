"use server";

import { redirect } from "next/navigation";
import { getAuthenticatedUser, findSessionUser, SESSION_EXPIRED_PATH } from "@/app/lib/auth-server";
import { connectDb, Selfie } from "./mongoose";
import { signCloudinaryUrl } from "@/lib/utils/cloudinary";

const FIELDS = "takenAt overallScore skinAge scores imageUrl isAnalyzed";

function shape(row) {
  if (!row) return null;
  return {
    _id: String(row._id),
    takenAt: new Date(row.takenAt).toISOString(),
    overallScore: row.overallScore ?? null,
    skinAge: row.skinAge ?? null,
    scores: row.scores ? JSON.parse(JSON.stringify(row.scores)) : null,
    // Only the newest scan keeps its photo unless older ones predate that rule,
    // and users on "delete after analysis" have none at all.
    imageUrl: row.imageUrl ? signCloudinaryUrl(row.imageUrl) : null,
  };
}

/**
 * The user's first and latest analyzed scans, for the before/after view.
 * Never exposes anyone else's data; photos are signed, short-lived URLs.
 */
export async function getComparisonScans() {
  await connectDb();
  const decoded = await getAuthenticatedUser().catch(() => null);
  if (!decoded) redirect("/sign-in");
  const user = await findSessionUser(decoded);
  if (!user) redirect(SESSION_EXPIRED_PATH);

  const filter = { userId: user._id, isAnalyzed: true };
  const [firstRow, latestRow, count] = await Promise.all([
    Selfie.findOne(filter).sort({ takenAt: 1 }).select(FIELDS).lean(),
    Selfie.findOne(filter).sort({ takenAt: -1 }).select(FIELDS).lean(),
    Selfie.countDocuments(filter),
  ]);
  return { count, first: shape(firstRow), latest: shape(latestRow), photosKept: user.photoPrivacy !== "delete" };
}
