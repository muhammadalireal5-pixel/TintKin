import { redirect } from "next/navigation";
import OnboardingFlow from "@/app/components/OnboardingFlow";
import { NEW_ONBOARDING_ENABLED } from "@/app/lib/feature-flags";

export const metadata = {
  title: "Build your plan",
  description: "Tell us your biggest skin challenge and we'll build a plan around it. Free to start.",
  alternates: { canonical: "https://tint-kin.vercel.app/start" },
};

// Signed-in visitors are sent to their dashboard by proxy.js.
export default function StartPage() {
  if (!NEW_ONBOARDING_ENABLED) redirect("/sign-up");
  return <OnboardingFlow authed={false} />;
}
