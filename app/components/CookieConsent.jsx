"use client";

import { noopSubscribe } from "@/app/lib/noop-subscribe";
import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Cookie } from "lucide-react";
import { OPEN_CONSENT_EVENT } from "@/lib/consent";
import { getStoredConsent, saveConsent } from "@/lib/consent-client";

/**
 * Cookie banner. Nothing optional runs until the person chooses: "Accept" and
 * "Reject" are equally prominent, and the choice can be changed later from any
 * "Cookie settings" link.
 */

export default function CookieConsent() {
  // False on the server and during hydration, so the first render matches; the
  // stored choice is only read once we are in the browser.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [forceOpen, setForceOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [diagnostics, setDiagnostics] = useState(false);
  const open = mounted && (forceOpen || (!dismissed && !getStoredConsent()));

  useEffect(() => {
    const reopen = () => {
      setDiagnostics(Boolean(getStoredConsent()?.diagnostics));
      setCustomize(true);
      setForceOpen(true);
    };
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
  }, []);

  const choose = useCallback((value) => {
    saveConsent(value);
    setDiagnostics(value);
    setForceOpen(false);
    setDismissed(true);
    setCustomize(false);
  }, []);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-title"
      className="fixed inset-x-0 bottom-0 z-[200] p-3 sm:p-4 pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-2xl rounded-2xl border border-line bg-paper shadow-[0_12px_40px_-12px_rgb(0_0_0/0.35)] p-4 sm:p-5">
        <h2 id="cookie-title" className="flex items-center gap-2 text-base font-semibold text-primary">
          <Cookie size={17} className="text-accent" /> Your privacy choices
        </h2>
        <p className="mt-1.5 text-sm text-muted leading-relaxed">
          We use a few cookies that are needed to keep you signed in and remember your theme. With your OK we also send
          anonymous error reports so we can fix bugs. We never use advertising or tracking cookies.{" "}
          <Link href="/privacy#cookies" className="underline hover:text-accent">Read more</Link>.
        </p>

        {customize && (
          <div className="mt-3 space-y-2">
            <div className="flex items-start gap-3 rounded-xl border border-line px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-primary">Essential</p>
                <p className="text-xs text-muted">Sign-in session, theme and this choice. Always on, because the app can&apos;t work without them.</p>
              </div>
              <span className="text-xs font-semibold text-muted pt-0.5">Always on</span>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-line px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <label htmlFor="consent-diagnostics" className="text-sm font-medium text-primary">Error reports</label>
                <p className="text-xs text-muted">Sends crash and speed reports from your browser to our error tool (Sentry, EU). Personal details are removed first.</p>
              </div>
              <button
                id="consent-diagnostics"
                type="button"
                role="switch"
                aria-checked={diagnostics}
                onClick={() => setDiagnostics((v) => !v)}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${diagnostics ? "bg-accent" : "bg-line"}`}
              >
                <span className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-paper shadow transition-transform ${diagnostics ? "translate-x-5" : ""}`} />
              </button>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          {customize ? (
            <button type="button" onClick={() => choose(diagnostics)} className="tk-pill-btn tk-btn-primary flex-1 py-2.5 text-sm">Save my choices</button>
          ) : (
            <>
              <button type="button" onClick={() => choose(false)} className="tk-pill-btn tk-btn-soft flex-1 py-2.5 text-sm">Reject optional</button>
              <button type="button" onClick={() => choose(true)} className="tk-pill-btn tk-btn-soft flex-1 py-2.5 text-sm">Accept all</button>
              <button type="button" onClick={() => setCustomize(true)} className="tk-pill-btn flex-1 py-2.5 text-sm text-accent font-semibold">Choose</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
