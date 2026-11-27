import Link from "next/link";
import { ScanFace } from "lucide-react";
import RatingsForm from "./RatingsForm";

/**
 * The next check-in. When due it is the page's one prompt: a 30-second
 * self-rating, with an optional scan for measured numbers. When not due it is a
 * single quiet line (the plan header also shows the countdown).
 */
export default function CheckInCard({ plan }) {
  const next = plan.nextCheckIn;

  if (!next) {
    return (
      <p className="text-sm text-muted" aria-label="Check-ins">
        {plan.expired ? "All check-ins done. Your 30 days are complete." : "All check-ins done. Keep following your routine to the end of your plan."}
      </p>
    );
  }

  const daysAway = Math.max(0, next.day - plan.day);

  const rated = plan.progress.focus.some((f) => f.scale === "rating");
  if (next.isDue && rated) {
    return (
      <div className="flex flex-col gap-2">
        <RatingsForm plan={plan} title={`Day ${next.day} check-in: how is your skin?`} />
        <Link href="/capture" className="inline-flex items-center justify-center gap-1.5 min-h-11 text-sm font-semibold text-accent-deep hover:text-accent">
          <ScanFace size={16} aria-hidden="true" /> Add a progress scan too (optional)
        </Link>
      </div>
    );
  }

  if (next.isDue) {
    return (
      <section className="tk-card p-5" aria-label="Check-in due">
        <p className="text-[15px] font-semibold text-primary">Check-in due</p>
        <p className="text-sm text-muted mt-0.5">One scan in good, even light shows your progress against your aim.</p>
        <Link href="/capture" className="tk-pill-btn tk-btn-primary w-full mt-4"><ScanFace size={16} /> Do my check-in scan</Link>
      </section>
    );
  }

  return (
    <p className="text-sm text-muted" aria-label="Next check-in">
      Next check-in {daysAway === 0 ? "is today" : daysAway === 1 ? "is tomorrow" : `in ${daysAway} days`} (day {next.day}). It takes 30 seconds.
    </p>
  );
}
