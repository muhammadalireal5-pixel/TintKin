"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ArrowRight, Check } from "lucide-react";

const noopSubscribe = () => () => {};
// "am" until the browser says otherwise, so server and hydration agree.
const periodNow = () => (new Date().getHours() >= 14 ? "pm" : "am");

/**
 * The one loud element on Today: the single next best action. In order:
 * build the plan, finish a plan month, do the due check-in, tick the next
 * routine step (morning before 2pm, evening after), or "all done".
 */
export default function NextActionHero({ plan }) {
  const hourPeriod = useSyncExternalStore(noopSubscribe, periodNow, () => "am");

  if (!plan) {
    return (
      <section data-tour="plan-card" aria-label="Next step" className="tk-hero p-5 sm:p-7 min-h-[11.5rem] sm:min-h-[13rem]">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-white/80">Start here</p>
        <h2 className="mt-1.5 text-2xl sm:text-3xl font-semibold leading-tight">Build your plan</h2>
        <p className="mt-2 text-sm sm:text-base text-white/85 max-w-md">
          Your morning and evening steps, check-ins and progress appear here once it is built. It takes a few seconds.
        </p>
        <Link href="/welcome" className="tk-hero-btn mt-5 w-full sm:w-auto">Build my plan <ArrowRight size={16} /></Link>
      </section>
    );
  }

  const { am, pm } = plan;
  const left = am.total - am.done + (pm.total - pm.done);
  const eyebrow = `${plan.totalMonths > 1 ? `Month ${plan.monthIndex}/${plan.totalMonths} · ` : ""}Day ${plan.day} of ${plan.durationDays} · ${plan.phaseName}`;

  let title;
  let sub = null;
  let cta;
  let href = "/routine";
  let progress = null;

  if (plan.prompt === "ratings") {
    title = "How does your skin feel?";
    sub = "Your scan is in. Rate a few things so your plan can adjust.";
    cta = "Rate my skin";
  } else if (plan.prompt === "review") {
    title = "Your check-in review is ready";
    sub = "See what your plan changed after your last check-in.";
    cta = "See my review";
  } else if (plan.prompt === "next_plan") {
    title = `Month ${plan.monthIndex} is complete`;
    sub = "Review how it went and choose what comes next.";
    cta = "Review my plan";
  } else if (plan.prompt === "check_in") {
    title = "Your check-in is ready";
    sub = "Rate how your skin feels. It takes 30 seconds and shows what your plan has changed.";
    cta = "Do my check-in";
  } else if (left > 0) {
    const amPending = am.total > am.done;
    const pmPending = pm.total > pm.done;
    const period = hourPeriod === "pm" ? (pmPending ? "pm" : "am") : amPending ? "am" : "pm";
    const side = period === "am" ? am : pm;
    const name = period === "am" ? "Morning" : "Evening";
    title = `${name} routine`;
    sub = `Step ${side.done + 1} of ${side.total}`;
    cta = side.done > 0 ? "Continue" : "Start";
    href = `/routine?tab=${period}`;
    progress = { done: side.done, total: side.total, label: `${name} progress` };
  } else {
    title = "Today's routine is done";
    sub = "Nothing left until tomorrow. Your streak is safe.";
    cta = "See today's plan";
  }

  return (
    <section data-tour="plan-card" aria-label="Next step" className="tk-hero p-5 sm:p-7 min-h-[11.5rem] sm:min-h-[13rem]">
      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-white/80">{eyebrow}</p>
      <h2 className="mt-1.5 text-2xl sm:text-3xl font-semibold leading-tight flex items-center gap-2">
        {left === 0 && plan.prompt === "none" && <Check size={24} strokeWidth={3} aria-hidden="true" />}
        {title}
      </h2>
      {sub && <p className="mt-1 text-sm sm:text-base text-white/85">{sub}</p>}
      {progress && (
        <span
          className="mt-4 flex gap-1.5"
          role="progressbar"
          aria-label={progress.label}
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.done}
        >
          {Array.from({ length: progress.total }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i < progress.done ? "bg-white" : "bg-white/30"}`} />
          ))}
        </span>
      )}
      <Link href={href} className="tk-hero-btn mt-5 w-full sm:w-auto">{cta} <ArrowRight size={16} /></Link>
    </section>
  );
}
