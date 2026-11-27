import { getLatestData } from "@/app/lib/actions";
import { getActivePlan } from "@/app/lib/plan-actions";
import PageHeader from "@/app/components/ui/PageHeader";
import RoutineToday from "./RoutineToday";
import PlanHeader from "@/app/plan/PlanHeader";
import PlanAim from "@/app/plan/PlanAim";
import PickedForYou from "@/app/plan/PickedForYou";
import CheckInCard from "@/app/plan/CheckInCard";
import CheckInReview from "@/app/plan/CheckInReview";
import RatingsForm from "@/app/plan/RatingsForm";
import PlanBuilder from "@/app/plan/PlanBuilder";
import NextPlanCard from "@/app/plan/NextPlanCard";
import ProfileUpdateBanner from "@/app/dashboard/ProfileUpdateBanner";
import ReadinessCard from "@/app/plan/ReadinessCard";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Your Plan",
    description: "Your personalised 30-day skin plan: morning and evening steps, check-ins, progress and product picks.",
    robots: { index: false, follow: false },
};

export default async function RoutinePage({ searchParams }) {
    const { tab } = await searchParams;
    // Never throws: a failed plan load just means "no plan to show yet".
    const [latest, planRes] = await Promise.all([getLatestData(null, { selfieLimit: 1 }), getActivePlan()]);
    const { user, latestSelfie, latestAnalyzedSelfie, todayRoutineLog, recommendedProducts } = latest;

    const source = latestAnalyzedSelfie || latestSelfie || {};
    const { facialWorkout } = source;

    const plan = planRes?.success ? planRes.plan : null;

    // Only picks made for this person count; there is no generic starter list here.
    const products = Array.isArray(recommendedProducts) ? recommendedProducts : [];
    const routineProps = {
        completedAm: todayRoutineLog?.amCompleted || [],
        completedPm: todayRoutineLog?.pmCompleted || [],
        initialTab: tab === "pm" ? "pm" : tab === "am" ? "am" : null,
        products,
        facialWorkout: facialWorkout || "",
        workoutDone: Boolean(todayRoutineLog?.workoutDone),
    };

    // One prompt at a time, by priority; the rest wait their turn.
    let banner = null;
    if (plan) {
        switch (plan.prompt) {
            case "ratings": banner = <RatingsForm plan={plan} title="Your scan is in. How does your skin feel?" cta="Save my ratings" />; break;
            case "review": banner = <CheckInReview />; break;
            case "next_plan": banner = <NextPlanCard />; break;
            case "check_in": banner = <CheckInCard plan={plan} />; break;
            default: if (!user?.skinProfile?.concerns?.length) banner = <ProfileUpdateBanner />;
        }
    }

    return (
        <div className="tk-container pt-1 sm:pt-4 pb-10">
            <PageHeader title="Plan" subtitle="Today's steps, adjusted at every check-in." />

            {plan ? (
                <div className="tk-plan-layout flex flex-col gap-6 xl:grid xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] xl:gap-x-8 xl:items-start">
                    {banner}
                    <div className="tk-plan-session min-w-0">
                        <RoutineToday
                            amRoutine={plan.steps.am}
                            pmRoutine={plan.steps.pm}
                            newStepIds={plan.newStepIds}
                            offSteps={plan.coach?.off ?? []}
                            planDay={plan.day}
                            planLength={plan.durationDays}
                            coached={Boolean(plan.coach) && !plan.expired}
                            {...routineProps}
                        >
                            {!plan.expired && <ReadinessCard coach={plan.coach} />}
                        </RoutineToday>
                    </div>
                    <div className="tk-plan-context tk-stack min-w-0">
                        <PlanHeader plan={plan} />
                        <PlanAim progress={plan.progress} />
                        <PickedForYou products={products} />
                    </div>
                </div>
            ) : (
                <PlanBuilder />
            )}
        </div>
    );
}
