/**
 * One progress bar for the whole first-run journey (questions, commit, account,
 * plan), so the person always sees how close they are. `value` is 0..1 of the
 * journey, `label` is the screen reader text. Fill animates with transform
 * only and is static under prefers-reduced-motion.
 */
export const JOURNEY = { questions: 0.8, commit: 0.88, account: 0.94, plan: 1 };

export default function JourneyProgress({ value, label = "Progress", className = "" }) {
  const v = Math.min(1, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={`h-1.5 w-full overflow-hidden rounded-full bg-line ${className}`}
    >
      <div
        className="h-full w-full origin-left rounded-full bg-accent transition-transform duration-500 ease-out motion-reduce:transition-none"
        style={{ transform: `scaleX(${v})` }}
      />
    </div>
  );
}
