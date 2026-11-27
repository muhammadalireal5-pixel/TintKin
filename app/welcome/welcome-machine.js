/**
 * /welcome as one explicit state machine.
 *
 *   choice ──skip selfie──▶ building ──built──▶ built ──animation done──▶ reveal
 *                              │  ▲
 *                     buildFailed  retry
 *                              ▼  │
 *                              failed
 *
 * People who already have a scan start in `building` (no selfie question).
 * `built` means the plan is ready while the building animation finishes; the
 * building screen only reports "done" once the plan exists, so there is no
 * animation-before-plan case to remember. Out-of-phase events (a build that
 * resolves after a retry, a second "done") are ignored.
 */
export const WELCOME = Object.freeze({
  CHOICE: "choice",
  BUILDING: "building",
  FAILED: "failed",
  BUILT: "built",
  REVEAL: "reveal",
});

export const initialWelcome = (hasScan) => ({
  phase: hasScan ? WELCOME.BUILDING : WELCOME.CHOICE,
  plan: null,
  error: "",
});

export function welcomeReducer(state, action) {
  switch (action.type) {
    case "skipSelfie":
      return state.phase === WELCOME.CHOICE ? { ...state, phase: WELCOME.BUILDING } : state;
    case "built":
      return state.phase === WELCOME.BUILDING ? { ...state, phase: WELCOME.BUILT, plan: action.plan, error: "" } : state;
    case "buildFailed":
      return state.phase === WELCOME.BUILDING ? { ...state, phase: WELCOME.FAILED, error: action.error } : state;
    case "retry":
      return state.phase === WELCOME.FAILED ? { ...state, phase: WELCOME.BUILDING, error: "" } : state;
    case "animationDone":
      return state.phase === WELCOME.BUILT ? { ...state, phase: WELCOME.REVEAL } : state;
    default:
      return state;
  }
}
