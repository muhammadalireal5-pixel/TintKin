import test from "node:test";
import assert from "node:assert/strict";
import { SKIN_QUIZ, scoreSkinType } from "../lib/plan/skin-quiz.js";
import { buildPreview, previewMetric, PREVIEW_START } from "../lib/plan/preview.js";
import { COUNTRY_CODES, isCountryCode, guessCountry, countryName, countryOptions } from "../lib/constants/countries.js";
import { birthDateForAge, resolveBirthDate } from "../lib/utils/age.js";
import { calculateAge } from "../lib/utils/date.js";
import { validateOnboarding } from "../lib/validations/onboarding.js";
import { savePending, readPending, clearPending, PENDING_KEY } from "../lib/utils/pending-onboarding.js";
import { countryFields } from "../lib/utils/country.js";

const fakeStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
};

test("quiz picks the type the answers point at", () => {
  assert.equal(scoreSkinType({ washed: "tight", midday: "matte", pores: "tiny", reacts: "rarely" }).type, "dry");
  assert.equal(scoreSkinType({ washed: "shiny", midday: "shiny", pores: "large", reacts: "sometimes" }).type, "oily");
  assert.equal(scoreSkinType({ washed: "tzone", midday: "tzone", pores: "nose", reacts: "rarely" }).type, "combination");
  assert.equal(scoreSkinType({ washed: "comfy", midday: "fine", pores: "tiny", reacts: "rarely" }).type, "normal");
});

test("reacting often makes it sensitive whatever else was answered", () => {
  const r = scoreSkinType({ washed: "shiny", midday: "shiny", pores: "large", reacts: "often" });
  assert.equal(r.type, "sensitive");
  assert.match(r.reason, /sensitive/);
});

test("quiz reports partial and empty answers honestly", () => {
  assert.equal(scoreSkinType({}), null);
  assert.equal(scoreSkinType(null), null);
  assert.equal(scoreSkinType({ washed: "bogus" }), null);
  const partial = scoreSkinType({ washed: "shiny" });
  assert.equal(partial.complete, false);
  assert.equal(partial.type, "oily");
  assert.equal(scoreSkinType({ washed: "tight", midday: "matte", pores: "tiny", reacts: "rarely" }).complete, true);
  assert.equal(SKIN_QUIZ.length, 4);
});

test("preview: routine beats no routine, and the numbers stay in range", () => {
  const p = buildPreview("spots");
  assert.equal(p.metric, "spots");
  assert.equal(p.rows.length, 3);
  const [none, one, three] = p.rows;
  assert.ok(none.score < one.score, `${none.score} < ${one.score}`);
  assert.ok(one.score <= three.score);
  for (const r of p.rows) assert.ok(r.score >= 10 && r.score <= 100);
  assert.equal(none.change, none.score - PREVIEW_START);
});

test("preview falls back to radiance for concerns the scan does not measure", () => {
  assert.equal(previewMetric("acne"), "radiance");
  assert.equal(previewMetric(undefined), "radiance");
  assert.equal(previewMetric("wrinkles"), "wrinkles");
  assert.equal(buildPreview(undefined).metric, "radiance");
});

test("countries: validation, names, guess and ordering", () => {
  assert.equal(isCountryCode("AU"), true);
  assert.equal(isCountryCode("au"), true);
  assert.equal(isCountryCode("ZZ"), false);
  assert.equal(isCountryCode("AUS"), false);
  assert.equal(isCountryCode(7), false);
  assert.equal(new Set(COUNTRY_CODES).size, COUNTRY_CODES.length, "no duplicate codes");
  assert.match(countryName("AU"), /Australia/);
  assert.equal(guessCountry("en-AU"), "AU");
  assert.equal(guessCountry("pt_BR"), "BR");
  assert.equal(guessCountry("en"), null);
  assert.equal(guessCountry(undefined), null);
  const names = countryOptions().map((o) => o.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
  const unknown = COUNTRY_CODES.filter((c) => countryName(c) === c);
  assert.deepEqual(unknown, [], `codes the platform does not know: ${unknown.join(",")}`);
});

test("an age from the wheel always gives that age and clears the 18+ check", () => {
  const nows = [new Date(2026, 10, 5), new Date(2026, 0, 1), new Date(2028, 1, 29), new Date(2026, 11, 31)];
  for (const now of nows) {
    for (const age of [18, 19, 30, 65, 90]) {
      const dob = birthDateForAge(age, now);
      const realNow = Date;
      assert.match(dob, /^\d{4}-\d{2}-\d{2}$/);
      // calculateAge reads the real clock; compare against the same instant by building from `now`.
      const born = new Date(dob);
      let a = now.getFullYear() - born.getFullYear();
      if (now.getMonth() < born.getMonth() || (now.getMonth() === born.getMonth() && now.getDate() < born.getDate())) a--;
      assert.equal(a, age, `${dob} on ${now.toISOString()}`);
      void realNow;
    }
  }
  assert.equal(calculateAge(birthDateForAge(18)), 18);
});

test("an exact date of birth is kept while the age still matches", () => {
  const exact = "1990-03-14";
  const age = calculateAge(exact);
  assert.equal(resolveBirthDate(exact, age), exact);
  assert.notEqual(resolveBirthDate(exact, age + 3), exact);
  assert.equal(calculateAge(resolveBirthDate(exact, age + 3)), age + 3);
  assert.equal(calculateAge(resolveBirthDate("", 25)), 25);
});

const base = { birthDate: birthDateForAge(30), sex: "female", skinType: "oily", concerns: [{ key: "acne", rating: 2 }, { key: "dryness", rating: 3 }] };

test("goal-first answers validate and carry the new fields", () => {
  const r = validateOnboarding({ ...base, flow: "v2", ageYears: 30, primaryChallenge: "acne", countryCode: "au" });
  assert.equal(r.isValid, true);
  assert.equal(r.sanitized.profileVersion, 2);
  assert.equal(r.sanitized.countryCode, "AU");
  assert.equal(r.sanitized.skinProfile.primaryChallenge, "acne");
  assert.equal(r.sanitized.skinProfile.ageYears, 30);
});

test("the original flow never sets a profile version or country", () => {
  const r = validateOnboarding(base);
  assert.equal(r.isValid, true);
  assert.equal(r.sanitized.profileVersion, undefined);
  assert.equal(r.sanitized.countryCode, undefined);
});

test("bad country and a challenge that is not one of the concerns are dropped, not fatal", () => {
  const r = validateOnboarding({ ...base, flow: "v2", countryCode: "ZZ", primaryChallenge: "wrinkles" });
  assert.equal(r.isValid, true);
  assert.equal(r.sanitized.countryCode, undefined);
  assert.equal(r.sanitized.skinProfile.primaryChallenge, undefined);
  assert.equal(validateOnboarding({ ...base, flow: "v3" }).sanitized.profileVersion, undefined);
});

test("someone aged 17 from the wheel path is still refused", () => {
  assert.equal(validateOnboarding({ ...base, birthDate: birthDateForAge(17) }).isValid, false);
});

test("pending answers round-trip, expire, and survive bad storage", () => {
  const s = fakeStorage();
  const payload = { skinType: "oily", concerns: [{ key: "acne", rating: 2 }] };
  assert.equal(readPending(1000, s), null);
  assert.equal(savePending(payload, 1000, s), true);
  assert.deepEqual(readPending(2000, s), payload);
  assert.equal(readPending(1000 + 25 * 60 * 60 * 1000, s), null, "older than a day");
  assert.equal(s._m.has(PENDING_KEY), false, "stale answers are removed");
  savePending(payload, 5000, s);
  clearPending(s);
  assert.equal(readPending(5001, s), null);
  s.setItem(PENDING_KEY, "{not json");
  assert.equal(readPending(1, s), null);
  s.setItem(PENDING_KEY, JSON.stringify({ at: 1, payload: "text" }));
  assert.equal(readPending(2, s), null);
  assert.equal(savePending(null, 1, s), false);
  assert.equal(savePending(payload, 1, null), false);
  assert.equal(readPending(1, null), null);
});

test("country update fields only touch the country", () => {
  assert.deepEqual(Object.keys(countryFields("au")).sort(), ["location.country", "location.countryCode"]);
  assert.equal(countryFields("au")["location.countryCode"], "AU");
});
