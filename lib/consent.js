// Cookie / device-storage consent.
//
// Two categories:
//  - essential: sign-in session, theme, this consent record. Always on, no consent needed.
//  - diagnostics: browser-side error and performance reports (Sentry). Off until the
//    person says yes, and can be withdrawn at any time.
//
// The choice itself is stored in one first-party cookie (a consent record is exempt
// from needing consent), renewed after CONSENT_MAX_AGE_DAYS and whenever
// CONSENT_VERSION changes (i.e. when what we ask for changes).

export const CONSENT_COOKIE = "tk-consent";
export const CONSENT_EVENT = "tk-consent-change";
export const OPEN_CONSENT_EVENT = "tk-open-consent";
export const CONSENT_VERSION = 1;
export const CONSENT_MAX_AGE_DAYS = 180;

/** @typedef {{ v: number, diagnostics: boolean, at: number }} ConsentRecord */

/** @param {boolean} diagnostics @param {number} [now] */
export function makeConsent(diagnostics, now = Date.now()) {
  return /** @type {ConsentRecord} */ ({ v: CONSENT_VERSION, diagnostics: Boolean(diagnostics), at: now });
}

/** @param {ConsentRecord} record */
export const serializeConsent = (record) => encodeURIComponent(JSON.stringify(record));

/**
 * Parses a stored value. Returns null (meaning "ask again") when it is missing,
 * malformed, from an older version, or older than the renewal period.
 * @param {unknown} raw
 * @param {number} [now]
 * @returns {ConsentRecord | null}
 */
export function parseConsent(raw, now = Date.now()) {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const rec = JSON.parse(decodeURIComponent(raw));
    if (!rec || rec.v !== CONSENT_VERSION || typeof rec.diagnostics !== "boolean" || typeof rec.at !== "number") return null;
    if (rec.at > now + 60_000 || now - rec.at > CONSENT_MAX_AGE_DAYS * 86_400_000) return null;
    return { v: rec.v, diagnostics: rec.diagnostics, at: rec.at };
  } catch {
    return null;
  }
}

/** True only when the person actively accepted diagnostics. No record means no. */
export const diagnosticsAllowed = (/** @type {ConsentRecord | null} */ record) => Boolean(record && record.diagnostics);

/** Cookie string for document.cookie. */
export function consentCookieString(/** @type {ConsentRecord} */ record, secure = true) {
  return `${CONSENT_COOKIE}=${serializeConsent(record)}; Path=/; Max-Age=${CONSENT_MAX_AGE_DAYS * 86400}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** Reads the record out of a document.cookie string. */
export function readConsentFromCookieString(/** @type {string} */ cookieString, now = Date.now()) {
  const match = String(cookieString || "").split(/;\s*/).find((p) => p.startsWith(`${CONSENT_COOKIE}=`));
  return match ? parseConsent(match.slice(CONSENT_COOKIE.length + 1), now) : null;
}
