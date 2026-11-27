import OnboardingFlow from "@/app/components/OnboardingFlow";
import { NEW_ONBOARDING_ENABLED } from "@/app/lib/feature-flags";

export default function OnboardingPage() {
  return <OnboardingFlow authed v2={NEW_ONBOARDING_ENABLED} />;
}
