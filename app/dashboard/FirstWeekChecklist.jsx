import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";

/**
 * "Your first week": the few things that make the plan work. Shows only the
 * next one as a row (goal gradient: a bar for how far along) and keeps the full
 * list one tap away. Gone for good once all are done.
 */
export default function FirstWeekChecklist({ items }) {
  const done = items.filter((i) => i.done).length;
  if (done >= items.length) return null;
  const next = items.find((i) => !i.done);
  const pct = Math.round((done / items.length) * 100);

  const nextRow = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-primary">{next.label}</span>
        {next.hint && <span className="block text-xs text-muted mt-0.5">{next.hint}</span>}
      </span>
      {next.href && <ChevronRight size={16} className="text-muted shrink-0" aria-hidden="true" />}
    </>
  );

  return (
    <section aria-label="Your first week">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-primary">Your first week</h3>
        <span className="text-xs text-muted tabular-nums">{done} of {items.length} done</span>
      </div>
      <span
        className="mt-2 block h-1.5 rounded-full bg-line overflow-hidden"
        role="progressbar"
        aria-label="First week progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <span className="block h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </span>
      {next.href ? (
        <Link href={next.href} className="mt-3 flex items-center gap-3 group">{nextRow}</Link>
      ) : (
        <div className="mt-3 flex items-center gap-3">{nextRow}</div>
      )}
      <details className="mt-2 group/all">
        <summary className="cursor-pointer text-xs font-medium text-muted hover:text-primary list-none">See all steps</summary>
        <ul className="mt-2 space-y-1.5">
          {items.map((i) => (
            <li key={i.label} className="flex items-center gap-2.5 text-sm">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${i.done ? "bg-accent text-white" : "bg-line"}`} aria-hidden="true">
                {i.done && <Check size={11} strokeWidth={3} />}
              </span>
              <span className={i.done ? "text-muted line-through" : "text-primary"}>{i.label}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
