"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowUp,
  ArrowDown,
  ChevronRight,
  FlaskConical,
  Sparkles,
  FileText,
  Trophy,
  Share2,
} from "lucide-react";
import SegmentedTabs from "@/app/components/ui/SegmentedTabs";
import PageHeader from "@/app/components/ui/PageHeader";
import StreakChip from "./StreakChip";
import { useToast } from "@/app/components/ToastProvider";
import { kinSay } from "@/app/components/companion/store";
import { milestoneLine } from "@/app/components/companion/brain";
import { scoreBand } from "./skin-summary";

// Time-of-day greeting. Read via useSyncExternalStore so the server render
// (and hydration) use the neutral fallback and the client swaps in the real
// one without a mismatch.
const noopSubscribe = () => () => {};

const LG_QUERY = "(min-width: 1024px)";
const subscribeLg = (cb) => {
  const mql = window.matchMedia(LG_QUERY);
  mql.addEventListener("change", cb);
  return () => mql.removeEventListener("change", cb);
};
function greetingNow() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning,";
  if (h < 18) return "Good afternoon,";
  return "Good evening,";
}

// Green / amber / red for a 0-100 metric, and for the skin-age gap. Full class
// names so Tailwind can see them.
const TONES = {
  success: { text: "text-success", bar: "bg-success" },
  warn: { text: "text-warn", bar: "bg-warn" },
  danger: { text: "text-danger", bar: "bg-danger" },
  muted: { text: "text-muted", bar: "bg-line" },
};
const metricTone = (v) => (typeof v !== "number" ? "muted" : v >= 80 ? "success" : v >= 60 ? "warn" : "danger");
const yrs = (n) => `${n} ${n === 1 ? "yr" : "yrs"}`;

function SinceChip({ mode, score, delta, startScore, weekScans }) {
  const base = "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap";
  if (mode === "week") {
    return weekScans > 0 ? <span className={`${base} bg-line text-muted`}>{weekScans} {weekScans === 1 ? "scan" : "scans"} this week</span> : null;
  }
  if (typeof score !== "number") return null;
  if (typeof startScore === "number") {
    const d = score - startScore;
    if (Math.abs(d) < 0.005) return <span className={`${base} bg-line text-muted`}>0 since start</span>;
    return d > 0
      ? <span className={`${base} bg-success-soft text-success`}><ArrowUp size={11} strokeWidth={3} />+{d.toFixed(2)} since start</span>
      : <span className={`${base} bg-danger-soft text-danger`}><ArrowDown size={11} strokeWidth={3} />&minus;{Math.abs(d).toFixed(2)} since start</span>;
  }
  // No plan yet, so no starting point: compare with the last scan instead.
  if (typeof delta === "number" && delta !== 0) {
    const up = delta > 0;
    return (
      <span className={`${base} ${up ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
        {up ? <ArrowUp size={11} strokeWidth={3} /> : <ArrowDown size={11} strokeWidth={3} />}
        {Number(Math.abs(delta).toFixed(2))} vs. last scan
      </span>
    );
  }
  return null;
}

function SkinAge({ skinAge, realAge }) {
  const hasActual = typeof realAge === "number";
  const gap = hasActual ? skinAge - realAge : null;
  const tone = gap == null ? "muted" : gap <= 0 ? "success" : gap <= 10 ? "warn" : "danger";
  const gapText = gap == null ? null : gap > 0 ? `+${yrs(gap)}` : gap < 0 ? `−${yrs(-gap)}` : "On par";
  return (
    <div className="text-right min-w-0" aria-label={`Skin age ${skinAge}${hasActual ? `, actual age ${realAge}` : ""}`}>
      <p className="tk-eyebrow">Skin age</p>
      <p className={`mt-1 text-[3rem] sm:text-[3.5rem] font-semibold leading-none tabular-nums ${TONES[tone].text}`}>{skinAge}</p>
      {hasActual && (
        <p className="mt-2 text-xs text-muted whitespace-nowrap">
          Actual {realAge} &middot; <span className={`font-semibold ${TONES[tone].text}`}>{gapText}</span>
        </p>
      )}
    </div>
  );
}

function MetricRow({ m, value }) {
  const tone = TONES[metricTone(value)];
  const has = typeof value === "number";
  const shown = has ? Math.round(value) : null;
  return (
    <Link
      href="/what-if"
      aria-label={`${m.fullLabel || m.label}: ${has ? shown : "not scanned yet"}. Open What-If`}
      className="flex items-center gap-3 hover:opacity-80 transition-opacity"
    >
      <span className="w-20 shrink-0 text-sm text-muted">{m.label}</span>
      <span
        className="flex-1 h-1.5 rounded-full bg-line overflow-hidden"
        role="progressbar"
        aria-label={`${m.label} score`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={has ? shown : undefined}
      >
        {has && <span className={`block h-full rounded-full ${tone.bar} transition-all duration-500`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />}
      </span>
      <span className={`w-8 shrink-0 text-right text-sm font-semibold tabular-nums ${tone.text}`}>{has ? shown : "—"}</span>
    </Link>
  );
}

/** Flat: score and skin age side by side, then the four metrics as rows. */
function SkinSection({ mode, setMode, score, delta, startScore, weekScans, skinAge, realAge, metrics, focus }) {
  const label = mode === "week" ? "Weekly score" : "Skin score";
  const has = typeof score === "number";
  const band = scoreBand(score);
  return (
    <section data-tour="score" className="tk-section" aria-label="Skin score">
      <div className="flex items-center justify-between gap-3">
        <h2 className="tk-section-title">{label}</h2>
        <SegmentedTabs
          data-tour="toggle"
          label="Score view"
          value={mode}
          onChange={setMode}
          items={[
            { id: "today", label: "Latest" },
            { id: "week", label: "Week" },
          ]}
        />
      </div>
      <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-3 items-start">
        <div className="min-w-0">
          <div className="flex items-baseline gap-1">
            <span className="text-[3rem] sm:text-[3.5rem] font-semibold leading-none text-primary tabular-nums">
              {has ? Math.round(score) : "—"}
            </span>
            <span className="text-sm text-muted">/100</span>
            {band && <span className="ml-1 text-xs font-medium text-muted whitespace-nowrap">{band}</span>}
          </div>
          <div className="mt-2 min-h-6">
            <SinceChip mode={mode} score={score} delta={delta} startScore={startScore} weekScans={weekScans} />
          </div>
        </div>
        {typeof skinAge === "number" && <SkinAge skinAge={skinAge} realAge={realAge} />}
      </div>
      <div data-tour="metrics" className="flex flex-col gap-3" role="list" aria-label="Skin metrics">
        {metrics.map((m) => (
          <div key={m.key} role="listitem"><MetricRow m={m} value={mode === "week" ? m.week : m.today} /></div>
        ))}
      </div>
      {focus?.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted">Plan focus:</span>
          {focus.map((f) => <span key={f.metric} className="tk-chip">{f.label}</span>)}
        </div>
      )}
    </section>
  );
}

function ExploreRows({ reportReady, showLeaderboard }) {
  const items = [
    { href: "/products", label: "Product check", sub: "Does it fit your plan?", icon: FlaskConical },
    { href: "/what-if", label: "What-If", sub: "Preview 6 months ahead", icon: Sparkles },
    { href: "/reports", label: "Reports", sub: reportReady ? "A new report is ready" : "Progress reports", icon: FileText, dot: reportReady },
    showLeaderboard && { href: "/leaderboard", label: "Leaderboard", sub: "Days of care this month", icon: Trophy },
    { href: "/share", label: "Share progress", sub: "A card of your streak and score", icon: Share2 },
  ].filter(Boolean);
  return (
    <section data-tour="explore" aria-label="Explore" className="tk-section">
      <h2 className="tk-section-title">Explore</h2>
      <div className="tk-rows">
        {items.map(({ href, label, sub, icon: Icon, dot }) => (
          <Link key={href} href={href} className="flex items-center gap-3 group">
            <Icon size={18} className="text-accent shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-primary">{label}</span>
              <span className="block text-xs text-muted truncate">{sub}</span>
            </span>
            {dot && <span className="w-2 h-2 rounded-full bg-accent" aria-label="New" />}
            <ChevronRight size={16} className="text-muted shrink-0 group-hover:text-accent transition-colors" aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}

/**
 * The Today screen. Skeleton (docs/ui-spec.md): header, at most one banner,
 * one hero (the next best action), then labelled groups: Today (mirror check,
 * first week, this week), the skin score and metrics, and Explore. Streaks,
 * trophies and sharing live behind the streak chip. On desktop the groups
 * split into a main column and a side column.
 */
export default function TodayView({ data, radar, banner, hero, weekRow = null, mirror = null, checklist = null, scanInvite = null, focus = null, sinceStart, showLeaderboard = true }) {
  const [mode, setMode] = useState("today");
  const { showToast } = useToast();
  const greeting = useSyncExternalStore(noopSubscribe, greetingNow, () => "Hello,");
  const week = data.weekScore;
  // Charts measure their container; mounting one inside a display:none box gives 0x0 warnings.
  const isLarge = useSyncExternalStore(subscribeLg, () => window.matchMedia(LG_QUERY).matches, () => false);

  const score = mode === "week" ? week.overall : data.score;
  // No scan yet: the plan leads and scan-based sections stay out of the way.
  const noScan = data.score == null && !data.metrics.some((m) => m.today != null);

  // One toast per newly reached milestone, then Kin adds one line. It is
  // persisted as unlocked server-side, so a reload does not repeat it.
  const newMilestone = data.newMilestones?.[0];
  const milestoneCount = data.newMilestones?.length || 0;
  useEffect(() => {
    if (!newMilestone) return undefined;
    const more = milestoneCount - 1;
    showToast({
      type: "success",
      title: `Milestone reached: ${newMilestone}`,
      message: more > 0 ? `And ${more} more in your trophy case.` : "See it in your trophy case.",
      duration: 6000,
    });
    const t = window.setTimeout(() => kinSay(milestoneLine(newMilestone)), 1500);
    return () => window.clearTimeout(t);
  }, [newMilestone, milestoneCount, showToast]);

  const todayRows = [mirror, checklist, weekRow].filter(Boolean);

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <div className="flex flex-col gap-4">
        <PageHeader
          className="!mb-0 items-center"
          eyebrow={greeting}
          title={<span className="block truncate">{data.firstName || "Welcome back"}</span>}
          action={
            <div className="flex items-center gap-3">
              {!noScan && data.photoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={data.photoUrl} alt="Your latest scan" referrerPolicy="no-referrer" className="w-12 h-12 rounded-full object-cover object-center border-2 border-paper shadow-[0_6px_16px_-6px_rgb(var(--tk-ink-rgb)/0.45)]" />
              )}
              <StreakChip align="right" streak={data.streak} longestStreak={data.longestStreak} weeklyGoal={data.weeklyGoal} trophies={data.trophies} />
            </div>
          }
        />
        {banner}
        {hero}
      </div>

      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-x-12 lg:items-start">
        <div className="tk-stack min-w-0">
          {todayRows.length > 0 && (
            <section className="tk-section" aria-label="Today">
              <h2 className="tk-section-title">Today</h2>
              <div className="tk-rows">
                {todayRows.map((node, i) => <div key={i}>{node}</div>)}
              </div>
            </section>
          )}

          {noScan ? (
            scanInvite
          ) : (
            <SkinSection
              mode={mode}
              setMode={setMode}
              score={score}
              delta={data.delta}
              startScore={sinceStart?.score}
              weekScans={week.scanCount}
              skinAge={data.skinAge}
              realAge={data.realAge}
              metrics={data.metrics}
              focus={focus}
            />
          )}
        </div>

        <div className="tk-stack min-w-0 lg:sticky lg:top-20">
          <ExploreRows reportReady={data.reportReady} showLeaderboard={showLeaderboard} />
          {radar && isLarge && (
            <section className="tk-card p-4 sm:p-5" aria-label="Skin profile">
              <h2 className="tk-section-title mb-1">Skin profile</h2>
              <div className="relative h-60">{radar}</div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
