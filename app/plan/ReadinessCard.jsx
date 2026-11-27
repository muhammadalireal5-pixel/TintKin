import { ShieldCheck, Gauge, HeartPulse } from "lucide-react";
import { INGREDIENT_CLASSES } from "@/lib/plan/knowledge";

const LEVELS = {
  green: { title: "Ready for your full routine", tone: "text-success", icon: ShieldCheck, fallback: "No reactions lately. Your actives run on their scheduled nights." },
  amber: { title: "An easy day", tone: "text-warn", icon: Gauge, fallback: "We hold your actives where they are today." },
  red: { title: "Recovery day", tone: "text-danger", icon: HeartPulse, fallback: "Barrier care only until your skin settles." },
};

/** Flat one-liner under the hero: how ready the skin is today and why. */
export default function ReadinessCard({ coach }) {
  if (!coach?.readiness) return null;
  const level = LEVELS[coach.readiness.level] ?? LEVELS.green;
  const Icon = level.icon;
  const reason = coach.readiness.reasons?.[0] ?? level.fallback;
  return (
    <section className="flex items-start gap-3" aria-label="Skin readiness today">
      <Icon size={20} className={`shrink-0 mt-0.5 ${level.tone}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-primary">{level.title}</p>
        <p className="text-sm text-muted leading-snug line-clamp-2">{reason}</p>
        {coach.ladders?.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {coach.ladders.slice(0, 3).map((l) => (
              <span key={l.id} className="tk-chip">{INGREDIENT_CLASSES[l.cls]?.label ?? "Active"} · {l.schedule}</span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
