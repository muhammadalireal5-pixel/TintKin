import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseEntry, cleanNote, isDayKey, JOURNAL_MAX_CHARS, SKIN_FEELINGS } from "../lib/journal.js";
import {
  generateReferralCode, normalizeReferralCode, referralLink, rewardsLeft,
  REFERRAL_ALPHABET, REFERRAL_CODE_LENGTH, REFERRAL_MAX_REWARDS,
} from "../lib/referral.js";

test("journal needs a note or a feeling", () => {
  assert.equal(parseEntry({}).ok, false);
  assert.equal(parseEntry({ text: "   " }).ok, false);
  assert.deepEqual(parseEntry({ text: " calm day ", feeling: "calm" }), { ok: true, text: "calm day", feeling: "calm" });
  assert.deepEqual(parseEntry({ feeling: "glowing" }), { ok: true, text: "", feeling: "glowing" });
  assert.equal(parseEntry({ text: "hi", feeling: "" }).feeling, null);
});

test("journal rejects unknown feelings and caps length", () => {
  assert.equal(parseEntry({ text: "x", feeling: "angry" }).ok, false);
  assert.equal(cleanNote("a".repeat(JOURNAL_MAX_CHARS + 50)).length, JOURNAL_MAX_CHARS);
  assert.equal(cleanNote("a\u0000b\u0007c"), "abc");
  assert.equal(cleanNote(42), "");
  assert.ok(SKIN_FEELINGS.every((f) => parseEntry({ feeling: f.value }).ok));
});

test("day keys", () => {
  assert.ok(isDayKey("2026-11-06"));
  assert.ok(!isDayKey("2026-13-40"));
  assert.ok(!isDayKey("tomorrow"));
  assert.ok(!isDayKey(null));
});

test("referral codes are the right shape and normalise", () => {
  let i = 0;
  const code = generateReferralCode((n) => i++ % n);
  assert.equal(code.length, REFERRAL_CODE_LENGTH);
  assert.ok([...code].every((c) => REFERRAL_ALPHABET.includes(c)));
  assert.equal(normalizeReferralCode(` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `), code);
  assert.equal(normalizeReferralCode("ABC"), "");
  assert.equal(normalizeReferralCode("0OIL1111"), "", "look-alike characters are not in the alphabet");
  assert.equal(normalizeReferralCode(null), "");
});

test("referral link and reward cap", () => {
  assert.equal(referralLink("https://x.test/", "ABCD2345"), "https://x.test/sign-up?ref=ABCD2345");
  assert.equal(rewardsLeft(0), REFERRAL_MAX_REWARDS);
  assert.equal(rewardsLeft(REFERRAL_MAX_REWARDS + 5), 0);
});

test("export and delete cover the new data", () => {
  const exp = fs.readFileSync(new URL("../app/lib/export-data.js", import.meta.url), "utf8");
  const del = fs.readFileSync(new URL("../app/lib/delete-account.js", import.meta.url), "utf8");
  for (const needle of ["JournalEntry", "likedIngredients", "referralCode", "plans", "reports"]) assert.ok(exp.includes(needle), `export covers ${needle}`);
  assert.ok(del.includes("JournalEntry.deleteMany"));
  assert.ok(del.includes("referredBy"));
});
