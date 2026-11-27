import WeekDots from "@/app/plan/WeekDots";

function Row({ label, now, before, unit = "" }) {
  const has = typeof now === "number";
  const diff = has && typeof before === "number" ? now - before : null;
  return (
    <li className="flex items-baseline justify-between gap-3">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-right">
        <span className="text-base font-semibold text-primary tabular-nums">{has ? `${now}${unit}` : "—"}</span>
        <span className="block tk-text-micro text-muted">
          {typeof before === "number" ? `last month ${before}${unit}` : "no data last month"}
          {diff !== null && diff !== 0 && ` · ${diff > 0 ? "+" : ""}${diff}`}
        </span>
      </span>
    </li>
  );
}

/** This month against last month, as flat rows. Only ever you against you. */
export default function ConsistencyRows({ activity, longestStreak = 0, stepsTotal = 0 }) {
  if (!activity) return null;
  const { monthDays, prevMonthDays, monthScore, prevMonthScore } = activity;
  const week = { steps: activity.weekSteps, todayIndex: activity.weekTodayIndex };
  return (
    <section className="tk-section" aria-label="You versus you">
      <h2 className="tk-section-title">This month vs last</h2>
      <WeekDots week={week} stepsTotal={stepsTotal} />
      <ul className="tk-rows">
        <Row label="Days of care" now={monthDays} before={prevMonthDays} />
        <Row label="Average skin score" now={monthScore} before={prevMonthScore} />
        <li className="flex items-baseline justify-between gap-3">
          <span className="text-sm text-muted">Longest streak</span>
          <span className="text-base font-semibold text-primary tabular-nums">{longestStreak > 0 ? `${longestStreak} days` : "—"}</span>
        </li>
      </ul>
    </section>
  );
}
