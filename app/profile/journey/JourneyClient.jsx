"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Sun, Moon, Heart, Trash2 } from "lucide-react";
import { saveJournalEntry, deleteJournalEntry } from "@/app/lib/journey-actions";
import { SKIN_FEELINGS, JOURNAL_MAX_CHARS } from "@/lib/journal";

const feelingOf = (value) => SKIN_FEELINGS.find((f) => f.value === value);

function StepList({ title, icon: Icon, steps }) {
  return (
    <div>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-primary mb-1"><Icon size={15} className="text-accent" aria-hidden="true" /> {title}</h3>
      {steps.length ? (
        <ul className="tk-rows">
          {steps.map((s) => (
            <li key={s.id}>
              <p className="text-sm text-primary leading-snug">{s.text}</p>
              {s.why && <p className="text-xs text-muted mt-1 leading-snug">{s.why}</p>}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">No steps yet.</p>}
    </div>
  );
}

function Journal({ initial }) {
  const [entries, setEntries] = useState(initial.entries);
  const today = initial.today;
  const todays = entries.find((e) => e.dayKey === today);
  const [text, setText] = useState(todays?.text || "");
  const [feeling, setFeeling] = useState(todays?.feeling || null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const save = () => {
    setError("");
    setSaved(false);
    startTransition(async () => {
      const res = await saveJournalEntry({ text, feeling });
      if (!res.success) return setError(res.error || "Could not save.");
      setEntries((list) => [res.entry, ...list.filter((e) => e.dayKey !== res.entry.dayKey)]);
      setSaved(true);
    });
  };

  const remove = (entry) => {
    startTransition(async () => {
      const res = await deleteJournalEntry(entry.id);
      if (!res.success) return setError(res.error || "Could not delete.");
      setEntries((list) => list.filter((e) => e.id !== entry.id));
      if (entry.dayKey === today) { setText(""); setFeeling(null); }
    });
  };

  const past = entries.filter((e) => e.dayKey !== today);

  return (
    <section className="tk-section" aria-label="Journal">
      <h2 className="tk-section-title">Journal</h2>
      <p className="text-sm text-muted">A private note to yourself. How is your skin today?</p>

      <div className="flex flex-wrap gap-2" role="group" aria-label="How your skin feels">
        {SKIN_FEELINGS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={feeling === f.value}
            onClick={() => { setFeeling(feeling === f.value ? null : f.value); setSaved(false); }}
            className={`tk-chip ${feeling === f.value ? "!bg-accent !text-white" : ""}`}
          >
            <span aria-hidden="true">{f.emoji}</span> {f.label}
          </button>
        ))}
      </div>

      <textarea
        value={text}
        maxLength={JOURNAL_MAX_CHARS}
        rows={4}
        onChange={(e) => { setText(e.target.value); setSaved(false); }}
        placeholder="Today my skin feels…"
        aria-label="Today's note"
        className="tk-input w-full resize-y"
      />
      <div className="mt-1 flex items-center justify-between text-xs text-muted">
        <span>{text.length}/{JOURNAL_MAX_CHARS}</span>
        <span role="status">{saved ? "Saved" : ""}</span>
      </div>
      {error && <p role="alert" className="text-sm text-danger mt-2">{error}</p>}
      <button type="button" onClick={save} disabled={pending} className="tk-pill-btn tk-btn-primary mt-3 px-5 py-2.5 text-sm disabled:opacity-60">
        {pending ? "Saving…" : todays ? "Update today's note" : "Save today's note"}
      </button>

      {past.length > 0 && (
        <ul className="tk-rows mt-4">
          {past.map((e) => {
            const f = feelingOf(e.feeling);
            return (
              <li key={e.id}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-muted">{e.dayKey}{f && <span className="ml-2 font-normal">{f.emoji} {f.label}</span>}</p>
                  <button type="button" onClick={() => remove(e)} disabled={pending} aria-label={`Delete note from ${e.dayKey}`} className="w-11 h-11 -m-3 flex items-center justify-center text-faint hover:text-danger"><Trash2 size={14} /></button>
                </div>
                {e.text && <p className="text-sm text-primary mt-1 whitespace-pre-wrap break-words">{e.text}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function JourneyClient({ overview, journal }) {
  return (
    <div className="tk-stack">
      <section className="tk-section" aria-label="Your routine">
        <div className="flex items-center justify-between gap-3">
          <h2 className="tk-section-title">Your routine</h2>
          {overview.routine && <Link href="/routine" className="text-sm font-semibold text-accent hover:text-accent-deep">Open plan</Link>}
        </div>
        {overview.routine ? (
          <div className="space-y-5">
            <StepList title="Morning" icon={Sun} steps={overview.routine.am} />
            <StepList title="Evening" icon={Moon} steps={overview.routine.pm} />
          </div>
        ) : <p className="text-sm text-muted">You don&apos;t have a plan yet. <Link href="/routine" className="font-semibold text-accent">Build one</Link>.</p>}
      </section>

      <section className="tk-section" aria-label="Saved products">
        <div className="flex items-center justify-between gap-3">
          <h2 className="tk-section-title">Saved products</h2>
          <Link href="/products" className="text-sm font-semibold text-accent hover:text-accent-deep">Product check</Link>
        </div>
        {overview.products.length ? (
          <ul className="tk-rows">
            {overview.products.map((p) => (
              <li key={p.id}>
                <p className="text-sm font-medium text-primary">{p.name}</p>
                {p.note && <p className="text-xs text-muted mt-0.5">{p.note}</p>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted">Nothing saved yet. Check a product and add it to your shelf.</p>}

        {overview.liked.length > 0 && (
          <div className="mt-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-primary mb-2"><Heart size={15} className="text-accent" aria-hidden="true" /> Liked ingredients</h3>
            <p className="flex flex-wrap gap-2">{overview.liked.map((l) => <span key={l.cls} className="tk-chip">{l.label}</span>)}</p>
          </div>
        )}
      </section>

      <Journal initial={journal} />
    </div>
  );
}
