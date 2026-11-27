"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { ensurePlan } from "@/app/lib/plan-actions";
import Link from "next/link";
import KinAvatar from "@/app/components/companion/KinAvatar";
import JourneyProgress, { JOURNEY } from "@/app/components/JourneyProgress";
import BuildingScreen from "./BuildingScreen";
import PlanReveal from "./PlanReveal";
import { welcomeReducer, initialWelcome, WELCOME } from "./welcome-machine";

/**
 * Right after onboarding: the plan is built from the person's answers (no
 * selfie needed), the building screen explains what the engine did with them,
 * then the reveal shows the plan as cards and Kin asks if it feels right.
 * The steps are one state machine (welcome-machine.js).
 */
export default function WelcomeClient({ firstName, profile, hasScan = false }) {
  const [state, dispatch] = useReducer(welcomeReducer, hasScan, initialWelcome);
  const { phase, plan, error } = state;
  const started = useRef(false);

  const build = useCallback(async () => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const res = await ensurePlan(tz);
    if (res?.success && res.plan) dispatch({ type: "built", plan: res.plan });
    else dispatch({ type: "buildFailed", error: res?.error || "We couldn't build your plan just now." });
  }, []);

  useEffect(() => {
    // Strict Mode runs effects twice in development; one build is enough.
    if (phase !== WELCOME.BUILDING || started.current) return;
    started.current = true;
    build();
  }, [build, phase]);

  const retry = useCallback(() => {
    dispatch({ type: "retry" });
    build();
  }, [build]);

  const onDone = useCallback(() => dispatch({ type: "animationDone" }), []);

  if (phase === WELCOME.CHOICE) return (
    <div className="flex-1 flex justify-center px-5 py-6 sm:py-10">
      <section className="w-full max-w-md tk-anim-1" aria-labelledby="selfie-title">
        <JourneyProgress value={JOURNEY.plan} label="Almost done" />
        <div className="mt-8"><KinAvatar size={56} /></div>
        <h1 id="selfie-title" className="text-3xl font-semibold tracking-tight text-primary mt-4 leading-tight">Start with a selfie?</h1>
        <p className="text-base text-muted mt-3 leading-relaxed">YouCam measures wrinkles, firmness, spots and radiance. Those scores become your baseline, so later scans show what changed.</p>
        <p className="text-sm text-muted mt-3 leading-relaxed">Optional. Your answers already shape your routine and safety limits. You choose how a photo is stored before it is uploaded. Skin wellness, not a diagnosis.</p>
        <Link href="/capture?setup=plan" className="tk-pill-btn tk-btn-primary w-full mt-8">Add a selfie</Link>
        <button type="button" onClick={() => dispatch({ type: "skipSelfie" })} className="tk-pill-btn tk-btn-ghost w-full mt-3">Build my plan without one</button>
      </section>
    </div>
  );

  return (
    <div className="flex-1 flex items-start sm:items-center justify-center px-5 py-6 sm:py-10">
      <div className="w-full max-w-xl">
        {phase === WELCOME.REVEAL ? (
          <PlanReveal plan={plan} profile={profile} firstName={firstName} />
        ) : (
          <BuildingScreen profile={profile} ready={phase === WELCOME.BUILT} error={error} onRetry={retry} onDone={onDone} />
        )}
      </div>
    </div>
  );
}
