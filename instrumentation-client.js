import * as Sentry from "@sentry/nextjs";
import { scrubSentryEvent } from "./lib/utils/pii-scrubber";
import { CONSENT_EVENT, diagnosticsAllowed } from "./lib/consent";
import { getStoredConsent } from "./lib/consent-client";

// Browser-side Sentry is optional diagnostics, so it only starts after the person
// accepts it in the cookie banner, and stops again if they withdraw.
// (Server-side error reporting is separate and carries no data from the device.)
let running = false;

function start() {
  if (running) return;
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN || "https://0400200cb40d17518bfdbd81fada7f1d@o4512213565505537.ingest.de.sentry.io/4512213571469392",
    // Only send in production or if explicitly configured
    enabled: process.env.NODE_ENV === "production" || Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),

    // Trace 10% of transactions in production
    tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,

    // Scrub all personal data before sending
    beforeSend(event) {
      return scrubSentryEvent(event);
    },
    beforeSendTransaction(event) {
      return scrubSentryEvent(event);
    },

    // Don't send PII
    sendDefaultPii: false,
  });
  running = true;
}

function stop() {
  if (!running) return;
  running = false;
  Sentry.close().catch(() => {});
}

if (diagnosticsAllowed(getStoredConsent())) start();

window.addEventListener(CONSENT_EVENT, (e) => {
  if (diagnosticsAllowed(/** @type {CustomEvent} */ (e).detail)) start();
  else stop();
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
