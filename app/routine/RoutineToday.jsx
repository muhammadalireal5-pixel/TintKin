"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Sun, Moon, ChevronDown, Play, MoonStar } from "lucide-react";
import { saveRoutineCompletion, saveWorkoutCompletion } from "@/app/lib/actions";
import { useToast } from "@/app/components/ToastProvider";
import SegmentedTabs from "@/app/components/ui/SegmentedTabs";
import { refreshCompanion, kinSay } from "@/app/components/companion/store";
import { ROUTINE_PRAISE } from "@/app/components/companion/brain";
import { getProductGuidance } from "@/lib/constants/productGuidance";
import ProductImage from "@/app/dashboard/ProductImage";
import { productForStep, whyLine } from "@/app/plan/plan-products";
import SessionPlayer from "./SessionPlayer";

const SPRING = "ease-[cubic-bezier(0.34,1.56,0.64,1)]";

// Transform-only springy tick: the check mark scales in, the ring squashes on press.
function Tick({ checked }) {
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 w-7 h-7 rounded-full border-2 flex items-center justify-center transition-[transform,background-color,border-color] duration-300 ${SPRING} motion-reduce:transition-none group-active:scale-90 ${
        checked ? "bg-accent border-accent text-white" : "border-[var(--tk-border-strong)] bg-paper"
      }`}
    >
      <Check size={14} strokeWidth={3.5} className={`transition-transform duration-300 ${SPRING} motion-reduce:transition-none ${checked ? "scale-100" : "scale-0"}`} />
    </span>
  );
}

// A step is either plain text (an older, scan-based routine) or a plan step
// ({ id, text, why }). `key` is what gets saved when it is ticked.
const asItem = (step) => (typeof step === "string" ? { key: step, text: step, why: "" } : { key: step.id, text: step.text, why: step.why || "", schedule: step.schedule || null });

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "long" });

function offLabel(off, planDay) {
  if (off.nextDay == null) return off.reason === "paused" ? "Resting while your skin recovers" : "Resting";
  const away = off.nextDay - planDay;
  const when = away === 1 ? "tomorrow" : WEEKDAY.format(new Date(Date.now() + away * 86400000));
  return off.reason === "paused" ? `Paused while your skin recovers · back ${when}` : `Rest night · next ${when}`;
}

function OffRow({ off, planDay }) {
  return (
    <li className="flex items-center gap-3 min-h-11 opacity-70">
      <span className="shrink-0 w-7 h-7 rounded-full border-2 border-dashed border-[var(--tk-border-strong)] flex items-center justify-center text-faint">
        <MoonStar size={12} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] leading-snug text-muted">{off.text}</span>
        <span className="block text-xs text-faint">{offLabel(off, planDay)}</span>
      </span>
    </li>
  );
}

function StepProduct({ product }) {
  const [guideOpen, setGuideOpen] = useState(false);
  const guide = getProductGuidance(product.type);
  const why = whyLine(product);
  return (
    <div className="mt-2.5 min-w-0">
      <div className="flex items-center gap-3">
        <span className="relative w-11 h-11 shrink-0 rounded-lg overflow-hidden border border-line bg-accent-soft">
          <ProductImage type={product.type} alt={product.formula || product.type} className="object-cover" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-primary truncate">{product.formula || product.type}</span>
          {why && <span className="block text-xs text-muted truncate">{why}</span>}
        </span>
        <button type="button" onClick={() => setGuideOpen((o) => !o)} aria-expanded={guideOpen} className="shrink-0 text-xs font-semibold text-accent-deep hover:text-accent min-h-11 px-2">
          How to use
        </button>
      </div>
      {guideOpen && (
        <div className="mt-1 pt-2.5 border-t border-line text-xs text-muted leading-relaxed">
          <p><span className="font-medium text-primary/80">When: </span>{guide.when}</p>
          <ul className="mt-1 list-disc pl-4 space-y-0.5">
            {guide.how.map((h) => <li key={h}>{h}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function StepRow({ item, checked, isNew, onToggle, chip = null, children = null }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <div className="flex items-center min-h-11">
        <button
          type="button"
          data-kin="routine"
          onClick={() => onToggle(item.key)}
          aria-pressed={checked}
          className="group flex-1 min-w-0 min-h-11 flex items-center gap-3 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Tick checked={checked} />
          <span className={`min-w-0 text-[15px] leading-snug transition-colors ${checked ? "text-muted line-through decoration-1" : "text-primary"}`}>
            {item.text}
            {isNew && <span className="tk-chip tk-chip-success ml-2 align-middle">New this week</span>}
            {chip && <span className="tk-chip ml-2 align-middle">{chip}</span>}
            {item.schedule && <span className="tk-chip ml-2 align-middle">{item.schedule}</span>}
          </span>
        </button>
        {children && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={open ? `Hide details for ${item.text}` : `Show details for ${item.text}`}
            className="shrink-0 w-11 h-11 flex items-center justify-center text-muted hover:text-primary transition-colors"
          >
            <ChevronDown size={18} className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      {open && children && <div className="pl-10 pb-1 min-w-0 break-words">{children}</div>}
    </li>
  );
}

const noopSubscribe = () => () => {};
const autoTabNow = () => (new Date().getHours() < 16 ? "am" : "pm");

/**
 * The daily screen: a hero with the next step and session progress, then the
 * day's steps as one flat divided list. `children` (e.g. the readiness line)
 * renders between the two.
 */
export default function RoutineToday({
  amRoutine,
  pmRoutine,
  completedAm = [],
  completedPm = [],
  initialTab = null,
  newStepIds = [],
  products = [],
  facialWorkout = "",
  workoutDone = false,
  offSteps = [],
  planDay = 0,
  planLength = 0,
  coached = false,
  children = null,
}) {
  const { showToast } = useToast();
  const [session, setSession] = useState(null);
  const [saveError, setSaveError] = useState("");
  const [amChecks, setAmChecks] = useState(completedAm);
  const [pmChecks, setPmChecks] = useState(completedPm);
  const [workoutChecked, setWorkoutChecked] = useState(workoutDone);
  const [picked, setPicked] = useState(initialTab === "pm" || initialTab === "am" ? initialTab : null);
  const autoTab = useSyncExternalStore(noopSubscribe, autoTabNow, () => "am");
  const tab = picked ?? autoTab;

  const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

  const toggleCheck = async (time, step) => {
    const current = time === "am" ? amChecks : pmChecks;
    const newChecks = current.includes(step) ? current.filter((s) => s !== step) : [...current, step];
    (time === "am" ? setAmChecks : setPmChecks)(newChecks);
    setSaveError("");
    const saved = await saveRoutineCompletion(time, step, newChecks.includes(step), tz()).catch(() => null);
    if (!saved?.success) {
      const restore = time === "am" ? setAmChecks : setPmChecks;
      restore((cur) => (newChecks.includes(step) ? cur.filter((id) => id !== step) : [...new Set([...cur, step])]));
      setSaveError("Couldn't save your step. Please try again.");
      return false;
    }
    refreshCompanion();
    if (saved.firstTick) {
      showToast({ type: "success", title: "Day one, done", message: "You earned your first badge: Plan started. Your streak begins today.", duration: 6000 });
    }
    // Kin only speaks when something finished (a session or the whole day), not on every tick.
    if (newChecks.includes(step)) {
      const amN = time === "am" ? newChecks.length : amChecks.length;
      const pmN = time === "pm" ? newChecks.length : pmChecks.length;
      const left = (amRoutine?.length || 0) + (pmRoutine?.length || 0) - amN - pmN;
      const sideDone = newChecks.length >= ((time === "am" ? amRoutine : pmRoutine)?.length || 0);
      if (left <= 0) kinSay(ROUTINE_PRAISE.all);
      else if (sideDone) kinSay(ROUTINE_PRAISE[time]);
    }
  };

  const markDone = (time, step) => ((time === "am" ? amChecks : pmChecks).includes(step) ? undefined : toggleCheck(time, step));

  const toggleWorkout = async () => {
    const next = !workoutChecked;
    setWorkoutChecked(next);
    await saveWorkoutCompletion(next, tz());
    refreshCompanion();
  };

  const [workoutTitle, ...workoutRest] = (facialWorkout || "").split(":");
  const hasDetail = Boolean(facialWorkout) && facialWorkout.includes(":");
  const workout = facialWorkout
    ? { title: hasDetail ? workoutTitle.trim() : "Targeted facial workout", detail: hasDetail ? workoutRest.join(":").trim() : facialWorkout, done: workoutChecked, onToggle: toggleWorkout }
    : null;

  const routines = { am: amRoutine || [], pm: pmRoutine || [] };
  const checksBy = { am: amChecks, pm: pmChecks };
  const other = tab === "am" ? "pm" : "am";
  const label = tab === "am" ? "Morning" : "Evening";
  const otherLabel = tab === "am" ? "evening" : "morning";
  const steps = routines[tab];
  const items = steps.map(asItem);
  const total = steps.length;
  const done = checksBy[tab].length;
  const complete = total > 0 && done >= total;
  const next = items.find((i) => !checksBy[tab].includes(i.key));
  const otherLeft = routines[other].length - checksBy[other].length;
  const canPlay = coached && total > 0 && steps.every((s) => typeof s === "object");
  const SideIcon = tab === "am" ? Sun : Moon;

  return (
    <div className="flex flex-col gap-5">
      {saveError && <p role="alert" className="text-sm text-danger">{saveError}</p>}

      <SegmentedTabs
        label="Routine time"
        value={tab}
        onChange={setPicked}
        items={[
          { id: "am", label: "Morning", icon: <Sun size={15} /> },
          { id: "pm", label: "Evening", icon: <Moon size={15} /> },
        ]}
      />

      {total > 0 ? (
        <section className="tk-hero p-5 sm:p-6" aria-label={`${label} session`}>
          <div className="relative z-10">
            <div className="flex items-center justify-between gap-3 text-xs font-semibold uppercase tracking-wider text-white/80">
              <span className="inline-flex items-center gap-1.5"><SideIcon size={14} aria-hidden="true" /> {label} · {done} of {total}</span>
              {planDay > 0 && <span className="tabular-nums">Day {planDay}{planLength ? ` of ${planLength}` : ""}</span>}
            </div>
            <div className="mt-3 flex gap-1.5" role="progressbar" aria-label={`${label} steps done`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
              {items.map((i) => (
                <span key={i.key} className="h-1.5 flex-1 rounded-full bg-white/25 overflow-hidden">
                  <span className={`block h-full rounded-full bg-white origin-left transition-transform duration-500 motion-reduce:transition-none ${checksBy[tab].includes(i.key) ? "scale-x-100" : "scale-x-0"}`} />
                </span>
              ))}
            </div>
            <h2 className="mt-4 text-2xl sm:text-[1.75rem] font-semibold leading-snug">
              {complete ? `${label} is done` : next?.text}
            </h2>
            <p className="mt-1 text-sm text-white/85 line-clamp-2">
              {complete
                ? otherLeft > 0 ? `${otherLeft} ${otherLeft === 1 ? "step" : "steps"} waiting in your ${otherLabel} routine.` : "Both routines are done for today. See you next time."
                : next?.why || (done === 0 ? "Start with the first step." : `${total - done} ${total - done === 1 ? "step" : "steps"} to go.`)}
            </p>
            <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
              {complete ? (
                otherLeft > 0 ? (
                  <button type="button" onClick={() => setPicked(other)} className="tk-hero-btn w-full sm:w-auto">Go to {otherLabel}</button>
                ) : canPlay ? (
                  <button type="button" onClick={() => setSession(tab)} data-kin="session" className="tk-hero-btn w-full sm:w-auto"><Play size={16} /> Replay session</button>
                ) : null
              ) : canPlay ? (
                <button type="button" onClick={() => setSession(tab)} data-kin="session" className="tk-hero-btn w-full sm:w-auto">
                  <Play size={16} /> {done > 0 ? "Continue session" : "Start session"}
                </button>
              ) : (
                <button type="button" onClick={() => toggleCheck(tab, next.key)} className="tk-hero-btn w-full sm:w-auto"><Check size={16} /> Tick this step</button>
              )}
            </div>
          </div>
        </section>
      ) : (
        <p className="text-sm text-muted py-3">Take a selfie to get your personalised {label.toLowerCase()} routine.</p>
      )}

      {session && (
        <SessionPlayer
          slot={session}
          steps={routines[session]}
          checks={checksBy[session]}
          onDone={(id) => markDone(session, id)}
          onClose={() => setSession(null)}
        />
      )}

      {children}

      {(items.length > 0 || workout || offSteps.some((o) => o.slot === tab)) && (
        <section className="tk-section" aria-label="Routine steps">
          <h2 className="tk-section-title">{label} steps</h2>
          <ul id={tab === "am" ? "morning" : "evening"} className="tk-rows">
            {items.map((item) => {
              const product = productForStep(item.text, products);
              return (
                <StepRow key={item.key} item={item} checked={checksBy[tab].includes(item.key)} isNew={newStepIds.includes(item.key)} onToggle={(k) => toggleCheck(tab, k)}>
                  {item.why || product ? (
                    <>
                      {item.why && (
                        <p className="text-sm text-muted leading-relaxed">
                          <span className="font-medium text-primary/80">Why this is for you: </span>{item.why}
                        </p>
                      )}
                      {product && <StepProduct product={product} />}
                    </>
                  ) : null}
                </StepRow>
              );
            })}
            {workout && (
              <StepRow item={{ key: "workout", text: workout.title }} checked={workout.done} onToggle={workout.onToggle} chip="Workout">
                <p className="text-sm text-muted leading-relaxed">{workout.detail}</p>
              </StepRow>
            )}
            {offSteps.filter((o) => o.slot === tab).map((off) => <OffRow key={off.id} off={off} planDay={planDay} />)}
          </ul>
        </section>
      )}
    </div>
  );
}
