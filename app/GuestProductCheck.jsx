"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, ShieldCheck, TriangleAlert, OctagonAlert, Info } from "lucide-react";
import { guestCheckProduct } from "@/app/lib/guest-actions";
import { GUEST_EXAMPLE, GUEST_MAX_CHARS } from "@/lib/plan/guest-check";

const VERDICT = {
  good: { label: "Looks useful", tone: "bg-success-soft text-success", icon: ShieldCheck },
  neutral: { label: "No clash, no clear benefit", tone: "bg-blush text-muted", icon: Info },
  caution: { label: "Use with care", tone: "bg-warn-soft text-warn", icon: TriangleAlert },
  avoid: { label: "Not recommended", tone: "bg-danger-soft text-danger", icon: OctagonAlert },
};

export default function GuestProductCheck() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [report, setReport] = useState(null);

  const submit = async () => {
    if (busy || text.trim().length < 10) return;
    setBusy(true);
    setError(null);
    const res = await guestCheckProduct(text).catch(() => null);
    setBusy(false);
    if (!res?.success) {
      setReport(null);
      setError(res?.error ?? "Something went wrong. Please try again.");
      return;
    }
    setReport(res.report);
  };

  const v = report ? VERDICT[report.verdict] ?? VERDICT.neutral : null;
  const Icon = v?.icon;

  return (
    <section className="tk-container py-12 sm:py-16" aria-labelledby="try-title">
      <div className="max-w-2xl mx-auto mb-6">
        <h2 id="try-title" className="text-3xl sm:text-4xl font-semibold tracking-tight text-primary mb-3">Try a product check, no account</h2>
        <p className="text-muted">Paste the ingredient list from any product. See what it does and what to watch for.</p>
      </div>
      <div className="tk-card p-4 sm:p-6 max-w-2xl mx-auto flex flex-col gap-3">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={GUEST_MAX_CHARS}
          rows={4}
          placeholder="Aqua, Glycerin, Niacinamide, ..."
          aria-label="Ingredient list"
          className="w-full resize-none rounded-2xl border border-line bg-paper px-4 py-3 text-base text-primary placeholder:text-faint"
        />
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
          <button type="button" className="tk-chip self-start" onClick={() => setText(GUEST_EXAMPLE)}>Use an example</button>
          <button type="button" onClick={submit} disabled={busy || text.trim().length < 10} className="tk-pill-btn tk-btn-primary py-3 px-6 text-sm">
            {busy ? <><Loader2 size={16} className="animate-spin" /> Checking…</> : "Check this product"}
          </button>
        </div>
        <p className="min-h-5 text-xs text-danger" aria-live="polite">{error}</p>

        {report && (
          <div className="flex flex-col gap-3 pt-3 border-t border-line">
            <div className="flex items-center gap-3">
              <span className={`shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${v.tone}`}><Icon size={19} aria-hidden="true" /></span>
              <p className="text-sm text-muted"><span className="text-[15px] font-semibold text-primary">{v.label}</span> · general result · {report.ingredientCount} ingredients read</p>
            </div>
            {report.classes.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">{report.classes.map((c) => <span key={c.cls} className="tk-chip">{c.label}</span>)}</div>
            ) : (
              <p className="text-sm text-muted">No key actives we track. Likely a base product such as a cleanser or simple moisturiser.</p>
            )}
            {report.cautions.length > 0 && (
              <ul className="space-y-1.5">
                {report.cautions.map((c) => <li key={c} className="text-sm leading-snug rounded-xl px-3 py-2 bg-warn-soft text-warn">{c}</li>)}
              </ul>
            )}
            <p className="text-sm text-primary">{report.note}</p>
            <Link href="/sign-up" className="tk-pill-btn tk-btn-primary w-full sm:w-auto sm:self-start">Check it against your plan</Link>
            <p className="text-xs text-faint leading-relaxed">{report.disclaimer}</p>
          </div>
        )}
      </div>
    </section>
  );
}
