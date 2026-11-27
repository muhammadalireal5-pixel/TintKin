import { redirect } from "next/navigation";
import Link from "next/link";
import { Share2, History, Flame, TrendingUp, CalendarCheck } from "lucide-react";
import { getLatestData, getLeaderboard } from "@/app/lib/actions";
import { getActivePlan } from "@/app/lib/plan-actions";
import { getComparisonScans } from "@/app/lib/compare-actions";
import CompareSection from "./CompareSection";
import ConsistencyRows from "./ConsistencyRows";
import PlanProgress from "@/app/plan/PlanProgress";
import ScanInvite from "@/app/dashboard/ScanInvite";
import PageHeader from "@/app/components/ui/PageHeader";
import { journeyStage, routeForStage } from "@/lib/journey";
import { ComponentErrorFallback } from "@/app/components/ComponentErrorFallback";
import { ProgressChart } from "@/app/dashboard/LazyCharts";
import TrophyCase from "@/app/dashboard/TrophyCase";
import LeaderboardCard from "@/app/dashboard/LeaderboardCard";
import SkinProfileBars from "./SkinProfileBars";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Your Progress",
    description: "See your skin trend, your plan progress, your streak and milestones.",
    robots: { index: false, follow: false },
};

const SELFIE_LIMIT = 20;

/** The one thing worth saying first: streak, else score trend, else plan day, else how to start. */
function pickHeadline({ streak, longest, latest, first, plan }) {
    if (streak >= 3) {
        return { Icon: Flame, eyebrow: "Streak", title: `${streak} days in a row`, line: longest > streak ? `Your longest is ${longest} days.` : "This is your longest run yet.", href: "/routine", cta: "Open today's steps" };
    }
    const from = first?.overallScore;
    const to = latest?.overallScore;
    if (typeof from === "number" && typeof to === "number" && first !== latest) {
        const d = Math.round(to - from);
        return { Icon: TrendingUp, eyebrow: "Skin score", title: d > 0 ? `Up ${d} since your first scan` : d < 0 ? `Down ${Math.abs(d)} since your first scan` : "Holding steady since your first scan", line: `${Math.round(from)} to ${Math.round(to)}. Lighting and angle move scores a little.`, href: "/capture", cta: "Scan again" };
    }
    if (plan) {
        return { Icon: CalendarCheck, eyebrow: "Your plan", title: `Day ${plan.day} of ${plan.durationDays}`, line: "Tick your steps and your trend builds here.", href: "/routine", cta: "Open today's steps" };
    }
    return { Icon: Flame, eyebrow: "Your progress", title: "Your trend starts with one step", line: "Tick today's first step to begin your streak.", href: "/routine", cta: "Open today's steps" };
}

export default async function ProgressPage() {
    // One round of requests: the plan, the comparison and the leaderboard do
    // not wait on the scan data (the leaderboard only needs to know the user has a city).
    const latestP = getLatestData(null, { selfieLimit: SELFIE_LIMIT });
    const [latest, planRes, comparison, board] = await Promise.all([
        latestP,
        getActivePlan(),
        getComparisonScans().catch(() => null),
        latestP.then((l) => getLeaderboard(l.user?.location?.city ? "city" : "international")).catch(() => null),
    ]);
    const { user, latestSelfie, latestAnalyzedSelfie, allSelfies, hasMoreSelfies, achievements, achievementStats, activity, todayRoutine } = latest;
    const noScan = !latestSelfie;
    const plan = planRes?.success ? planRes.plan : null;
    if (noScan && !plan) redirect(routeForStage(journeyStage({ onboardingComplete: true, hasPlan: false })));

    const source = latestAnalyzedSelfie || latestSelfie || {};
    const firstAnalyzed = (allSelfies || []).find((x) => x.isAnalyzed !== false && x.scores);
    const startScores = plan?.baseline?.scores || firstAnalyzed?.scores || null;
    const stepsTotal = (todayRoutine?.am?.length || 0) + (todayRoutine?.pm?.length || 0);

    const head = pickHeadline({ streak: user?.currentStreak || 0, longest: user?.longestStreak || 0, latest: latestAnalyzedSelfie, first: firstAnalyzed, plan });
    const HeadIcon = head.Icon;

    return (
        <div className="tk-container pt-1 sm:pt-4 pb-10">
            <PageHeader
                title="Progress"
                action={
                    !noScan && (
                        <Link href="/share" className="tk-pill-btn tk-btn-soft px-4 py-2 text-sm">
                            <Share2 size={15} /> Share
                        </Link>
                    )
                }
            />

            <div className="tk-stack">
                <section className="tk-hero p-5 sm:p-7" aria-label="Headline">
                    <div className="relative z-10">
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/80">
                            <HeadIcon size={14} aria-hidden="true" /> {head.eyebrow}
                        </p>
                        <h2 className="mt-2 text-[1.75rem] sm:text-4xl font-semibold leading-tight">{head.title}</h2>
                        <p className="mt-1.5 text-sm sm:text-base text-white/85 max-w-xl">{head.line}</p>
                        <Link href={head.href} className="tk-hero-btn mt-5 w-full sm:w-auto">{head.cta}</Link>
                    </div>
                </section>

                {noScan ? (
                    <div className="grid lg:grid-cols-3 gap-6 lg:gap-8">
                        <div className="lg:col-span-2">{plan && <PlanProgress progress={plan.progress} />}</div>
                        <ScanInvite />
                    </div>
                ) : (
                    <div className="grid lg:grid-cols-3 gap-6 lg:gap-8">
                        <section className="tk-card p-4 sm:p-6 lg:col-span-2 flex flex-col" aria-label="Your trend">
                            <div className="flex items-center justify-between mb-3">
                                <h2 className="text-[15px] font-semibold text-primary">Your trend</h2>
                                <Link href="/history" className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:text-accent-deep">
                                    <History size={14} /> History
                                </Link>
                            </div>
                            <div className="flex-1 w-full relative">
                                <ComponentErrorFallback title="Progress Chart">
                                    <ProgressChart allSelfies={allSelfies} hasMore={Boolean(hasMoreSelfies)} />
                                </ComponentErrorFallback>
                            </div>
                        </section>

                        <section className="tk-section" aria-label="Skin profile">
                            <h2 className="tk-section-title">Skin profile</h2>
                            <SkinProfileBars scores={source.scores} baseline={startScores} />
                        </section>
                    </div>
                )}

                {comparison && (
                    <section className="min-w-0">
                        <ComponentErrorFallback title="Before and after">
                            <CompareSection data={comparison} />
                        </ComponentErrorFallback>
                    </section>
                )}

                <div className="grid xl:grid-cols-2 gap-8 items-start">
                    <ConsistencyRows activity={activity} longestStreak={user?.longestStreak || 0} stepsTotal={stepsTotal} />

                    <section className="tk-section min-w-0" aria-label="Community">
                        <div className="flex items-end justify-between">
                            <h2 className="tk-section-title">Community</h2>
                            <Link href="/leaderboard" className="text-sm font-semibold text-accent hover:text-accent-deep">Full board</Link>
                        </div>
                        <LeaderboardCard hasCity={Boolean(user?.location?.city)} initialData={board?.success ? board : null} />
                    </section>

                    <section className="tk-section min-w-0 xl:col-span-2" aria-label="Milestones">
                        <h2 className="tk-section-title">Milestones</h2>
                        <TrophyCase
                            badges={user?.badges}
                            achievements={achievements}
                            achievementStats={achievementStats}
                            userName={user?.displayName || "Skin Seeker"}
                        />
                    </section>
                </div>
            </div>
        </div>
    );
}
