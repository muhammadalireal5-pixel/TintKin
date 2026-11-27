import { redirect } from "next/navigation";
import { getAuthenticatedUser, findSessionUser, SESSION_EXPIRED_PATH } from "@/app/lib/auth-server";
import { connectDb } from "@/app/lib/mongoose";
import { findActivePlan } from "@/app/lib/plan";
import { journeyStage, routeForStage } from "@/lib/journey";

export const metadata = {
  title: "Get Started",
  description: "Set up your TintKin profile to get personalized skincare insights.",
  robots: {
    index: false,
    follow: false,
  },
};

export const dynamic = "force-dynamic";

export default async function OnboardingLayout({ children }) {
    let decoded;
    try {
      decoded = await getAuthenticatedUser();
    } catch (e) {
      redirect("/sign-in");
    }
    if (!decoded) redirect("/sign-in");

    await connectDb();
    const user = await findSessionUser(decoded);
    if (!user) redirect(SESSION_EXPIRED_PATH);
    if (user.onboardingComplete) {
        // Answers are saved: send them to where they belong (the plan-building
        // screen if they never built one, otherwise home), not back into the questions.
        const plan = await findActivePlan(user._id).catch(() => null);
        redirect(routeForStage(journeyStage({ onboardingComplete: true, hasPlan: Boolean(plan) })));
    }
    
    return <>{children}</>;
}
