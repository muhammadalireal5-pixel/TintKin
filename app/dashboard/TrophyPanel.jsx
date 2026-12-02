import Link from "next/link";
import { Trophy, ChevronRight } from "lucide-react";

/**
 * Milestone summary shown inside the streak panel. A plain component (no hooks)
 * so the dashboard can stream it in once the achievements have been worked out.
 */
export default function TrophyPanel({ trophies }) {
  if (!trophies) return null;
  return (
    <>
      {trophies?.totalCount > 0 && (
            <Link href="/progress" className="mt-2 flex items-center gap-2 rounded-xl bg-blush/70 px-3 py-2.5 text-sm text-primary hover:bg-blush transition-colors">
              <Trophy size={15} className="text-accent" />
              <span className="flex-1">{trophies.unlockedCount} of {trophies.totalCount} milestones reached</span>
              <ChevronRight size={15} className="text-muted" />
            </Link>
          )}
          {trophies?.next && (
            <div className="mt-2 rounded-xl bg-blush/70 px-3 py-2.5" aria-label="Next milestone">
              <p className="tk-eyebrow">Next up</p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-primary truncate">{trophies.next.title}</p>
                <p className="text-xs text-muted tabular-nums shrink-0">{trophies.next.progress}</p>
              </div>
              <span
                className="mt-1.5 block h-1.5 rounded-full bg-line overflow-hidden"
                role="progressbar"
                aria-label={`${trophies.next.title} progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={trophies.next.percent}
              >
                <span className="block h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${trophies.next.percent}%` }} />
              </span>
              <p className="mt-1.5 text-xs text-muted leading-snug">{trophies.next.description}</p>
            </div>
          )}
    </>
  );
}
