// Browser-side helpers around lib/consent.js (reads and writes document.cookie).
import {
  CONSENT_EVENT, OPEN_CONSENT_EVENT, makeConsent, consentCookieString, readConsentFromCookieString,
} from "./consent.js";

export function getStoredConsent() {
  if (typeof document === "undefined") return null;
  return readConsentFromCookieString(document.cookie);
}

/** Saves the choice and tells the rest of the app (Sentry starts or stops on this event). */
export function saveConsent(/** @type {boolean} */ diagnostics) {
  const record = makeConsent(diagnostics);
  const secure = typeof location !== "undefined" && location.protocol === "https:";
  document.cookie = consentCookieString(record, secure);
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: record }));
  return record;
}

/** Re-opens the cookie panel (from "Cookie settings" links). */
export const openCookieSettings = () => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
