"use client";

import { useState } from "react";
import { Frown, Meh, Smile, SmilePlus, Laugh } from "lucide-react";
import { saveMirrorCheck } from "@/app/lib/actions";
import { kinSay, refreshCompanion } from "@/app/components/companion/store";

const FACES = [
  { value: 1, icon: Frown, label: "Rough" },
  { value: 2, icon: Meh, label: "Meh" },
  { value: 3, icon: Smile, label: "Okay" },
  { value: 4, icon: SmilePlus, label: "Good" },
  { value: 5, icon: Laugh, label: "Great" },
];

const THANKS = {
  1: "Logged. Keep care gentle today; your check-in will show if it continues.",
  2: "Logged. Small dips are normal.",
  3: "Logged. Steady is good.",
  4: "Logged. A good day.",
  5: "Logged. A few more days like this and you earn a scan to measure it.",
};

export default function MirrorCheck({ initial = null }) {
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);

  const pick = async (v) => {
    if (saving) return;
    const prev = value;
    setValue(v);
    setSaving(true);
    const res = await saveMirrorCheck(v, Intl.DateTimeFormat().resolvedOptions().timeZone).catch(() => null);
    setSaving(false);
    if (!res?.success) {
      setValue(prev);
      return;
    }
    kinSay(THANKS[v]);
    refreshCompanion();
  };

  return (
    <section aria-label="Mirror check">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-primary">How does your skin look today?</p>
        <p className="text-xs text-muted shrink-0">{value ? "Saved" : "One tap"}</p>
      </div>
      <div className="mt-3 grid grid-cols-5 gap-2" role="radiogroup" aria-label="Rate your skin today">
        {FACES.map((f) => {
          const on = value === f.value;
          return (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={f.label}
              onClick={() => pick(f.value)}
              className={`relative h-16 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors ${on ? "border-accent bg-accent-soft" : "border-line bg-paper hover:bg-blush"}`}
            >
              <f.icon size={20} strokeWidth={1.5} className={on ? "text-accent-deep" : "text-muted"} aria-hidden="true" />
              <span className={`text-xs font-medium ${on ? "text-accent-deep" : "text-muted"}`}>{f.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
