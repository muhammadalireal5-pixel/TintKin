/**
 * Where a signed-in person is in the first-run journey, in one place.
 *
 *   needs_onboarding ──(answers saved)──▶ needs_plan ──(plan built)──▶ active
 *
 * `active` includes an expired plan: they have one, and /routine handles
 * "choose next month". Every gate that asks "where should this person be?"
 * (layouts, pages, server actions) uses this instead of re-deriving it from
 * onboardingComplete and a plan lookup, so the answers cannot disagree.
 */
export const STAGE = Object.freeze({
  NEEDS_ONBOARDING: "needs_onboarding",
  NEEDS_PLAN: "needs_plan",
  ACTIVE: "active",
});

export const ONBOARDING_PATH = "/onboarding";
export const WELCOME_PATH = "/welcome"; // selfie choice, building, plan reveal
export const HOME_PATH = "/dashboard";

export function journeyStage({ onboardingComplete, hasPlan }) {
  if (!onboardingComplete) return STAGE.NEEDS_ONBOARDING;
  return hasPlan ? STAGE.ACTIVE : STAGE.NEEDS_PLAN;
}

/** The page a person in this stage belongs on. */
export function routeForStage(stage) {
  switch (stage) {
    case STAGE.NEEDS_ONBOARDING: return ONBOARDING_PATH;
    case STAGE.NEEDS_PLAN: return WELCOME_PATH;
    default: return HOME_PATH;
  }
}
