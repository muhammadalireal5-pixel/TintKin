import Link from "next/link";
import { Sparkles, Sun, Moon } from "lucide-react";

/**
 * Shown wherever a plan would be but the person has not built one yet.
 * It never builds anything by itself: the plan is made on /welcome, after the
 * person chooses (selfie or not), so nobody lands on a plan they did not ask for.
 * It is the screen's single hero: a skeleton of what is coming plus one button.
 */
export default function PlanBuilder({ compact = false }) {
  return (
    <section className={`tk-hero ${compact ? "p-5" : "p-6 sm:p-8"}`} aria-label="Your plan">
      <div className="relative z-10 max-w-lg">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/80">
          <Sparkles size={14} aria-hidden="true" /> Your plan
        </span>
        <h2 className="text-2xl sm:text-3xl font-semibold mt-2 leading-snug">Build your plan first</h2>
        <p className="text-sm text-white/85 mt-1.5">
          Your morning and evening steps, check-ins and progress appear here once it is built. It takes a few seconds.
        </p>

        {/* Skeleton of what is coming, so the page is not blank. */}
        <div className="mt-5 grid grid-cols-2 gap-5" aria-hidden="true">
          {[{ Icon: Sun, label: "Morning" }, { Icon: Moon, label: "Evening" }].map(({ Icon, label }) => (
            <div key={label}>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white/80"><Icon size={13} /> {label}</p>
              <div className="mt-2 space-y-2">
                {["w-full", "w-4/5", "w-3/5"].map((w) => (
                  <div key={w} className="flex items-center gap-2">
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white/40 shrink-0" />
                    <span className={`h-2 rounded-full bg-white/25 ${w}`} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <Link href="/welcome" className="tk-hero-btn mt-6 w-full sm:w-auto">Build my plan</Link>
      </div>
    </section>
  );
}
