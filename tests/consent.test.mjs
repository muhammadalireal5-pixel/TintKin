import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  CONSENT_COOKIE, CONSENT_VERSION, CONSENT_MAX_AGE_DAYS,
  makeConsent, serializeConsent, parseConsent, diagnosticsAllowed, consentCookieString, readConsentFromCookieString,
} from "../lib/consent.js";

const DAY = 86_400_000;

test("no record, or an unreadable one, means no consent", () => {
  assert.equal(parseConsent(undefined), null);
  assert.equal(parseConsent(""), null);
  assert.equal(parseConsent("not-json"), null);
  assert.equal(diagnosticsAllowed(null), false);
  assert.equal(diagnosticsAllowed(parseConsent("%7B%7D")), false);
});

test("accept and reject round-trip", () => {
  const now = 1_800_000_000_000;
  const yes = parseConsent(serializeConsent(makeConsent(true, now)), now);
  const no = parseConsent(serializeConsent(makeConsent(false, now)), now);
  assert.equal(diagnosticsAllowed(yes), true);
  assert.equal(diagnosticsAllowed(no), false);
});

test("a stale, future-dated or old-version record asks again", () => {
  const now = 1_800_000_000_000;
  assert.equal(parseConsent(serializeConsent(makeConsent(true, now - (CONSENT_MAX_AGE_DAYS + 1) * DAY)), now), null);
  assert.equal(parseConsent(serializeConsent(makeConsent(true, now + 10 * DAY)), now), null);
  assert.equal(parseConsent(serializeConsent({ v: CONSENT_VERSION + 1, diagnostics: true, at: now }), now), null);
  assert.equal(parseConsent(serializeConsent({ v: CONSENT_VERSION, diagnostics: "yes", at: now }), now), null);
});

test("cookie string is first-party, lax, expiring, and readable back", () => {
  const now = Date.now();
  const rec = makeConsent(true, now);
  const str = consentCookieString(rec);
  assert.match(str, new RegExp(`^${CONSENT_COOKIE}=`));
  assert.match(str, /SameSite=Lax/);
  assert.match(str, /Secure/);
  assert.match(str, new RegExp(`Max-Age=${CONSENT_MAX_AGE_DAYS * 86400}`));
  assert.doesNotMatch(consentCookieString(rec, false), /Secure/);
  const jar = `a=1; tk-theme=sage; ${str.split(";")[0]}; b=2`;
  assert.equal(diagnosticsAllowed(readConsentFromCookieString(jar, now)), true);
  assert.equal(readConsentFromCookieString("a=1; b=2", now), null);
});

test("browser Sentry starts only after consent", () => {
  const src = fs.readFileSync(new URL("../instrumentation-client.js", import.meta.url), "utf8");
  // init lives inside start(), which is only called behind the consent check.
  const initAt = src.indexOf("Sentry.init(");
  const startFn = src.indexOf("function start()");
  const gate = src.indexOf("diagnosticsAllowed(getStoredConsent())");
  assert.ok(startFn !== -1 && initAt > startFn, "Sentry.init is inside start()");
  assert.ok(gate > initAt, "start() is only called behind the consent check");
  assert.equal((src.match(/Sentry\.init\(/g) || []).length, 1, "only one init, no unconditional one");
  assert.ok(src.includes("Sentry.close()"), "withdrawing consent stops reporting");
});
