"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { submitCheckInRatings } from "@/app/lib/plan-actions";
import { RATING_LABELS } from "@/lib/constants/profile";

// Warmer as the rating improves, so a glance shows how the skin feels.
const TONES = [
  "",
  "bg-danger-soft text-danger border-danger/30",
  "bg-accent-soft text-accent-deep border-accent/30",
  "bg-blush text-primary border-line",
  "bg-success-soft text-success border-success/30",
  "bg-success text-white border-success",
];

/**
 * The self-rated check-in: "how does this feel right now?" for each focus area,
 * 1 to 5. Completes the due check-in (no scan needed), or adds ratings to a
 * check-in a scan already completed.
 */
export default function RatingsForm({ plan, title = "How does your skin feel today?", cta = "Save my check-in" }) {
  const router = useRouter();
  const focus = plan.progress.focus.filter((f) => f.scale === "rating");
  const [ratings, setRatings] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!focus.length) return null;
  const ready = focus.every((f) => ratings[f.metric]);

  const save = async () => {
    setSaving(true);
    setError("");
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const res = await submitCheckInRatings(ratings, tz);
    if (res?.success) {
      router.refresh();
    } else {
      setError(res?.error || "We couldn't save that. Please try again.");
      setSaving(false);
    }
  };

  return (
    <section className="tk-card p-4" aria-label="Check-in">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-medium text-primary">{title}</p>
        <p className="text-xs text-muted shrink-0">1 {RATING_LABELS[1].toLowerCase()} to 5 {RATING_LABELS[5].toLowerCase()}</p>
      </div>

      <div className="mt-3 divide-y divide-line">
        {focus.map((f) => (
          <fieldset key={f.metric} className="py-2.5 first:pt-0 last:pb-0 sm:flex sm:items-center sm:justify-between sm:gap-4">
            <legend className="float-left w-full sm:float-none sm:w-auto sm:min-w-0 text-sm text-primary mb-1.5 sm:mb-0">
              <span className="font-medium">{f.label}</span>{" "}
              <span className="text-xs text-muted">
                {ratings[f.metric] ? RATING_LABELS[ratings[f.metric]] : `started at ${RATING_LABELS[f.baseline]}`}
              </span>
            </legend>
            <div className="grid grid-cols-5 gap-1 clear-both sm:w-60 sm:shrink-0">
              {[1, 2, 3, 4, 5].map((n) => {
                const on = ratings[f.metric] === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRatings((r) => ({ ...r, [f.metric]: n }))}
                    aria-pressed={on}
                    aria-label={`${f.label}: ${n}, ${RATING_LABELS[n]}`}
                    className={`h-9 rounded-lg border text-sm tabular-nums transition-colors ${
                      on ? `${TONES[n]} font-medium` : "bg-paper border-line text-muted hover:border-accent/50"
                    }`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>

      {error && <p className="text-sm text-danger mt-4" role="alert">{error}</p>}
      <button type="button" onClick={save} disabled={!ready || saving} className="tk-pill-btn tk-btn-primary w-full mt-4 py-2.5 disabled:opacity-50">
        {saving ? <Loader2 size={16} className="animate-spin" /> : null} {cta}
      </button>
    </section>
  );
}
