"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check, Loader2, ArrowLeft, ArrowRight, ShieldCheck,
  Droplets, Wind, Sparkles, Layers, Flame, Moon, Cigarette, Baby, Search, Minus, Plus,
} from "lucide-react";
import JourneyProgress, { JOURNEY } from "@/app/components/JourneyProgress";
import DurationPicker from "@/app/components/DurationPicker";
import {
  SKIN_TYPES, SEX_OPTIONS, CONCERNS, CONCERN_KEYS, MAX_CONCERNS, RATING_LABELS,
  SENSITIVITY_OPTIONS, SUN_REACTIONS, CURRENT_PRODUCTS, SLEEP_OPTIONS, OUTDOOR_OPTIONS,
  STRESS_OPTIONS, ROUTINE_TIME_OPTIONS, AGE_MIN, AGE_MAX,
} from "@/lib/constants/profile";
import { validateOnboarding } from "@/lib/validations/onboarding";
import { SKIN_QUIZ, scoreSkinType } from "@/lib/plan/skin-quiz";
import { buildPreview } from "@/lib/plan/preview";
import { countryOptions, countryName, guessCountry } from "@/lib/constants/countries";
import { resolveBirthDate } from "@/lib/utils/age";

const SKIN_TYPE_INFO = {
  oily: { icon: Droplets, hint: "Shiny by midday, larger pores" },
  dry: { icon: Wind, hint: "Tight or flaky, rarely shiny" },
  combination: { icon: Layers, hint: "Oily T-zone, drier cheeks" },
  normal: { icon: Sparkles, hint: "Balanced, rarely troublesome" },
  sensitive: { icon: Flame, hint: "Stings or flushes easily" },
};

const RATING_TONES = [
  "",
  "bg-danger-soft text-danger border-danger/40 ring-danger/40",
  "bg-accent-soft text-accent-deep border-accent/40 ring-accent/40",
  "bg-blush text-primary border-line ring-primary/20",
  "bg-success-soft text-success border-success/40 ring-success/40",
  "bg-success text-white border-success ring-success",
];

const STEPS = [
  { id: "about", title: "About you", sub: "Age and sex change which ingredients are right for you." },
  { id: "type", title: "Your skin type", sub: "How your skin behaves on a normal day." },
  { id: "sensitivity", title: "How reactive is your skin?", sub: "How often products sting, redden or irritate it." },
  { id: "sun", title: "How does your skin react to sun?", sub: "This sets how strongly we protect it, and how gently we treat marks." },
  { id: "concerns", title: "What do you want to improve?", sub: `Pick up to ${MAX_CONCERNS}. Tap your most important one first.` },
  { id: "rate", title: "How are they right now?", sub: "Be honest, this is your starting point. We measure change against it." },
  { id: "routine", title: "What do you already use?", sub: "So we build on your routine instead of doubling up." },
  { id: "life", title: "Your daily life", sub: "Sleep, sun and stress all show up on skin." },
  { id: "safety", title: "Last two things", sub: "Safety first, then how much time you have." },
  { id: "length", title: "How long shall we work on your skin?", sub: "Each month we review your progress and suggest changes. You decide." },
];

// Goal-first flow: biggest challenge first, personal details last.
const BY_ID = Object.fromEntries(STEPS.map((x) => [x.id, x]));
const STEPS_V2 = [
  { id: "challenge", title: "What's your biggest skin challenge?", sub: "Pick the one that bothers you most. Your plan is built around it." },
  { id: "also", title: "Anything else to work on?", sub: `Optional. Add up to ${MAX_CONCERNS - 1} more.` },
  BY_ID.rate,
  { id: "preview", title: "Small steps add up", sub: "A quick look at what a simple routine can do." },
  { id: "type", title: "Let's find your skin type", sub: "Four quick questions. You can change the answer." },
  BY_ID.sensitivity,
  BY_ID.sun,
  BY_ID.routine,
  BY_ID.life,
  { id: "about", title: "And your age?", sub: "Age and sex change which ingredients are right for you." },
  BY_ID.safety,
  { id: "country", title: "Where are you based?", sub: "Sets the context for ingredients and your local weather." },
  BY_ID.length,
];

// Short, plain reactions to an answer, shown in one quiet line under the form.
const KIN_MONTHS = {
  1: "One month: a good first step.",
  3: "Three months is where change shows.",
  5: "Five months. A real commitment.",
  7: "Seven months. We'll do this properly.",
};
const kinMonths = (n) => KIN_MONTHS[n] || `${n} months. We'll review every month.`;
const KIN_SKIN_TYPE = {
  oily: "Oily. We'll balance shine without stripping.",
  dry: "Dry. Comfort comes first.",
  combination: "Combination: oily T-zone, thirstier cheeks. Very common.",
  normal: "Balanced. We'll keep it that way.",
  sensitive: "Sensitive. We'll go slow and gentle.",
};
const KIN_SENSITIVITY = {
  low: "Resilient skin. We can be a bit bolder.",
  medium: "New things will arrive one at a time.",
  high: "We go gentle, and add one thing at a time.",
};
const KIN_RATING = [
  "",
  "That's your starting line.",
  "Room to move, and that's good.",
  "Okay is a fine place to start from.",
  "Good. We'll protect that and push further.",
  "Already strong. We'll keep it that way.",
];
const KIN_SLEEP = { under6: "Under 6 hours. We'll keep steps calming and simple.", "6to7": "Close. Aim for seven.", "7plus": "Good sleep. Skin repairs overnight." };
const KIN_OUTDOOR = { indoors: "Mostly indoors. Window light still counts.", some: "Some sun. SPF becomes a daily habit.", lots: "Lots of sun. SPF comes first." };
const KIN_STRESS = { low: "Calm helps skin.", medium: "A little stress is normal.", high: "High stress shows on skin. We'll keep it simple." };
const KIN_SMOKER = { false: "Noted, thank you.", true: "Thanks. We'll factor that in." };
const KIN_PREGNANCY = {
  no: "Noted, thank you.",
  yes: "Thank you. Every step will be pregnancy-safe.",
  prefer_not: "No problem. We'll stick to the gentlest options.",
};
const KIN_TIME = { quick: "Few steps, real results.", moderate: "About five minutes.", full: "A full routine, built step by step." };

const phototypeLine = (n) =>
  n <= 2 ? "Burns easily. SPF is non-negotiable."
    : n <= 4 ? "Balanced. Daily SPF still matters."
      : "Deeper tones mark easily, so we go gentle with acids.";

// Short labels for the pregnancy question so all three fit on one row.
const PREGNANCY_SHORT = [
  { value: "no", label: "No" },
  { value: "yes", label: "Yes" },
  { value: "prefer_not", label: "Prefer not to say" },
];

// Selection is shown with colour, a ring and a small tick overlaid in the
// corner (no border-width change, nothing added to the flow), so a tile never
// changes size when it is tapped.
const tile = (on) =>
  `relative w-full text-left rounded-2xl border px-3 py-2 min-h-[2.75rem] text-[13px] leading-snug font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
    on ? "bg-accent-soft border-accent text-accent-deep ring-1 ring-accent" : "bg-paper border-line text-primary hover:border-accent/50"
  }`;

const Tick = () => (
  <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-accent text-white flex items-center justify-center" aria-hidden="true">
    <Check size={10} strokeWidth={3.5} />
  </span>
);

function Choice({ on, onClick, children, hint, icon: Icon, center = false, className = "" }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={`${tile(on)} flex items-center ${className}`}>
      <span className={`flex w-full items-center gap-2.5 ${center ? "justify-center text-center" : ""}`}>
        {Icon && (
          <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${on ? "bg-accent text-white" : "bg-blush text-accent"}`}>
            <Icon size={16} />
          </span>
        )}
        <span className={`min-w-0 ${center ? "" : "flex-1"}`}>
          <span className="block">{children}</span>
          {hint && <span className="block text-xs font-normal text-muted mt-px">{hint}</span>}
        </span>
      </span>
      {on && <Tick />}
    </button>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <p className="text-[13px] font-semibold text-primary mb-1.5">{label}</p>
      {children}
    </div>
  );
}

const SKIN_TYPE_NAMES = Object.fromEntries(SKIN_TYPES.map((t) => [t, t]));

/** Skin type quiz with a confirm-or-change result. */
function TypeQuiz({ form, pick }) {
  const [skip, setSkip] = useState(() => Boolean(form.skinType) && Object.keys(form.quiz ?? {}).length === 0);
  const result = scoreSkinType(form.quiz);
  const answer = (qid, value) => {
    const quiz = { ...form.quiz, [qid]: value };
    const r = scoreSkinType(quiz);
    if (r?.complete) pick({ quiz, skinType: r.type }, KIN_SKIN_TYPE[r.type]);
    else pick({ quiz }, "");
  };

  return (
    <div className="space-y-3">
      {!skip && SKIN_QUIZ.map((q) => (
        <Field key={q.id} label={q.question}>
          <div className="space-y-1.5">
            {q.options.map((o) => (
              <Choice key={o.value} on={form.quiz?.[q.id] === o.value} onClick={() => answer(q.id, o.value)}>{o.label}</Choice>
            ))}
          </div>
        </Field>
      ))}

      {!skip && result?.complete && (
        <div className="border-l-2 border-accent pl-3 py-0.5 tk-anim-1" role="status">
          <p className="text-sm font-semibold text-primary">We think: <span className="capitalize">{form.skinType || result.type}</span> skin</p>
          <p className="text-xs text-muted mt-0.5">{result.reason} Not right? Change it below.</p>
        </div>
      )}

      {(skip || result?.complete) && (
        <Field label={skip ? "Your skin type" : "Change it if it doesn't feel right"}>
          <div className="flex flex-wrap gap-1.5">
            {SKIN_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={form.skinType === type}
                onClick={() => pick({ skinType: type }, KIN_SKIN_TYPE[type])}
                className={`tk-chip capitalize ${form.skinType === type ? "ring-2 ring-accent" : ""}`}
              >
                {SKIN_TYPE_NAMES[type]}
              </button>
            ))}
          </div>
        </Field>
      )}

      <button type="button" onClick={() => setSkip(!skip)} className="text-xs font-semibold text-accent hover:text-accent-deep">
        {skip ? "Take the quiz instead" : "I already know my skin type"}
      </button>
    </div>
  );
}

/** "Small steps add up": the What-If model on an example score, clearly labelled. */
function PreviewStep({ concern }) {
  const preview = useMemo(() => buildPreview(concern), [concern]);
  const label = concern && CONCERNS[concern] ? CONCERNS[concern].label.toLowerCase() : "skin";
  const top = Math.max(...preview.rows.map((r) => r.score), preview.start);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        For someone with an example {label} score of <strong className="text-primary">{preview.start}</strong>, this is where skin could be in {preview.years} years.
      </p>
      <ul className="space-y-3">
        {preview.rows.map((r, i) => (
          <li key={r.key}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-primary font-medium">{r.label}</span>
              <span className={`tabular-nums ${r.change < 0 ? "text-danger" : "text-success"}`}>{r.score} ({r.change > 0 ? "+" : r.change < 0 ? "\u2212" : ""}{Math.abs(r.change)})</span>
            </div>
            <div className="mt-1 h-2.5 rounded-full bg-line overflow-hidden">
              <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${Math.round((r.score / top) * 100)}%`, transitionDelay: `${i * 150}ms` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-faint leading-relaxed">An example from our What-If model, not a promise or a diagnosis. Scan your own face later to see your real numbers.</p>
    </div>
  );
}

const WHEEL_ITEM = 44;
const WHEEL_AGES = Array.from({ length: AGE_MAX > 90 ? 90 - AGE_MIN + 1 : AGE_MAX - AGE_MIN + 1 }, (_, i) => AGE_MIN + i);

/** A scroll wheel for age with tick marks and a light haptic tick. */
function AgeWheel({ value, onChange }) {
  const ref = useRef(null);
  const timer = useRef(null);
  const [live, setLive] = useState(value || 28);
  const liveRef = useRef(value || 28);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = ((value || 28) - AGE_MIN) * WHEEL_ITEM;
    if (Math.abs(el.scrollTop - target) > 2) el.scrollTo({ top: target });
    liveRef.current = value || 28;
    setLive(value || 28);
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const commit = (age) => {
    if (age !== value) onChange(age);
  };
  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    const idx = Math.min(WHEEL_AGES.length - 1, Math.max(0, Math.round(el.scrollTop / WHEEL_ITEM)));
    const age = WHEEL_AGES[idx];
    if (age !== liveRef.current) {
      liveRef.current = age;
      setLive(age);
      try { navigator.vibrate?.(4); } catch { /* haptics are optional */ }
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(liveRef.current), 120);
  };
  const step = (d) => {
    const next = Math.min(WHEEL_AGES[WHEEL_AGES.length - 1], Math.max(AGE_MIN, (value || live) + d));
    onChange(next);
  };
  const onKeyDown = (e) => {
    const d = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }[e.key];
    if (!d) return;
    e.preventDefault();
    step(d);
  };

  return (
    <div className="flex items-center justify-center gap-3">
      <button type="button" onClick={() => step(-1)} aria-label="One year younger" className="tk-chip"><Minus size={14} /></button>
      <div className="relative w-40 select-none">
        <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-11 rounded-2xl bg-accent-soft border border-accent/40" aria-hidden="true" />
        <div
          ref={ref}
          role="spinbutton"
          tabIndex={0}
          aria-label="Age in years"
          aria-valuemin={AGE_MIN}
          aria-valuemax={WHEEL_AGES[WHEEL_AGES.length - 1]}
          aria-valuenow={value || undefined}
          aria-valuetext={value ? `${value} years` : "Not set"}
          onScroll={onScroll}
          onKeyDown={onKeyDown}
          onPointerUp={() => commit(liveRef.current)}
          className="relative h-44 overflow-y-auto snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-2xl"
          style={{ paddingBlock: `${WHEEL_ITEM * 2}px`, maskImage: "linear-gradient(transparent, #000 30%, #000 70%, transparent)", WebkitMaskImage: "linear-gradient(transparent, #000 30%, #000 70%, transparent)" }}
        >
          {WHEEL_AGES.map((age) => {
            const d = Math.abs(age - live);
            return (
              <div key={age} className="snap-center flex items-center justify-center gap-2" style={{ height: WHEEL_ITEM }} aria-hidden="true">
                <span className={`h-px bg-line ${d === 0 ? "w-5 !bg-accent" : "w-3"}`} />
                <span className={`tabular-nums w-10 text-center ${d === 0 ? "text-2xl font-semibold text-primary" : d === 1 ? "text-lg text-muted" : "text-base text-faint"}`}>{age}</span>
                <span className={`h-px bg-line ${d === 0 ? "w-5 !bg-accent" : "w-3"}`} />
              </div>
            );
          })}
        </div>
      </div>
      <button type="button" onClick={() => step(1)} aria-label="One year older" className="tk-chip"><Plus size={14} /></button>
    </div>
  );
}

/** Searchable country list with a one-tap guess from the browser language. */
function CountryPicker({ value, onPick }) {
  const [q, setQ] = useState("");
  const [guess, setGuess] = useState(null);
  const options = useMemo(() => countryOptions(), []);
  useEffect(() => {
    // Read after mount so the server and first client render match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGuess(guessCountry(navigator.language));
  }, []);
  const shown = options.filter((o) => o.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 60);
  return (
    <div className="space-y-2.5">
      {guess && guess !== value && (
        <button type="button" onClick={() => onPick(guess)} className="tk-chip">Use {countryName(guess)}</button>
      )}
      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search countries" aria-label="Search countries" className="tk-input pl-10" />
      </div>
      <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
        {shown.map((o) => (
          <Choice key={o.code} on={value === o.code} onClick={() => onPick(o.code)}>{o.name}</Choice>
        ))}
        {shown.length === 0 && <p className="text-sm text-muted">No match. You can skip this.</p>}
      </div>
      <p className="text-xs text-muted">Optional. Stays private unless you join the leaderboard.</p>
    </div>
  );
}

/** Blank answers: what a new account starts from. */
export const EMPTY_SKIN_FORM = {
  birthDate: "",
  sex: "",
  skinType: "",
  sensitivity: "",
  phototype: 0,
  concerns: [], // ordered keys, first = top priority
  ratings: {},
  currentProducts: [],
  sleep: "",
  outdoor: "",
  smoker: null,
  stress: "",
  pregnancy: "",
  routineTime: "",
  planMonths: 0, // months to work on their skin; 0 = not chosen yet
  // Goal-first flow only
  age: 0, // whole years from the age wheel; 0 = not chosen yet
  countryCode: "",
  quiz: {}, // skin type quiz answers
};

/**
 * The skin questionnaire, shared by onboarding (blank) and "update my skin
 * profile" (prefilled). `onSubmit` gets the validated payload and returns
 * `{ success, error }`; the caller decides what happens next. `fit` sizes the
 * card to the screen (focused onboarding shell, no nav) so no step scrolls.
 */
export default function SkinQuestionnaire({ initial = EMPTY_SKIN_FORM, onSubmit, finalLabel = "Build my plan", fit = false, startStep = null, v2 = false, stayBusy = true }) {
  const steps = v2 ? STEPS_V2 : STEPS;
  // `startStep` opens at a given step (an existing user who only needs the new
  // question lands on it, with Back still there for the earlier answers).
  const firstStep = Math.max(0, steps.findIndex((s) => s.id === startStep));
  const [step, setStep] = useState(firstStep);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const [form, setForm] = useState({ ...EMPTY_SKIN_FORM, ...initial });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const male = form.sex === "male";

  const say = (text) => {
    if (text) setNote(text);
  };
  // Pick an answer and let Kin react to it.
  const pick = (patch, line) => {
    set(patch);
    say(line);
  };

  const toggleConcern = (key) => {
    const label = CONCERNS[key].label;
    if (form.concerns.includes(key)) {
      set({ concerns: form.concerns.filter((k) => k !== key) });
      say(`Removed ${label.toLowerCase()}.`);
      return;
    }
    if (form.concerns.length >= MAX_CONCERNS) return;
    const n = form.concerns.length + 1;
    set({ concerns: [...form.concerns, key] });
    say(n === 1 ? `${label} is your top priority.` : n === MAX_CONCERNS ? `${label} too. Three is plenty.` : `${label}, number ${n}.`);
  };
  // Goal-first: the biggest challenge is concern #1, extras follow it.
  const chooseChallenge = (key) => {
    const rest = form.concerns.filter((k) => k !== key).slice(0, MAX_CONCERNS - 1);
    pick({ concerns: [key, ...rest] }, `${CONCERNS[key].label}. We'll build around that.`);
  };
  const toggleAlso = (key) => {
    if (form.concerns.includes(key)) {
      set({ concerns: form.concerns.filter((k) => k !== key) });
      return;
    }
    if (form.concerns.length >= MAX_CONCERNS) return;
    pick({ concerns: [...form.concerns, key] }, `${CONCERNS[key].label} added.`);
  };
  const toggleProduct = (o) => {
    const has = form.currentProducts.includes(o.value);
    set({ currentProducts: has ? form.currentProducts.filter((p) => p !== o.value) : [...form.currentProducts, o.value] });
    say(has ? `Okay, no ${o.label.toLowerCase()}.` : `${o.label}: we'll build on it, not double up.`);
  };

  const missing = (id) => {
    switch (id) {
      case "about": return v2
        ? (!form.age || !form.sex ? "Please scroll to your age and pick your sex to continue." : "")
        : (!form.birthDate || !form.sex ? "Please add your date of birth and sex to continue." : "");
      case "challenge": return form.concerns.length === 0 ? "Please pick your biggest challenge." : "";
      case "type": return !form.skinType ? (v2 ? "Answer the questions, or tell us your skin type." : "Please pick your skin type.") : "";
      case "sensitivity": return !form.sensitivity ? "Please pick how reactive your skin is." : "";
      case "sun": return !form.phototype ? "Please pick the closest match." : "";
      case "concerns": return form.concerns.length === 0 ? "Please pick at least one concern." : "";
      case "rate": return form.concerns.some((k) => !form.ratings[k]) ? "Please rate each concern." : "";
      case "life": return !form.sleep || !form.outdoor || !form.stress || form.smoker === null ? "Please answer each question." : "";
      case "safety": return (!male && !form.pregnancy) || !form.routineTime ? "Please answer both to build a safe plan." : "";
      case "length": return !form.planMonths ? "Please pick how long you'd like to work on your skin." : "";
      default: return "";
    }
  };

  const goTo = (n) => {
    setStep(n);
    setNote("");
  };

  const next = async () => {
    const problem = missing(steps[step].id);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    if (step < steps.length - 1) {
      goTo(step + 1);
      return;
    }

    // Anything left unanswered (an older account, or a skipped step) sends them back to it.
    const gap = steps.findIndex((s) => missing(s.id));
    if (gap >= 0) {
      goTo(gap);
      setError(missing(steps[gap].id));
      return;
    }

    const payload = {
      birthDate: v2 ? resolveBirthDate(form.birthDate, form.age) : form.birthDate,
      sex: form.sex,
      skinType: form.skinType,
      concerns: form.concerns.map((key) => ({ key, rating: form.ratings[key] })),
      sensitivity: form.sensitivity,
      phototype: form.phototype,
      currentProducts: form.currentProducts,
      sleep: form.sleep,
      outdoor: form.outdoor,
      smoker: form.smoker === true,
      stress: form.stress,
      pregnancy: male ? "no" : form.pregnancy,
      routineTime: form.routineTime,
      planMonths: form.planMonths,
      ...(v2 ? { flow: "v2", ageYears: form.age, primaryChallenge: form.concerns[0], countryCode: form.countryCode || undefined } : {}),
    };
    const validation = validateOnboarding(payload);
    if (!validation.isValid) {
      setError(validation.error || "Please check your answers.");
      return;
    }
    setLoading(true);
    try {
      const res = await onSubmit(payload);
      // On success the caller navigates away, so the button stays busy.
      if (!res?.success) {
        setError(res?.error || "Something went wrong.");
        setLoading(false);
      } else if (!stayBusy) {
        setLoading(false);
      }
    } catch {
      setError("Something went wrong, please try again later");
      setLoading(false);
    }
  };

  const back = () => {
    setError("");
    goTo(Math.max(0, step - 1));
  };

  const current = steps[step];
  const last = step === steps.length - 1;

  const progress = v2 && fit ? (JOURNEY.questions * (step + 1)) / steps.length : (step + 1) / steps.length;

  return (
    <div className={`flex-1 flex justify-center px-5 ${fit ? "py-3" : "py-4 sm:py-8"}`}>
      <div className="w-full max-w-md">
        <div
          className={`flex flex-col ${
            fit ? "h-[calc(100dvh-5.5rem)] max-h-[44rem] min-h-[29rem]" : "h-[calc(100dvh-12rem)] max-h-[44rem] min-h-[28rem]"
          }`}
        >
          <div className="shrink-0 pt-1 pb-3">
            <div className="flex items-center justify-between mb-2.5 h-5">
              <p className="tk-eyebrow">{step + 1} of {steps.length}</p>
              {step > 0 && (
                <button type="button" onClick={back} disabled={loading} className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-primary disabled:opacity-50">
                  <ArrowLeft size={13} aria-hidden="true" /> Back
                </button>
              )}
            </div>
            <JourneyProgress value={progress} label={`Question ${step + 1} of ${steps.length}`} />
            <h1 key={current.id} className="text-2xl sm:text-[1.7rem] font-semibold tracking-tight text-primary leading-tight mt-5 tk-anim-2">{current.title}</h1>
            <p className="text-sm text-muted leading-snug mt-1.5 min-h-[2.5rem]">{current.sub}</p>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto py-2 -mx-1 px-1">
            <div key={current.id} className="space-y-3 tk-anim-2">
              {current.id === "challenge" && (
                <div className="grid grid-cols-2 gap-2">
                  {CONCERN_KEYS.map((key) => {
                    const on = form.concerns[0] === key;
                    return (
                      <button key={key} type="button" onClick={() => chooseChallenge(key)} aria-pressed={on} className={`${tile(on)} h-[4.1rem]`}>
                        <span className="block pr-5">{CONCERNS[key].label}</span>
                        <span className="block text-xs font-normal text-muted mt-px leading-tight line-clamp-2">{CONCERNS[key].blurb}</span>
                        {on && <Tick />}
                      </button>
                    );
                  })}
                </div>
              )}

              {current.id === "also" && (
                <div className="grid grid-cols-2 gap-2">
                  {CONCERN_KEYS.filter((key) => key !== form.concerns[0]).map((key) => {
                    const on = form.concerns.includes(key);
                    const full = !on && form.concerns.length >= MAX_CONCERNS;
                    return (
                      <button key={key} type="button" onClick={() => toggleAlso(key)} aria-pressed={on} disabled={full} className={`${tile(on)} h-[4.1rem] disabled:opacity-40`}>
                        <span className="block pr-5">{CONCERNS[key].label}</span>
                        <span className="block text-xs font-normal text-muted mt-px leading-tight line-clamp-2">{CONCERNS[key].blurb}</span>
                        {on && <Tick />}
                      </button>
                    );
                  })}
                </div>
              )}

              {current.id === "preview" && <PreviewStep concern={form.concerns[0]} />}

              {current.id === "country" && (
                <CountryPicker value={form.countryCode} onPick={(code) => pick({ countryCode: code }, `${countryName(code)}.`)} />
              )}

              {current.id === "about" && v2 && (
                <>
                  <AgeWheel value={form.age} onChange={(age) => pick({ age }, "")} />
                  <Field label="Sex">
                    <div className="grid grid-cols-2 gap-2">
                      {SEX_OPTIONS.map((opt) => (
                        <Choice key={opt} on={form.sex === opt} onClick={() => pick({ sex: opt }, "Got it.")} center>
                          {opt === "prefer_not_to_say" ? "Prefer not to say" : opt.charAt(0).toUpperCase() + opt.slice(1)}
                        </Choice>
                      ))}
                    </div>
                  </Field>
                </>
              )}

              {current.id === "about" && !v2 && (
                <>
                  <Field label="Date of birth">
                    <input
                      type="date"
                      value={form.birthDate}
                      onChange={(e) => pick({ birthDate: e.target.value }, e.target.value ? "Got it." : "")}
                      className="tk-input"
                    />
                  </Field>
                  <Field label="Sex">
                    <div className="grid grid-cols-2 gap-2">
                      {SEX_OPTIONS.map((opt) => (
                        <Choice key={opt} on={form.sex === opt} onClick={() => pick({ sex: opt }, "Got it.")} center>
                          {opt === "prefer_not_to_say" ? "Prefer not to say" : opt.charAt(0).toUpperCase() + opt.slice(1)}
                        </Choice>
                      ))}
                    </div>
                  </Field>
                </>
              )}

              {current.id === "type" && v2 && <TypeQuiz form={form} pick={pick} />}

              {current.id === "type" && !v2 && (
                <div className="space-y-2">
                  {SKIN_TYPES.map((type) => (
                    <Choice key={type} on={form.skinType === type} onClick={() => pick({ skinType: type }, KIN_SKIN_TYPE[type])} icon={SKIN_TYPE_INFO[type].icon} hint={SKIN_TYPE_INFO[type].hint}>
                      <span className="capitalize">{type}</span>
                    </Choice>
                  ))}
                </div>
              )}

              {current.id === "sensitivity" && (
                <div className="space-y-2.5">
                  {SENSITIVITY_OPTIONS.map((o) => (
                    <Choice key={o.value} on={form.sensitivity === o.value} onClick={() => pick({ sensitivity: o.value }, KIN_SENSITIVITY[o.value])} className="py-3.5">
                      <span className="text-sm font-semibold">{o.label}</span>
                      <span className="block text-xs font-normal text-muted mt-0.5">{o.hint}</span>
                    </Choice>
                  ))}
                </div>
              )}

              {current.id === "sun" && (
                <div className="space-y-2">
                  {SUN_REACTIONS.map((o) => (
                    <Choice key={o.value} on={form.phototype === o.value} onClick={() => pick({ phototype: o.value }, phototypeLine(o.value))}>
                      {o.label}
                    </Choice>
                  ))}
                  <p className="text-xs text-muted pt-0.5">This is the Fitzpatrick scale dermatologists use.</p>
                </div>
              )}

              {current.id === "concerns" && !v2 && (
                <div className="grid grid-cols-2 gap-2">
                  {CONCERN_KEYS.map((key) => {
                    const rank = form.concerns.indexOf(key);
                    const on = rank >= 0;
                    const full = !on && form.concerns.length >= MAX_CONCERNS;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleConcern(key)}
                        aria-pressed={on}
                        disabled={full}
                        className={`${tile(on)} h-[4.1rem] disabled:opacity-40`}
                      >
                        <span className="block pr-5">{CONCERNS[key].label}</span>
                        <span className="block text-xs font-normal text-muted mt-px leading-tight line-clamp-2">{CONCERNS[key].blurb}</span>
                        {on && (
                          <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-accent text-white text-[11px] font-semibold flex items-center justify-center" aria-label={`Priority ${rank + 1}`}>
                            {rank + 1}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {current.id === "rate" && (
                <div className="space-y-3.5">
                  {form.concerns.map((key) => (
                    <fieldset key={key}>
                      <legend className="text-sm font-semibold text-primary mb-1.5">{CONCERNS[key].label}</legend>
                      <div className="grid grid-cols-5 gap-1.5">
                        {[1, 2, 3, 4, 5].map((n) => {
                          const on = form.ratings[key] === n;
                          return (
                            <button
                              key={n}
                              type="button"
                              onClick={() => pick({ ratings: { ...form.ratings, [key]: n } }, KIN_RATING[n])}
                              aria-pressed={on}
                              className={`rounded-xl border px-0.5 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                                on ? `${RATING_TONES[n]} ring-1 font-semibold` : "bg-paper border-line text-muted hover:border-accent/50"
                              }`}
                            >
                              <span className={`block text-lg font-semibold tabular-nums leading-none ${on ? "" : "text-primary"}`}>{n}</span>
                              <span className="block text-[10px] leading-tight mt-1 truncate">{RATING_LABELS[n]}</span>
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>
                  ))}
                </div>
              )}

              {current.id === "routine" && (
                <div className="grid grid-cols-2 gap-2">
                  {CURRENT_PRODUCTS.map((o) => (
                    <Choice key={o.value} on={form.currentProducts.includes(o.value)} onClick={() => toggleProduct(o)} className="min-h-[3.25rem]">
                      {o.label}
                    </Choice>
                  ))}
                  <p className="col-span-2 text-xs text-muted pt-0.5">Pick everything you use at least weekly. Nothing is fine too.</p>
                </div>
              )}

              {current.id === "life" && (
                <>
                  <Field label="How much do you sleep?">
                    <div className="grid grid-cols-3 gap-2">
                      {SLEEP_OPTIONS.map((o) => <Choice key={o.value} on={form.sleep === o.value} onClick={() => pick({ sleep: o.value }, KIN_SLEEP[o.value])} center>{o.label}</Choice>)}
                    </div>
                  </Field>
                  <Field label="Time in the sun">
                    <div className="grid grid-cols-3 gap-2">
                      {OUTDOOR_OPTIONS.map((o) => <Choice key={o.value} on={form.outdoor === o.value} onClick={() => pick({ outdoor: o.value }, KIN_OUTDOOR[o.value])} center>{o.label}</Choice>)}
                    </div>
                  </Field>
                  <Field label="Stress level">
                    <div className="grid grid-cols-3 gap-2">
                      {STRESS_OPTIONS.map((o) => <Choice key={o.value} on={form.stress === o.value} onClick={() => pick({ stress: o.value }, KIN_STRESS[o.value])} center>{o.label}</Choice>)}
                    </div>
                  </Field>
                  <Field label="Do you smoke or vape?">
                    <div className="grid grid-cols-2 gap-2">
                      <Choice on={form.smoker === false} onClick={() => pick({ smoker: false }, KIN_SMOKER.false)} icon={Moon} center>No</Choice>
                      <Choice on={form.smoker === true} onClick={() => pick({ smoker: true }, KIN_SMOKER.true)} icon={Cigarette} center>Yes</Choice>
                    </div>
                  </Field>
                </>
              )}

              {current.id === "safety" && (
                <>
                  {!male && (
                    <Field label="Pregnant, breastfeeding or trying to conceive?">
                      <div className="grid grid-cols-3 gap-2">
                        {PREGNANCY_SHORT.map((o) => (
                          <Choice key={o.value} on={form.pregnancy === o.value} onClick={() => pick({ pregnancy: o.value }, KIN_PREGNANCY[o.value])} icon={o.value === "yes" ? Baby : undefined} center>
                            {o.label}
                          </Choice>
                        ))}
                      </div>
                      <p className="text-xs text-muted mt-1.5 flex items-start gap-1.5">
                        <ShieldCheck size={13} className="shrink-0 mt-0.5 text-accent" />
                        Some ingredients (like retinoids) aren&apos;t advised then. If you skip this, we keep to the gentlest options.
                      </p>
                    </Field>
                  )}
                  <Field label="How much time do you want to spend?">
                    <div className="space-y-2">
                      {ROUTINE_TIME_OPTIONS.map((o) => (
                        <Choice key={o.value} on={form.routineTime === o.value} onClick={() => pick({ routineTime: o.value }, KIN_TIME[o.value])} hint={o.hint}>
                          {o.label}
                        </Choice>
                      ))}
                    </div>
                  </Field>
                </>
              )}

              {current.id === "length" && (
                <>
                  <DurationPicker value={form.planMonths} onChange={(n) => pick({ planMonths: n }, kinMonths(n))} compact />
                  <p className="text-xs text-muted">You can change this any time from your plan.</p>
                </>
              )}
            </div>
          </div>

          <div className="shrink-0 pt-2 pb-3">
            {/* One quiet line: the reaction to your answer, or what is missing. Fixed height so the form never jumps. */}
            {error ? (
              <p role="alert" className="min-h-[2.5rem] flex items-center text-[13px] leading-snug font-medium text-danger">{error}</p>
            ) : (
              <p aria-live="polite" className="min-h-[2.5rem] flex items-center text-[13px] leading-snug text-muted">{note}</p>
            )}
            <button
              type="button"
              onClick={next}
              disabled={loading}
              className="tk-pill-btn tk-btn-primary w-full flex justify-center items-center gap-2 disabled:opacity-50"
            >
              {loading ? <Loader2 size={18} className="animate-spin" /> : last ? finalLabel : <>Continue <ArrowRight size={16} aria-hidden="true" /></>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
