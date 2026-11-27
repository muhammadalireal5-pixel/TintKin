// Referral codes: a person shares their code, both sides get extra scans.

export const REFERRAL_REWARD_SCANS = 1;
// The referrer stops earning after this many friends, so codes can't be farmed.
export const REFERRAL_MAX_REWARDS = 10;
export const REFERRAL_CODE_LENGTH = 8;
// No 0/O/1/I/L: easy to read out loud and to type from a screenshot.
export const REFERRAL_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** @param {(n: number) => number} [randomInt] given an exclusive max, returns an int in [0, max) */
export function generateReferralCode(randomInt = (n) => Math.floor(Math.random() * n)) {
  let out = "";
  for (let i = 0; i < REFERRAL_CODE_LENGTH; i++) out += REFERRAL_ALPHABET[randomInt(REFERRAL_ALPHABET.length)];
  return out;
}

/** Uppercases, drops spaces/dashes. Returns "" when it can't be a code. */
/** @param {unknown} raw */
export function normalizeReferralCode(raw) {
  if (typeof raw !== "string") return "";
  const code = raw.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== REFERRAL_CODE_LENGTH) return "";
  for (const ch of code) if (!REFERRAL_ALPHABET.includes(ch)) return "";
  return code;
}

/** @param {string} baseUrl @param {string} code */
export const referralLink = (baseUrl, code) => `${String(baseUrl).replace(/\/$/, "")}/sign-up?ref=${code}`;

/** How many more friends can still earn the referrer a reward. */
/** @param {unknown} count */
export const rewardsLeft = (count) => Math.max(0, REFERRAL_MAX_REWARDS - (Number(count) || 0));
