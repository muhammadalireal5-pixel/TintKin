// Placeholders that mirror the real Today screen's structure and sizes, so
// content arriving later fills a space that is already there.

const bar = "bg-white/25 animate-pulse rounded-full";
const block = "bg-blush animate-pulse";

/** Same box as NextActionHero (same min-height, same radius and gradient). */
export function HeroSkeleton() {
  return (
    <section className="tk-hero p-5 sm:p-7 min-h-[11.5rem] sm:min-h-[13rem]" aria-hidden="true">
      <div className={`h-3 w-44 ${bar}`} />
      <div className="mt-3 h-8 w-56 rounded-xl bg-white/25 animate-pulse" />
      <div className={`mt-3 h-3.5 w-40 ${bar}`} />
      <div className="mt-6 h-11 w-full sm:w-44 rounded-full bg-white/30 animate-pulse" />
    </section>
  );
}

function SectionSkeleton({ rows = 3 }) {
  return (
    <div className="tk-section" aria-hidden="true">
      <div className={`h-4 w-24 rounded-full ${block}`} />
      <div className="mt-3 flex flex-col gap-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className={`h-5 w-5 rounded-md ${block}`} />
            <div className="flex-1 space-y-1.5">
              <div className={`h-3.5 w-2/5 rounded-full ${block}`} />
              <div className={`h-3 w-3/5 rounded-full ${block}`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The whole Today screen, in the same two-column arrangement as TodayView. */
export default function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6 lg:gap-8" aria-busy="true" aria-label="Loading your dashboard">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className={`h-3.5 w-24 rounded-full ${block}`} />
            <div className={`h-8 w-44 rounded-xl ${block}`} />
          </div>
          <div className={`h-7 w-32 rounded-full ${block}`} />
        </div>
        <HeroSkeleton />
      </div>
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-x-12 lg:items-start">
        <div className="tk-stack min-w-0">
          <SectionSkeleton rows={3} />
          <div className="tk-section" aria-hidden="true">
            <div className={`h-4 w-28 rounded-full ${block}`} />
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className={`h-14 rounded-xl ${block}`} />
              <div className={`h-14 rounded-xl ${block}`} />
            </div>
            <div className="mt-4 flex flex-col gap-3">
              {[1, 2, 3, 4].map((i) => <div key={i} className={`h-4 rounded-full ${block}`} />)}
            </div>
          </div>
        </div>
        <div className="tk-stack min-w-0">
          <SectionSkeleton rows={4} />
        </div>
      </div>
    </div>
  );
}
