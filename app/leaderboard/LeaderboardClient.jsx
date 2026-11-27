"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import * as Sentry from "@/lib/utils/monitoring-client";
import Link from "next/link";
import { getLeaderboard } from "@/app/lib/actions";
import { useSettings } from "@/app/context/SettingsContext";
import PageHeader from "@/app/components/ui/PageHeader";
import {
  ChevronLeft,
  Trophy,
  Medal,
  Flame,
  MapPin,
  Flag,
  Globe,
  User,
  Sparkles,

  RefreshCw,
  AlertCircle,
} from "lucide-react";

const SCOPES = [
  { id: "city", label: "City", icon: MapPin },
  { id: "country", label: "Country", icon: Flag },
  { id: "international", label: "Global", icon: Globe },
];

export default function LeaderboardClient({ initialScope, initialDataPromise }) {
  const router = useRouter();
  const { openSettings } = useSettings();
  const [activeScope, setActiveScope] = useState(initialScope);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  // Tracks which scope's result is still wanted, so a slow request (the
  // server-kicked initial fetch, or a previous scope click) can't clobber
  // the screen after the user has already switched to a different scope.
  const latestScopeRef = useRef(initialScope);

  const fetchBoard = (scope) => {
    latestScopeRef.current = scope;
    setLoading(true);
    setError(false);
    getLeaderboard(scope)
      .then((res) => {
        if (latestScopeRef.current !== scope) return;
        if (res?.redirectTo) {
          router.push(res.redirectTo);
          return;
        }
        // getLeaderboard returns { success: false } on failure instead of throwing.
        if (res?.success === false) {
          setError(true);
          setLoading(false);
          return;
        }
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (latestScopeRef.current !== scope) return;
        Sentry.captureException(err, { tags: { scope: "leaderboard-fetch-unexpected-rejection" } });
        setError(true);
        setLoading(false);
      });
  };

  // Consumes the fetch the server component already kicked off at request
  // time for the default scope, instead of only starting it after hydration.
  // A signed-in-but-not-onboarded user (reachable since /leaderboard is
  // session-gated but not onboarding-gated by proxy.js) gets redirected
  // client-side via `redirectTo` rather than getDbUser()'s own redirect(),
  // which has no effect on an unawaited, streamed promise — see
  // getDbUserOrStatus() in app/lib/actions.js.
  useEffect(() => {
    let cancelled = false;
    // `initialDataPromise` crosses the server->client boundary as a prop, so
    // on the client it's React's internal "chunk" thenable (the same object
    // `use()` reads), not a native Promise — its `.then()` exists (so `await`
    // and single-callback `.then(cb)` work) but never returns anything, so
    // chaining `.catch()` straight off it threw "Cannot read properties of
    // undefined (reading 'catch')" on every /leaderboard load. Promise.resolve
    // adopts its resolution via one `.then(resolve, reject)` call and hands
    // back a real, chainable Promise.
    Promise.resolve(initialDataPromise)
      .then((res) => {
        if (cancelled || latestScopeRef.current !== initialScope) return;
        if (res?.redirectTo) {
          router.push(res.redirectTo);
          return;
        }
        if (res?.success === false) {
          setError(true);
          setLoading(false);
          return;
        }
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || latestScopeRef.current !== initialScope) return;
        Sentry.captureException(err, { tags: { scope: "leaderboard-initial-promise-unexpected-rejection" } });
        setError(true);
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [initialDataPromise, initialScope, router]);

  const handleScopeClick = (scope) => {
    setActiveScope(scope);
    fetchBoard(scope);
  };

  const myEntry = data?.entries?.find((e) => e.isMe);

  return (
    <div className="w-full pb-6">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-start gap-3 tk-anim-1">
          <Link
            href="/progress"
            className="mt-1 sm:mt-2 w-10 h-10 shrink-0 rounded-full bg-surface border border-line flex items-center justify-center text-primary hover:bg-blush transition-colors focus-visible:ring-2 ring-accent"
            aria-label="Back to progress"
          >
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <PageHeader title="Community board" subtitle="Ranked by days of care this month, never by skin score." className="flex-1" />
        </div>

        <div className="tk-stack">
          {/* Your standing is the hero when you are on the board. */}
          {myEntry && !loading && !error && (
            <section className="tk-hero p-5 sm:p-6" aria-label="Your month so far">
              <div className="relative z-10">
                <p className="text-xs font-semibold uppercase tracking-wider text-white/80">Your month so far</p>
                <p className="mt-2 text-[1.75rem] sm:text-4xl font-semibold leading-tight">
                  #{myEntry.rank} <span className="text-base sm:text-lg font-normal text-white/85">of {data?.userCount} in {data?.activeScopeLabel || activeScope}</span>
                </p>
                <p className="mt-1.5 text-sm sm:text-base text-white/85">
                  {myEntry.daysActive} of {myEntry.daysInMonth} days of care{myEntry.streak > 0 ? `, ${myEntry.streak} day streak` : ""}.
                </p>
                <Link href="/routine" className="tk-hero-btn mt-5 w-full sm:w-auto">Open today&apos;s steps</Link>
              </div>
            </section>
          )}

          <section className="tk-section" aria-label="Rankings">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="tk-segmented w-full sm:w-auto">
                {SCOPES.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleScopeClick(id)}
                    aria-pressed={activeScope === id}
                    className="tk-segmented-item flex-1 sm:flex-initial flex items-center justify-center gap-2"
                  >
                    <Icon size={15} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-xs text-muted">
                {data?.activeScopeLabel && !data.needsLocation && (
                  <span>
                    {data.activeScopeLabel}
                    {data?.userCount != null && ` · ${data.userCount} ${data.userCount === 1 ? "member" : "members"}`}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => fetchBoard(activeScope)}
                  disabled={loading}
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-blush text-muted hover:text-primary transition-colors"
                  aria-label="Refresh board"
                >
                  <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                </button>
              </div>
            </div>

            {loading ? (
              <ul className="tk-rows" aria-busy="true" aria-label="Loading the board">
                {[1, 2, 3, 4, 5].map((i) => (
                  <li key={i} className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-full bg-blush animate-pulse" />
                    <span className="h-3.5 flex-1 max-w-48 rounded-full bg-blush animate-pulse" />
                    <span className="h-3.5 w-12 rounded-full bg-blush animate-pulse" />
                  </li>
                ))}
              </ul>
            ) : error ? (
              <div className="text-center py-10">
                <AlertCircle size={22} className="mx-auto text-danger mb-2" aria-hidden="true" />
                <h2 className="text-base font-semibold text-primary">Couldn&apos;t load the board</h2>
                <p className="text-sm text-muted mt-1 mb-4">Something went wrong. Please try again.</p>
                <button type="button" onClick={() => fetchBoard(activeScope)} className="tk-pill-btn tk-btn-primary">Try again</button>
              </div>
            ) : data?.needsLocation ? (
              <div className="text-center py-10">
                <MapPin size={22} className="mx-auto text-accent mb-2" aria-hidden="true" />
                <h2 className="text-base font-semibold text-primary">Add your city to see the board</h2>
                <p className="text-sm text-muted mt-1 mb-4 max-w-sm mx-auto">Your city lets you compare days of care with people near you. Global works without it.</p>
                <button type="button" onClick={openSettings} className="tk-pill-btn tk-btn-primary">Open settings</button>
              </div>
            ) : !data?.entries || data.entries.length === 0 ? (
              <div className="text-center py-10">
                <Sparkles size={22} className="mx-auto text-accent mb-2" aria-hidden="true" />
                <h2 className="text-base font-semibold text-primary">Nobody is on the board yet</h2>
                <p className="text-sm text-muted mt-1 mb-4 max-w-sm mx-auto">
                  No one in {data?.activeScopeLabel || "this area"} has logged a day of care this month. Ticking a step puts you on it.
                </p>
                <Link href="/routine" className="tk-pill-btn tk-btn-primary">Open my plan</Link>
              </div>
            ) : (
              <ol className="tk-rows">
                {data.entries.map((entry) => (
                  <li
                    key={entry.userId}
                    aria-current={entry.isMe ? "true" : undefined}
                    className={`flex items-center justify-between gap-3 text-sm ${entry.isMe ? "!bg-accent-soft rounded-xl !px-3 font-medium" : ""}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${entry.rank === 1 ? "bg-accent text-white" : "bg-blush text-muted"}`}>
                        {entry.rank === 1 ? <Trophy size={14} aria-label="Rank 1" /> : entry.rank <= 3 ? <Medal size={14} aria-label={`Rank ${entry.rank}`} /> : entry.rank}
                      </span>
                      <span className="w-8 h-8 rounded-full bg-blush flex items-center justify-center overflow-hidden shrink-0">
                        {entry.photoURL ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={entry.photoURL} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <User size={15} className="text-primary opacity-80" aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-primary truncate">
                          {entry.displayName}
                          {entry.isMe && <span className="ml-2 tk-chip">You</span>}
                        </span>
                        <span className="block text-xs text-muted truncate">{entry.city || entry.country || "Worldwide"}</span>
                      </span>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      {entry.streak > 0 && (
                        <span className="flex items-center gap-1 text-xs text-muted">
                          <Flame size={14} className="text-accent" aria-hidden="true" />
                          {entry.streak}d
                        </span>
                      )}
                      <span className="font-semibold text-primary tabular-nums">{entry.daysActive}/{entry.daysInMonth}</span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
