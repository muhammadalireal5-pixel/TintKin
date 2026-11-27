import { Suspense } from "react";
import { getLatestData, getReportStatus } from "@/app/lib/actions";
import { getActivePlan } from "@/app/lib/plan-actions";
import WeekDots from "@/app/plan/WeekDots";
import NextActionHero from "./NextActionHero";
import BannerQueue from "./BannerQueue";
import FirstWeekChecklist from "./FirstWeekChecklist";
import AnnouncementModal from "./AnnouncementModal";
import PlanLengthModal from "./PlanLengthModal";
import { CURRENT_ANNOUNCEMENT, shouldShowAnnouncement } from "@/lib/constants/announcements";
import RadarChartClient from "./RadarChartClient";
import { ComponentErrorFallback } from "@/app/components/ComponentErrorFallback";
import LocationPrompt from "./LocationPrompt";
import EmailVerificationBanner from "./EmailVerificationBanner";
import ReportReadyPrompt from "./ReportReadyPrompt";
import StreakPhotoBanner from "./StreakPhotoBanner";
import TodayView from "./TodayView";
import ReportStatusSeed from "./ReportStatusSeed";
import TrophyPanel from "./TrophyPanel";
import MilestoneToasts from "./MilestoneToasts";
import { HeroSkeleton } from "./DashboardSkeletons";
import MirrorCheck from "./MirrorCheck";
import EarnedScanCard from "./EarnedScanCard";
import ScanInvite from "./ScanInvite";
import ProfileUpdateBanner from "./ProfileUpdateBanner";
import ProfileV2Banner from "./ProfileV2Banner";
import FreshnessPrompt from "./FreshnessPrompt";
import { getFreshnessPrompt, answersFromLog } from "@/lib/checkin/freshness";
import { buildSkinSummary } from "./skin-summary";
import { EMAIL_VERIFICATION_ENABLED, NEW_ONBOARDING_ENABLED } from "@/app/lib/feature-flags";

export const dynamic = "force-dynamic";

const DASHBOARD_SELFIE_LIMIT = 20;

/** The hero needs the coach-synced plan (the slowest read), so it streams in after the rest. */
async function HeroSlot({ planPromise, steps }) {
    const planRes = await planPromise.catch(() => null);
    const plan = planRes?.success ? planRes.plan : null;
    const heroPlan = plan
        ? {
              expired: Boolean(plan.expired),
              prompt: plan.prompt,
              monthIndex: plan.monthIndex,
              totalMonths: plan.totalMonths,
              day: plan.day,
              durationDays: plan.durationDays,
              phaseName: plan.phase?.name || "",
              am: steps.am,
              pm: steps.pm,
          }
        : null;
    return <NextActionHero plan={heroPlan} />;
}

/** Milestones are worked out in parallel and only shown inside the streak panel. */
async function TrophiesSlot({ achievementsPromise }) {
    const result = await achievementsPromise.catch(() => null);
    return <TrophyPanel trophies={result?.achievementStats ?? null} />;
}

async function MilestonesSlot({ achievementsPromise }) {
    const result = await achievementsPromise.catch(() => null);
    return <MilestoneToasts titles={result?.newlyUnlockedTitles ?? []} />;
}

async function DashboardContent() {
    // Everything starts at once. The page paints as soon as the core data is in;
    // the coach-synced plan (hero) and the achievements stream in behind it.
    const latestP = getLatestData(null, { selfieLimit: DASHBOARD_SELFIE_LIMIT, deferAchievements: true });
    const planPromise = getActivePlan();
    planPromise.catch(() => {}); // handled in HeroSlot; avoids an unhandled-rejection warning meanwhile
    const [latest, reportStatus] = await Promise.all([latestP, getReportStatus()]);
    const { user, latestSelfie, latestAnalyzedSelfie, allSelfies, realAge, weeklyAverage, todayRoutineLog, todayRoutine, activity, lifestyleLogs, mirror, planPreview, achievementsPromise } = latest;
    // The unsynced view is enough for everything except the hero: day counts, baseline and focus don't depend on ladder steps.
    const plan = planPreview;

    // Today's step counts come from the plan when there is one (not the scan).
    const sourceData = { ...(latestAnalyzedSelfie || latestSelfie || {}), amRoutine: plan ? todayRoutine.am : [], pmRoutine: plan ? todayRoutine.pm : [] };
    const summary = buildSkinSummary({
        user,
        sourceData,
        latestSelfie,
        allSelfies,
        realAge,
        weeklyAverage,
        todayRoutineLog,
        activity,
        reportReady: Boolean(reportStatus?.ready),
    });

    const hasProfile = Boolean(user?.skinProfile?.concerns?.length);
    const freshness = getFreshnessPrompt({
        accountCreatedAt: user?.createdAt,
        profileRefreshedAt: user?.skinProfile?.refreshedAt,
        lastCheckInAt: lifestyleLogs?.[0]?.date,
        hasProfile,
    });
    const freshnessInitial = freshness
        ? {
              sleep: user.skinProfile.sleep,
              stress: user.skinProfile.stress,
              outdoor: user.skinProfile.outdoor,
              smoker: typeof user.skinProfile.smoker === "boolean" ? user.skinProfile.smoker : undefined,
              ...answersFromLog(lifestyleLogs?.[0]),
          }
        : {};

    const sinceStart = plan && typeof plan.baseline?.overallScore === "number"
        ? { score: plan.baseline.overallScore }
        : null;

    // Accounts from before plans could run for months were never asked how long.
    // A pop-up offers the upgrade; `modal` below keeps it off the "what's new" note.
    const needsLength = Boolean(user?.skinProfile?.concerns?.length) && !user.skinProfile.planMonths;
    const firstWeekItems = plan && plan.day <= 14
        ? [
            { label: "Tell us about your skin", done: true },
            { label: "Get your 30-day plan", done: true },
            { label: "Tick your first routine step", done: (user?.routineDays || 0) > 0, href: "/routine", hint: "Tap a step on your plan once you have done it." },
            { label: "Try a product check", done: (user?.badges || []).includes("ingredient_alchemist"), href: "/products", hint: "Snap a label to see if it fits your plan. Takes a minute." },
            { label: "Ask Kin a question", done: (user?.badges || []).includes("kin_asked"), hint: "Tap Kin, then Ask Kin, and ask anything about your skin." },
            {
                label: "Do your week-1 check-in",
                done: plan.checkIns[0]?.status === "done",
                href: plan.nextCheckIn?.isDue ? "/capture" : "/routine",
                hint: plan.nextCheckIn?.isDue ? "It's ready: one scan shows your first change." : "On day 7, one scan shows your first change.",
            },
        ]
        : null;
    // Gone for good once every step is ticked.
    const firstWeek = firstWeekItems && !firstWeekItems.every((i) => i.done) ? firstWeekItems : null;

    // Modals never show together, and never over a banner.
    const modal = shouldShowAnnouncement(user) ? "announcement" : needsLength ? "planLength" : null;

    // One banner at a time. Eligible banners in priority order; BannerQueue shows
    // the first one not dismissed on this device and the rest wait.
    const locationEligible = !(user?.locationPromptDismissed || !user?.onboardingComplete || !user?.lastUploadDate || user?.location?.city || user?.location?.lat != null);
    const bannerItems = modal ? [] : [
        EMAIL_VERIFICATION_ENABLED && user?.emailVerified === false && { id: "email", node: <EmailVerificationBanner user={user} /> },
        !hasProfile && { id: "profileUpdate", node: <ProfileUpdateBanner /> },
        NEW_ONBOARDING_ENABLED && hasProfile && (user.profileVersion ?? 1) < 2 && { id: "profileV2", node: <ProfileV2Banner /> },
        freshness && { id: "freshness", node: <FreshnessPrompt kind={freshness.kind} fields={freshness.fields} initial={freshnessInitial} /> },
        locationEligible && { id: "location", node: <LocationPrompt user={user} /> },
        reportStatus?.ready && { id: "report", node: <ReportReadyPrompt status={reportStatus} /> },
        mirror?.earnedScan && { id: "earnedScan", node: <EarnedScanCard mirror={mirror} /> },
        latestSelfie?.isAnalyzed === false && { id: "streakPhoto", node: <StreakPhotoBanner latestSelfie={latestSelfie} user={user} /> },
    ].filter(Boolean);

    const stepsTotal = summary.plan.amTotal + summary.plan.pmTotal;
    const weekData = activity ? { steps: activity.weekSteps, todayIndex: activity.weekTodayIndex } : null;

    return (
        <div className="tk-container pt-1 sm:pt-4 pb-10">
            <ReportStatusSeed status={reportStatus} />
            <Suspense fallback={null}>
                <MilestonesSlot achievementsPromise={achievementsPromise} />
            </Suspense>
            {modal === "announcement" && <AnnouncementModal id={CURRENT_ANNOUNCEMENT.id} />}
            {modal === "planLength" && <PlanLengthModal />}
            <TodayView
                data={summary}
                sinceStart={sinceStart}
                // Extras appear once the user has shown up a few times.
                showLeaderboard={(user?.routineDays || 0) >= 3}
                banner={bannerItems.length > 0 ? <BannerQueue items={bannerItems} /> : null}
                hero={
                    <Suspense fallback={<HeroSkeleton />}>
                        <HeroSlot planPromise={planPromise} steps={{ am: { done: summary.plan.amDone, total: summary.plan.amTotal }, pm: { done: summary.plan.pmDone, total: summary.plan.pmTotal } }} />
                    </Suspense>
                }
                trophiesSlot={
                    <Suspense fallback={null}>
                        <TrophiesSlot achievementsPromise={achievementsPromise} />
                    </Suspense>
                }
                weekRow={plan && weekData && stepsTotal > 0 ? (
                    <section aria-label="This week">
                        <h3 className="text-[15px] font-semibold text-primary mb-3">This week</h3>
                        <WeekDots week={weekData} stepsTotal={stepsTotal} />
                    </section>
                ) : null}
                mirror={plan ? <MirrorCheck initial={todayRoutineLog?.mirror ?? null} /> : null}
                checklist={firstWeek ? <FirstWeekChecklist items={firstWeek} /> : null}
                focus={plan?.progress?.focus || null}
                scanInvite={latestSelfie ? null : <ScanInvite />}
                radar={sourceData.scores ? (
                    <ComponentErrorFallback title="Radar Chart">
                        <RadarChartClient scores={sourceData.scores} />
                    </ComponentErrorFallback>
                ) : null}
            />
        </div>
    );
}

export default async function DashboardPage() {
    return DashboardContent();
}
