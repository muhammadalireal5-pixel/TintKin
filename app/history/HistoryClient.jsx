"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import * as Sentry from "@/lib/utils/monitoring-client";
import { getWeeklyHistory } from "@/app/lib/actions";
import Link from "next/link";
import { ChevronLeft, RefreshCw } from "lucide-react";
import { ComponentErrorFallback } from "@/app/components/ComponentErrorFallback";
import PageHeader from "@/app/components/ui/PageHeader";
import { STATUS } from "@/lib/constants/status";

function applyResult(res, { setHistory, setError, router }) {
  if (res?.redirectTo) {
    router.push(res.redirectTo);
  } else if (res?.status === STATUS.OK && Array.isArray(res.history)) {
    setHistory(res.history);
  } else if (Array.isArray(res)) {
    setHistory(res);
  } else {
    setError(res?.message || "Failed to load score history.");
  }
}

export default function HistoryClient({ historyPromise }) {
  const router = useRouter();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Consumes the fetch the server component already kicked off at request
  // time, instead of only starting it after hydration. A signed-in-but-not-
  // onboarded user (reachable since /history is session-gated but not
  // onboarding-gated by proxy.js) gets redirected client-side via
  // `redirectTo` rather than getDbUser()'s own redirect(), which has no
  // effect on an unawaited, streamed promise — see getDbUserOrStatus().
  useEffect(() => {
    let cancelled = false;
    // `historyPromise` crosses the server->client boundary as a prop, so on
    // the client it's React's internal "chunk" thenable (the same object
    // `use()` reads), not a native Promise — its `.then()` exists but never
    // returns anything, so chaining `.catch()`/`.finally()` straight off it
    // throws "Cannot read properties of undefined (reading 'catch')" (same
    // bug fixed in LeaderboardClient.jsx). Promise.resolve adopts its
    // resolution via one `.then(resolve, reject)` call and hands back a
    // real, chainable Promise.
    Promise.resolve(historyPromise)
      .then((res) => { if (!cancelled) applyResult(res, { setHistory, setError, router }); })
      .catch((err) => {
        if (cancelled) return;
        Sentry.captureException(err, { tags: { scope: "history-promise-unexpected-rejection" } });
        setError("Failed to load score history.");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [historyPromise, router]);

  const fetchHistory = () => {
    setLoading(true);
    setError(null);
    getWeeklyHistory()
      .then((res) => applyResult(res, { setHistory, setError, router }))
      .catch((err) => {
        Sentry.captureException(err, { tags: { scope: "history-fetch-unexpected-rejection" } });
        setError("Failed to load score history.");
      })
      .finally(() => setLoading(false));
  };

  const METRICS = [
    ["wrinkles", "Wrinkles"],
    ["firmness", "Firmness"],
    ["spots", "Spots"],
    ["radiance", "Radiance"],
  ];

  return (
    <div className="w-full pb-6">
      <div className="flex items-start gap-3 tk-anim-1">
        <Link
          href="/progress"
          aria-label="Back to progress"
          className="mt-1 sm:mt-2 w-10 h-10 shrink-0 rounded-full bg-surface border border-line flex items-center justify-center text-primary hover:bg-blush transition-colors focus-visible:ring-2 ring-accent"
        >
          <ChevronLeft className="w-5 h-5" />
        </Link>
        <PageHeader title="Weekly history" subtitle="Weekly averages, last 12 weeks." className="flex-1" />
      </div>

      {loading && (
        <ul className="tk-rows" aria-busy="true" aria-label="Loading your history">
          {[1, 2, 3, 4].map((i) => (
            <li key={i} className="flex items-center gap-4">
              <span className="h-10 w-16 rounded-xl bg-blush animate-pulse" />
              <span className="h-3 flex-1 rounded-full bg-blush animate-pulse" />
            </li>
          ))}
        </ul>
      )}

      {error && (
        <div className="text-center py-10" role="alert">
          <p className="text-sm text-danger font-medium mb-3">{error}</p>
          <button onClick={fetchHistory} className="tk-pill-btn tk-btn-primary inline-flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {!loading && !error && history.length === 0 && (
        <div className="py-8 max-w-md" aria-label="No history yet">
          {/* Skeleton of what is coming, then one button. */}
          <ul className="tk-rows" aria-hidden="true">
            {[1, 2, 3].map((i) => (
              <li key={i} className="flex items-center gap-4 opacity-60">
                <span className="h-10 w-16 rounded-xl bg-line" />
                <span className="flex-1 space-y-1.5"><span className="block h-2 rounded-full bg-line" /><span className="block h-2 w-2/3 rounded-full bg-line" /></span>
              </li>
            ))}
          </ul>
          <h2 className="text-lg font-semibold text-primary mt-5">Your weeks will line up here</h2>
          <p className="text-muted text-sm mt-1 mb-4">Scan once and your first weekly average appears.</p>
          <Link href="/capture" className="tk-pill-btn tk-btn-primary">Take my first scan</Link>
        </div>
      )}

      {!loading && history.length > 0 && (
        <ol className="tk-rows tk-anim-3 max-w-3xl">
          <ComponentErrorFallback title="History List">
            {history.map((week, idx) => (
              <li key={idx} className="grid grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-2 items-start">
                <div>
                  <p className="text-3xl sm:text-4xl font-semibold text-primary leading-none tabular-nums">
                    {typeof week.avgOverall === "number" ? week.avgOverall : "—"}
                  </p>
                  <p className="tk-text-micro text-muted mt-1">average</p>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-primary">
                    {week.weekLabel}
                    <span className="font-normal text-muted"> · {week.scanCount} {week.scanCount === 1 ? "scan" : "scans"}</span>
                  </p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-5 gap-y-2">
                    {METRICS.map(([key, label]) => {
                      const v = week.avgScores?.[key];
                      const ok = typeof v === "number";
                      return (
                        <div key={key}>
                          <div className="flex justify-between items-end mb-1">
                            <dt className="text-xs text-muted">{label}</dt>
                            <dd className="text-xs font-semibold text-primary tabular-nums">{ok ? v : "—"}</dd>
                          </div>
                          <div className="h-1 w-full bg-line rounded-full overflow-hidden" aria-hidden="true">
                            <div className="h-full bg-accent rounded-full" style={{ width: `${ok ? v : 0}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              </li>
            ))}
          </ComponentErrorFallback>
        </ol>
      )}
    </div>
  );
}
