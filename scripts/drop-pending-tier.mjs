/**
 * One-time cleanup after the `pending` tier and the `requestedTier` /
 * `upgradeRequestedAt` fields were removed. Accounts an admin once set to
 * "pending" become "free" (that is what the quota code already treated them
 * as), and the two unused fields are unset. Safe to re-run.
 *
 *   bun --preload ./scripts/shim-server-only.mjs scripts/drop-pending-tier.mjs           # dry run
 *   bun --preload ./scripts/shim-server-only.mjs scripts/drop-pending-tier.mjs --apply   # write
 *
 * Needs the same env as the app (MONGODB_URI etc.).
 */
import { connectDb, User } from "../app/lib/mongoose.js";

const apply = process.argv.includes("--apply");
await connectDb();

// Raw collection access: the schema no longer knows these values or fields.
const pendingTier = { tier: "pending" };
const leftoverFields = { $or: [{ requestedTier: { $exists: true } }, { upgradeRequestedAt: { $exists: true } }] };

const tierCount = await User.collection.countDocuments(pendingTier);
const fieldCount = await User.collection.countDocuments(leftoverFields);
console.log(`${tierCount} account(s) on tier "pending", ${fieldCount} with requestedTier/upgradeRequestedAt.`);

if (apply) {
  const a = await User.collection.updateMany(pendingTier, { $set: { tier: "free", isSubscribed: false, subscriptionStatus: "none" } });
  const b = await User.collection.updateMany(leftoverFields, { $unset: { requestedTier: "", upgradeRequestedAt: "" } });
  console.log(`Updated ${a.modifiedCount} tier(s), cleaned ${b.modifiedCount} document(s).`);
} else {
  console.log("Dry run. Re-run with --apply to write.");
}
process.exit(0);
