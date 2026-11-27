"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { ArrowLeft, Check, Loader2, Sparkles } from "lucide-react";
import KinAvatar from "@/app/components/companion/KinAvatar";
import JourneyProgress, { JOURNEY } from "@/app/components/JourneyProgress";
import { commitReducer, initialCommit, COMMIT } from "./commitment-machine";

const HOLD_MS = 1200;
const RADIUS = 54;
const CIRC = 2 * Math.PI * RADIUS;
const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";
const TICKS = [0.25, 0.5, 0.75];
// Deterministic particle spread (no Math.random, so renders are stable).
const BURST = Array.from({ length: 20 }, (_, i) => ({
  angle: i * 18 + (i % 2) * 6,
  dist: 62 + ((i * 37) % 5) * 14,
  size: i % 3 === 0 ? 10 : 6,
  delay: (i % 4) * 0.02,
  tone: i % 3 === 0 ? "bg-success" : i % 3 === 1 ? "bg-accent" : "bg-accent-deep",
}));

const PROMISES = [
  "Show up for a few minutes a day",
  "Slow down when my skin tells me to",
  "Be patient. Real change takes weeks",
];

/**
 * "I commit": press and hold to fill the ring. The longer you hold the more it
 * trembles, glows and buzzes; letting go springs back. On completion the card
 * shakes once, particles burst out and an accent circle floods the screen
 * before moving on. Holding is the fun part, never the only way: a tap link
 * does the same thing, and Space/Enter held down works too. All motion is
 * skipped under prefers-reduced-motion.
 */
export default function CommitmentScreen({ goal, months, onCommit, onBack, busy = false, error = "" }) {
  // One state machine (commitment-machine.js): idle -> holding -> committed,
  // and a save error sends it back to idle. Timers and haptics below are side
  // effects of those phases, not extra state.
  const [{ phase, progress, fx }, dispatch] = useReducer(commitReducer, initialCommit);
  const frame = useRef(0);
  const startedAt = useRef(0);
  const tickIdx = useRef(0);
  const btn = useRef(null);
  const latestOnCommit = useRef(onCommit);
  useEffect(() => { latestOnCommit.current = onCommit; });

  const done = phase === COMMIT.COMMITTED;
  const holding = phase === COMMIT.HOLDING;

  // If saving fails the parent shows an error: go back to idle so the person can try again.
  const [handledError, setHandledError] = useState("");
  if (error !== handledError) {
    setHandledError(error);
    if (error) dispatch({ type: "failed" });
  }

  const buzz = (pattern) => {
    try { navigator.vibrate?.(pattern); } catch { /* haptics are optional */ }
  };

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Entering "committed": buzz, then move on once the celebration has played.
  useEffect(() => {
    if (phase !== COMMIT.COMMITTED) return undefined;
    buzz([20, 40, 30, 40, 60]);
    const timer = setTimeout(() => latestOnCommit.current?.(), fx ? 1500 : 0);
    return () => clearTimeout(timer);
    // fx is set in the same transition as the phase, so it is current here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Flood origin: the button's centre, or nothing when the person prefers reduced motion.
  const finish = () => {
    cancelAnimationFrame(frame.current);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let origin = null;
    if (!reduced) {
      const r = btn.current?.getBoundingClientRect();
      origin = r
        ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
        : { x: Math.round(window.innerWidth / 2), y: Math.round(window.innerHeight / 2) };
    }
    dispatch({ type: "commit", fx: origin });
  };

  const tick = (now) => {
    const p = Math.min(1, (now - startedAt.current) / HOLD_MS);
    dispatch({ type: "progress", value: p });
    // Escalating haptic ticks at 25 / 50 / 75%, each a little stronger.
    while (tickIdx.current < TICKS.length && p >= TICKS[tickIdx.current]) {
      buzz(8 + tickIdx.current * 6);
      tickIdx.current += 1;
    }
    if (p >= 1) finish();
    else frame.current = requestAnimationFrame(tick);
  };
  const begin = () => {
    if (phase !== COMMIT.IDLE || busy) return;
    startedAt.current = performance.now();
    tickIdx.current = 0;
    dispatch({ type: "press" });
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(tick);
  };
  const cancel = () => {
    if (phase !== COMMIT.HOLDING) return;
    cancelAnimationFrame(frame.current);
    dispatch({ type: "release" });
  };

  const length = months === 1 ? "1 month" : `${months} months`;
  const trembling = holding && progress > 0.4;
  const amp = trembling ? ((progress - 0.4) / 0.6) * 3 : 0;
  const glow = holding ? progress : 0;

  return (
    <div className="flex-1 flex justify-center px-5 py-3">
      <section className={`w-full max-w-md flex flex-col ${done && fx ? "tk-shake" : "tk-anim-1"}`} aria-labelledby="commit-title">
        <JourneyProgress value={JOURNEY.commit} label="Almost there" className="mt-1" />

        <div className="flex-1 flex flex-col justify-center py-4">
          <div className="transition-opacity duration-150" style={{ opacity: 1 - glow * 0.45 }}>
            <KinAvatar size={52} nudge={done ? 1 : 0} />
            <h1 id="commit-title" className="text-3xl font-semibold tracking-tight text-primary mt-4 leading-tight">Make it a promise</h1>
            <p className="text-base text-muted mt-2">
              {goal ? <>Goal: <strong className="text-primary">{goal.toLowerCase()}</strong>. </> : null}
              {months ? <>Together for <strong className="text-primary">{length}</strong>.</> : null}
            </p>

            <p className="tk-section-title mt-6 mb-2">I promise to</p>
            <ul className="tk-rows">
              {PROMISES.map((p, i) => (
                <li key={p} className="flex items-center gap-3 text-[15px] text-primary tk-anim-2" style={{ animationDelay: `${0.1 + i * 0.12}s` }}>
                  <span className="w-5 h-5 rounded-full bg-accent-soft text-accent flex items-center justify-center shrink-0"><Check size={12} strokeWidth={3} aria-hidden="true" /></span>
                  {p}
                </li>
              ))}
            </ul>
          </div>

          <div
            className={`relative mx-auto mt-6 w-36 h-36 select-none ${trembling ? "tk-tremble" : ""}`}
            style={trembling ? { "--amp": amp.toFixed(2) } : undefined}
          >
            {done && fx && (
              <span aria-hidden="true" className="absolute inset-3 rounded-full border-2 border-success tk-shock" />
            )}
            {done && fx && BURST.map((b, i) => (
              <span
                key={i}
                aria-hidden="true"
                className={`absolute left-1/2 top-1/2 rounded-full ${b.tone} tk-burst`}
                style={{ "--a": `${b.angle}deg`, "--dist": b.dist, "--d": `${b.delay}s`, width: b.size, height: b.size }}
              />
            ))}
            <svg viewBox="0 0 128 128" className="absolute inset-0 w-full h-full -rotate-90" aria-hidden="true">
              <circle cx="64" cy="64" r={RADIUS} fill="none" strokeWidth="8" className="stroke-line" />
              <circle
                cx="64" cy="64" r={RADIUS} fill="none" strokeWidth={8 + glow * 2} strokeLinecap="round"
                className={done ? "stroke-success" : "stroke-accent"}
                strokeDasharray={CIRC}
                strokeDashoffset={CIRC * (1 - progress)}
                style={{ transition: holding ? "none" : `stroke-dashoffset 0.5s ${SPRING}` }}
              />
            </svg>
            <button
              ref={btn}
              type="button"
              disabled={busy}
              aria-label="Press and hold to commit"
              onPointerDown={begin}
              onPointerUp={cancel}
              onPointerLeave={cancel}
              onPointerCancel={cancel}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); begin(); } }}
              onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") cancel(); }}
              style={{
                touchAction: "none",
                transform: `scale(${done ? 1.12 : 1 - progress * 0.08})`,
                transition: `transform ${holding ? "60ms linear" : `0.5s ${SPRING}`}, background-color 200ms`,
                boxShadow: glow > 0 ? `0 0 ${Math.round(glow * 36)}px rgb(var(--tk-accent-rgb) / ${(glow * 0.55).toFixed(2)})` : undefined,
              }}
              className={`absolute inset-3 rounded-full flex flex-col items-center justify-center gap-1 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                done ? "bg-success text-white" : "bg-accent text-white"
              }`}
            >
              {done ? <Check size={30} strokeWidth={3} aria-hidden="true" /> : <Sparkles size={24} aria-hidden="true" />}
              <span>{done ? "Committed" : "I commit"}</span>
            </button>
          </div>
          <p className="text-center text-sm text-muted mt-2" aria-live="polite">
            {busy ? "Setting up your plan..." : done ? "Lovely. Let's go." : "Press and hold"}
          </p>

          {error && <p role="alert" className="mt-3 text-sm text-danger text-center">{error}</p>}

          <div className="mt-4 flex items-center justify-between text-sm">
            <button type="button" onClick={onBack} disabled={busy || done} className="inline-flex items-center gap-1 font-semibold text-muted hover:text-primary disabled:opacity-50">
              <ArrowLeft size={14} aria-hidden="true" /> Edit answers
            </button>
            <button type="button" onClick={finish} disabled={busy || done} className="font-semibold text-accent hover:text-accent-deep disabled:opacity-50">
              {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : "Tap to commit instead"}
            </button>
          </div>
        </div>
      </section>

      {done && fx && (
        <div
          aria-hidden="true"
          className="tk-flood fixed inset-0 z-50 bg-accent flex flex-col items-center justify-center gap-3 text-white pointer-events-none"
          style={{ "--ox": `${fx.x}px`, "--oy": `${fx.y}px` }}
        >
          <span className="tk-pop w-20 h-20 rounded-full bg-white/20 flex items-center justify-center" style={{ "--d": "0.85s" }}>
            <Check size={44} strokeWidth={3} />
          </span>
          <span className="tk-pop text-xl font-semibold" style={{ "--d": "0.95s" }}>
            {busy ? "Setting up your plan..." : "Lovely. Let's go."}
          </span>
        </div>
      )}
    </div>
  );
}
