"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Sun, Moon, ShieldCheck, ArrowRight, ScanFace } from "lucide-react";
import { RATING_LABELS } from "@/lib/constants/profile";
import KinChat from "./KinChat";

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI"];

function Chip({ children }) {
  return (
    <span className="inline-flex items-center rounded-full bg-white/18 px-3 py-1 text-xs sm:text-sm font-semibold text-white">
      {children}
    </span>
  );
}

function RatingTrack({ baseline, target }) {
  return (
    <div className="mt-2.5">
      <div className="flex items-center justify-between gap-1" role="img" aria-label={`From ${RATING_LABELS[baseline]} to ${RATING_LABELS[target]}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
            className={`h-2 flex-1 rounded-full ${n <= baseline ? "bg-accent" : "bg-line"} ${n === target ? "ring-2 ring-offset-1 ring-accent-deep" : ""}`}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted">
        <span>{RATING_LABELS[baseline]} now</span>
        <span className="font-semibold text-primary">Aim: {RATING_LABELS[target]}</span>
      </div>
    </div>
  );
}

function StepList({ title, icon: Icon, steps }) {
  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-semibold text-primary mb-1"><Icon size={15} className="text-accent" aria-hidden="true" /> {title}</p>
      <ul className="tk-rows">
        {steps.map((s) => (
          <li key={s.id}>
            <details className="group">
              <summary className="cursor-pointer list-none text-sm text-primary leading-snug flex items-start justify-between gap-2">
                <span>{s.text}</span>
                {s.why && <span className="text-[10px] font-semibold uppercase tracking-wide text-accent shrink-0 mt-0.5 group-open:hidden">why</span>}
              </summary>
              {s.why && <p className="text-xs text-muted mt-1.5 leading-relaxed">{s.why}</p>}
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

function safetyLine(profile) {
  if (profile.pregnant) return "Every step is pregnancy-safe. No retinoids or strong acids.";
  if (profile.avoidUnsafe) return "You skipped the pregnancy question, so we kept to gentle, pregnancy-safe steps.";
  if (profile.sensitivity === "high") return "Your skin reacts easily, so there are no strong actives. Gentle ingredients only.";
  return "Week 1 has no actives. After that, one new step at a time, and never two strong actives together.";
}

/**
 * The peak of the journey: one hero holds the plan summary and the single
 * primary action. Everything below it is flat sections on the page, then the
 * one Kin voice (the chat) for changes.
 */
export default function PlanReveal({ plan: initialPlan, profile, firstName }) {
  const [plan, setPlan] = useState(initialPlan);
  const [flash, setFlash] = useState(0);
  const [approved, setApproved] = useState(false);
  const cta = useRef(null);

  const onPlan = (next, changed) => {
    setPlan(next);
    if (changed) setFlash((f) => f + 1);
  };
  const onApprove = () => {
    setApproved(true);
    cta.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const phaseOf = (startDay) => plan.phases.find((p) => startDay >= p.startDay && startDay <= p.endDay);
  const coming = plan.upcoming.map((g) => ({
    key: g.startDay,
    label: `Day ${g.startDay} · ${phaseOf(g.startDay)?.name || "New"}`,
    steps: g.steps,
  }));

  const suggestions = [
    "Keep it simpler",
    "Go gentler on my skin",
    profile.concerns[1] ? `Focus more on ${profile.concerns[1].label.toLowerCase()}` : "Add one more step",
  ];

  return (
    <div className="tk-stack">
      <header className="tk-hero tk-pop p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-white/80">Your plan is ready</p>
        <h1 className="text-[1.75rem] sm:text-4xl font-semibold tracking-tight leading-tight mt-2">
          {firstName ? `${firstName}, here are your next 30 days` : "Here are your next 30 days"}
        </h1>
        <p className="text-sm sm:text-base text-white/90 mt-3 max-w-md leading-relaxed">{plan.summary}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Chip><span className="capitalize">{profile.skinType}</span>&nbsp;skin</Chip>
          <Chip>Sun type {ROMAN[profile.phototype] || "III"}</Chip>
          <Chip><span className="capitalize">{profile.sensitivity}</span>&nbsp;sensitivity</Chip>
          <Chip>{profile.routineTime === "quick" ? "Quick routine" : profile.routineTime === "full" ? "Full routine" : "Balanced routine"}</Chip>
        </div>
        <div ref={cta} className={`mt-6 inline-block rounded-full p-1 transition-shadow ${approved ? "ring-2 ring-white" : ""}`}>
          <Link href="/routine" className="tk-hero-btn px-7 text-base">
            Start my plan <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </header>

      <section className="tk-section" aria-labelledby="focus-title">
        <h2 id="focus-title" className="tk-section-title">What we&apos;ll work on</h2>
        <div className="tk-rows">
          {plan.progress.focus.map((f, i) => (
            <div key={f.metric}>
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-lg font-semibold text-primary leading-tight">{f.label}</p>
                <p className="text-xs font-semibold text-muted">{i === 0 ? "Top priority" : `Priority ${i + 1}`}</p>
              </div>
              <RatingTrack baseline={f.baseline} target={f.target} />
            </div>
          ))}
        </div>
      </section>

      <section key={flash} className={`tk-section ${flash ? "tk-flash rounded-2xl" : ""}`} aria-labelledby="day-title">
        <h2 id="day-title" className="tk-section-title">Your first day</h2>
        <div className="grid sm:grid-cols-2 gap-x-8 gap-y-5">
          <StepList title="Morning" icon={Sun} steps={plan.steps.am} />
          <StepList title="Evening" icon={Moon} steps={plan.steps.pm} />
        </div>
      </section>

      {coming.length > 0 && (
        <section className="tk-section" aria-labelledby="coming-title">
          <h2 id="coming-title" className="tk-section-title">One new step at a time</h2>
          <ul className="tk-rows">
            {coming.map((w) => (
              <li key={w.key}>
                <p className="text-sm font-semibold text-primary">{w.label}</p>
                <p className="text-sm text-muted leading-snug mt-0.5">
                  {w.steps.slice(0, 3).map((s) => s.text).join(" · ")}
                  {w.steps.length > 3 ? ` · +${w.steps.length - 3} more` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex items-start gap-3" aria-label="Safety">
        <ShieldCheck size={20} className="text-success shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-sm text-muted leading-relaxed"><strong className="text-primary">Built to be safe for you.</strong> {safetyLine(profile)}</p>
      </section>

      <KinChat
        plan={plan}
        onPlan={onPlan}
        onApprove={onApprove}
        suggestions={suggestions}
        intro="Anything you'd change? Tell me and I'll adjust the plan."
      />

      <Link href="/capture" className="mx-auto inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-primary transition-colors">
        <ScanFace size={15} aria-hidden="true" /> Add a baseline scan to measure progress in numbers (optional)
      </Link>
    </div>
  );
}
