/**
 * The "I commit" button as one explicit state machine.
 *
 *   idle ──press──▶ holding ──release──▶ idle
 *     │                │
 *     └──── commit ────┴──▶ committed ──failed (save error)──▶ idle
 *
 * `commit` is reachable from `holding` (the ring filled) and from `idle` (the
 * "tap to commit instead" link). Once committed, nothing but `failed` leaves
 * the phase, which is what makes a second commit or a stray release harmless.
 * Pure: timers, haptics and the flood origin (a DOM measurement taken by the
 * caller and passed in) stay in the component.
 */
export const COMMIT = Object.freeze({
  IDLE: "idle",
  HOLDING: "holding",
  COMMITTED: "committed",
});

export const initialCommit = Object.freeze({ phase: COMMIT.IDLE, progress: 0, fx: null });

export function commitReducer(state, action) {
  const { phase } = state;
  switch (action.type) {
    case "press":
      return phase === COMMIT.IDLE ? { ...state, phase: COMMIT.HOLDING, progress: 0 } : state;
    case "progress":
      return phase === COMMIT.HOLDING ? { ...state, progress: Math.min(1, Math.max(0, action.value)) } : state;
    case "release":
      return phase === COMMIT.HOLDING ? { ...state, phase: COMMIT.IDLE, progress: 0 } : state;
    case "commit":
      return phase === COMMIT.COMMITTED ? state : { ...state, phase: COMMIT.COMMITTED, progress: 1, fx: action.fx ?? null };
    case "failed":
      return phase === COMMIT.COMMITTED ? { ...initialCommit } : state;
    default:
      return state;
  }
}
