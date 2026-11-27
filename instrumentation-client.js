import { setMonitoringSdk, captureRouterTransition } from "./lib/utils/monitoring-client";
import { scrubSentryEvent } from "./lib/utils/pii-scrubber";
import { CONSENT_EVENT, diagnosticsAllowed } from "./lib/consent";
import { getStoredConsent } from "./lib/consent-client";

// Browser-side Sentry is optional diagnostics, so it only starts after the person
// accepts it in the cookie banner, and stops again if they withdraw.
// (Server-side error reporting is separate and carries no data from the device.)
let running = false;
let loaded = null;

async function start() {
  if (running) return;
  running = true;
  try {
    // Loaded on demand: most visits never accept diagnostics, so most visits never download the SDK.
    const Sentry = await import("@sentry/nextjs");
    // Consent may have been withdrawn while the SDK was loading.
    if (!running) return;
    if (!loaded) {
      Sentry.init({
        dsn: process.env.NEXT_PUBLIC_SENTRY_DSN || "https://0400200cb40d17518bfdbd81fada7f1d@o4512213565505537.ingest.de.sentry.io/4512213571469392",
        // Only send in production or if explicitly configured
        enabled: process.env.NODE_ENV === "production" || Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
        // Errors only. Browser tracing is the largest part of the SDK and
        // server-side tracing already covers request timing.
        // Scrub all personal data before sending
        beforeSend(event) {
          return scrubSentryEvent(event);
        },
        sendDefaultPii: false,
      });
      loaded = Sentry;
    }
    setMonitoringSdk(loaded);
  } catch {
    running = false;
  }
}

function stop() {
  if (!running) return;
  running = false;
  setMonitoringSdk(null);
  loaded?.close().catch(() => {});
  // Sentry.close() disables the client; a later opt-in re-inits it.
  loaded = null;
}

if (diagnosticsAllowed(getStoredConsent())) start();

window.addEventListener(CONSENT_EVENT, (e) => {
  if (diagnosticsAllowed(/** @type {CustomEvent} */ (e).detail)) start();
  else stop();
});

export const onRouterTransitionStart = captureRouterTransition;
