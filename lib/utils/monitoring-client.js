// Browser error reporting without bundling the Sentry SDK into every page.
//
// The SDK (~400 KB) only loads after the person accepts diagnostics in the
// cookie banner (see instrumentation-client.js), which hands it to us here.
// Until then — and after they withdraw — reporting is a no-op, exactly as it
// was when the SDK was initialised late. Server-side reporting is separate.

/** @type {typeof import("@sentry/nextjs") | null} */
let sdk = null;

/** @param {typeof import("@sentry/nextjs") | null} next */
export function setMonitoringSdk(next) {
  sdk = next;
}

/**
 * @param {unknown} error
 * @param {Parameters<typeof import("@sentry/nextjs").captureException>[1]} [hint]
 */
export function captureException(error, hint) {
  if (sdk) sdk.captureException(error, hint);
}

/** Forwarded to Sentry once loaded; see `onRouterTransitionStart` in instrumentation-client.js. */
export function captureRouterTransition(...args) {
  // @ts-ignore - signature belongs to the SDK
  if (sdk) sdk.captureRouterTransitionStart(...args);
}
