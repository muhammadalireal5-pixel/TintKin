import Link from "next/link";
import GuestProductCheck from "./GuestProductCheck";
import { NEW_ONBOARDING_ENABLED } from "./lib/feature-flags";
import {
  ScanFace,
  FlaskConical,
  CalendarCheck,
  HeartPulse,
  PlayCircle,
  Sun,
  Moon,
  Sparkles,
  Smile,
  Check,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";

const LEAD = [
  { icon: CalendarCheck, title: "A plan built for your skin", desc: "From your goal, skin type and safety answers. Actives start slowly and step up only when your skin is ready." },
  { icon: HeartPulse, title: "Adapts when your skin reacts", desc: "Log a tingle and tomorrow changes: actives rest for three days, then restart one step lower." },
];

const MORE = [
  { icon: PlayCircle, title: "Guided sessions", desc: "Step cards, timers and voice, a few minutes each, with a reason for every step." },
  { icon: ScanFace, title: "Progress you can trust", desc: "A one-tap mirror check daily. Feel good five days out of seven and you earn a scan to prove it." },
  { icon: FlaskConical, title: "Product check", desc: "Paste the ingredients or snap the label to see how it fits your plan." },
  { icon: Sparkles, title: "What-If simulator", desc: "Preview a year of sticking with your routine, on your own photo." },
];

const STEPS = [
  { n: "1", title: "Scan your baseline", desc: "A filter-free selfie measures where your skin starts." },
  { n: "2", title: "Follow today's session", desc: "A few guided minutes morning and evening, built around your skin." },
  { n: "3", title: "Your plan adapts", desc: "How your skin feels shapes tomorrow. Nothing steps up until it is ready." },
  { n: "4", title: "Measure the change", desc: "Scheduled and earned scans show what is really improving." },
];

const FOCUS = [
  { label: "Radiance", from: 48, now: 53, aim: 56, pct: 62 },
  { label: "Even tone", from: 55, now: 57, aim: 60, pct: 40 },
];

const PLAN = [
  { label: "Morning session", icon: Sun },
  { label: "Evening session", icon: Moon },
  { label: "Mirror check", icon: Smile },
  { label: "Earned scan", icon: ScanFace },
];

export function HeroSection() {
  // The goal-first flow starts before sign-up; with it off, sign-up comes first as before.
  const startHref = NEW_ONBOARDING_ENABLED ? "/start" : "/sign-up";
  return (
    <div className="flex flex-col flex-1 selection:bg-accent-soft">
      {/* Hero */}
      <section className="tk-page relative overflow-hidden">
        <div className="tk-container grid lg:grid-cols-2 items-center gap-10 lg:gap-14 py-10 sm:py-14 lg:py-20">
          <div className="text-center lg:text-left">
            <p className="tk-anim-1 tk-chip mb-5 mx-auto lg:mx-0 w-fit">Your daily skin coach</p>

            <h1 className="tk-anim-2 text-4xl sm:text-5xl lg:text-6xl font-semibold leading-[1.08] tracking-tight text-primary mb-4 lg:mb-6">
              Your skin has a goal. We have the <span className="text-accent">game plan</span>.
            </h1>

            <p className="tk-anim-3 text-base sm:text-lg text-muted leading-relaxed max-w-xl mb-8 mx-auto lg:mx-0">
              A routine that fits your skin, a reason for every step, and progress you can trust. Kin coaches you through each session and adjusts tomorrow to how your skin feels today.
            </p>

            <div className="tk-anim-4 flex flex-col sm:flex-row items-center gap-3 justify-center lg:justify-start">
              <Link href={startHref} className="tk-pill-btn tk-btn-primary gap-2 w-full sm:w-auto">
                Build my free plan
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </Link>
              <Link href="/sign-in" className="tk-pill-btn tk-btn-ghost w-full sm:w-auto">
                I already have an account
              </Link>
            </div>
          </div>

          <HeroArt />
        </div>
      </section>

      {/* Lead features, next to the app */}
      <section className="tk-container py-12 sm:py-20" aria-labelledby="features-title">
        <div className="grid lg:grid-cols-[1.1fr_1fr] items-center gap-12 lg:gap-16">
          <div>
            <h2 id="features-title" className="text-3xl sm:text-4xl font-semibold tracking-tight text-primary mb-3">A coach that adapts, not just a score</h2>
            <p className="text-muted leading-relaxed max-w-xl">It starts gently, steps up when your skin is ready, and backs off the moment it says so.</p>
            <div className="mt-8 space-y-7 max-w-xl">
              {LEAD.map(({ icon: Icon, title, desc }) => (
                <div key={title} className="flex gap-4">
                  <span className="tk-icon-circle w-11 h-11 shrink-0"><Icon className="w-5 h-5" aria-hidden="true" /></span>
                  <div>
                    <h3 className="text-lg font-semibold text-primary">{title}</h3>
                    <p className="text-sm text-muted leading-relaxed mt-1">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <PhonePreview />
        </div>

        <div className="tk-section mt-14 sm:mt-20 max-w-2xl">
          <h3 className="tk-section-title">And the rest of your toolkit</h3>
          <ul className="tk-rows">
            {MORE.map(({ icon: Icon, title, desc }) => (
              <li key={title} className="flex items-start gap-3.5">
                <Icon className="w-5 h-5 mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                <p className="text-sm text-muted leading-relaxed"><strong className="text-primary font-semibold">{title}.</strong> {desc}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* How it works */}
      <section className="bg-blush/60 border-y border-line" aria-labelledby="how-title">
        <div className="tk-container py-12 sm:py-16">
          <h2 id="how-title" className="text-3xl sm:text-4xl font-semibold tracking-tight text-primary mb-8 sm:mb-10">How it works</h2>
          <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-8">
            {STEPS.map((s) => (
              <li key={s.n} className="border-t-2 border-accent/40 pt-3">
                <span className="text-4xl font-semibold text-accent/60 tabular-nums">{s.n}</span>
                <h3 className="text-lg font-semibold text-primary mt-1">{s.title}</h3>
                <p className="text-sm text-muted leading-relaxed mt-1">{s.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <GuestProductCheck />

      {/* Final call */}
      <section className="tk-container py-12 sm:py-16">
        <div className="tk-hero p-8 sm:p-12 text-center">
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight mb-3">Start coaching your skin</h2>
          <p className="text-white/90 max-w-xl mx-auto mb-7 leading-relaxed">
            Free includes your adaptive plan, guided daily sessions, 2 scans and 3 product checks a month. Upgrade from $8 a month for more. Cancel anytime.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 items-center justify-center">
            <Link href={startHref} className="tk-hero-btn w-full sm:w-auto px-8 text-base">Build my free plan</Link>
            <Link href="/pricing" className="text-sm font-semibold text-white underline underline-offset-4 py-2">See pricing</Link>
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * Hero picture: a face in a sheet mask, a few question marks floating around
 * it (the "what does my skin need?" moment) and a goal card whose checkbox
 * ticks itself. Purely decorative, so hidden from screen readers.
 */
function HeroArt() {
  return (
    <div className="tk-anim-5 flex justify-center" aria-hidden="true">
      <div className="relative w-full max-w-[340px] aspect-square">
        <svg viewBox="0 0 320 320" className="absolute inset-0 w-full h-full">
          <circle cx="160" cy="165" r="148" className="fill-accent-soft" />
          <ellipse cx="160" cy="170" rx="82" ry="102" className="fill-paper stroke-line" strokeWidth="3" />
          <path d="M84 150 Q90 62 160 58 Q230 62 236 150 Q214 104 160 102 Q106 104 84 150 Z" className="fill-cocoa" />
          <ellipse cx="160" cy="176" rx="72" ry="92" className="fill-accent" opacity="0.88" />
          <ellipse cx="130" cy="152" rx="17" ry="8" className="fill-paper" />
          <ellipse cx="190" cy="152" rx="17" ry="8" className="fill-paper" />
          <ellipse cx="160" cy="224" rx="21" ry="8" className="fill-paper" />
          <path d="M160 160 L152 196 Q160 200 168 196" fill="none" className="stroke-paper" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
          <path d="M104 186 H128 M192 186 H216 M118 206 H136 M184 206 H202" className="stroke-paper" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
        </svg>

        {[
          { pos: "left-1 top-10", d: "0.2s", size: "w-11 h-11 text-xl" },
          { pos: "right-2 top-20", d: "0.6s", size: "w-9 h-9 text-lg" },
          { pos: "left-8 bottom-24", d: "1s", size: "w-8 h-8 text-base" },
        ].map((q) => (
          <span key={q.pos} className={`tk-float absolute ${q.pos} ${q.size} rounded-full bg-paper border border-line shadow-sm flex items-center justify-center font-semibold text-accent`} style={{ "--d": q.d }}>?</span>
        ))}

        <div className="tk-float absolute right-0 bottom-6 w-44 rounded-2xl bg-paper border border-line shadow-md p-3 flex items-center gap-2.5" style={{ "--d": "0.4s" }}>
          <span className="w-6 h-6 shrink-0 rounded-md border-2 border-accent flex items-center justify-center">
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" className="stroke-accent tk-draw" />
            </svg>
          </span>
          <span className="leading-tight">
            <span className="block text-[11px] text-muted">Your goal</span>
            <span className="block text-sm font-semibold text-primary">Clearer skin</span>
          </span>
        </div>
      </div>
    </div>
  );
}

/** CSS-built mock of the app's "Today" screen. Purely decorative. */
function PhonePreview() {
  return (
    <div className="tk-anim-5 flex justify-center" aria-hidden="true">
      <div className="w-full max-w-[300px] sm:max-w-[330px] rounded-[2.5rem] border-[6px] border-cocoa bg-base p-4 shadow-[0_30px_60px_-20px_rgb(var(--tk-ink-rgb)/0.45)]">
        <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-cocoa/20" />
        <p className="text-xs text-muted">Good morning,</p>
        <p className="text-xl font-semibold text-primary mb-3">Your skin coach</p>

        <div className="tk-card p-3 mb-3 flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-full bg-success-soft text-success flex items-center justify-center shrink-0"><ShieldCheck className="w-3.5 h-3.5" /></span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-primary leading-tight">Ready for your full routine</p>
            <p className="text-[9px] text-muted leading-tight">Retinoid · 2 nights a week</p>
          </div>
        </div>

        <div className="tk-card p-4 mb-3">
          <div className="flex items-center justify-between">
            <p className="tk-eyebrow">Day 9 of 30</p>
            <span className="tk-chip">Target</span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-line overflow-hidden">
            <div className="h-full w-[30%] rounded-full bg-accent" />
          </div>
          <ul className="mt-3 space-y-2.5">
            {FOCUS.map((f) => (
              <li key={f.label}>
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold text-primary">{f.label}</span>
                  <span className="text-[10px] text-muted">{f.from} &rarr; <strong className="text-primary">{f.now}</strong> &middot; aim {f.aim}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-line overflow-hidden">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${f.pct}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-semibold text-primary">Today&rsquo;s sessions</p>
          <p className="tk-text-micro text-muted">2 of 6 completed</p>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {PLAN.map(({ label, icon: Icon }, i) => (
            <div key={label} className="tk-tile p-2 flex flex-col items-center gap-1 text-center relative">
              {i === 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-success text-white flex items-center justify-center">
                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                </span>
              )}
              <Icon className="w-4 h-4 text-accent" />
              <span className="text-[8px] leading-tight text-primary">{label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
