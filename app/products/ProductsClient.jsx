"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ClipboardList, Camera, Loader2, ShieldCheck, TriangleAlert, OctagonAlert, Info, Sun, Moon, FlaskConical, Target, Bookmark, Trash2, Heart, Sparkles } from "lucide-react";
import SegmentedTabs from "@/app/components/ui/SegmentedTabs";
import { checkProductAction, addToShelfAction, removeFromShelfAction, toggleLikedIngredientAction } from "@/app/lib/product-actions";
import { kinSay } from "@/app/components/companion/store";

const MAX_EDGE = 1400;

const BADGE_TONE = {
  fit: "bg-success-soft text-success",
  care: "bg-warn-soft text-warn",
  avoid: "bg-danger-soft text-danger",
};

function ShelfCard({ shelf, audit, onRemove, onShow, busyId }) {
  return (
    <section className="tk-section" aria-label="My shelf">
      <h2 className="tk-section-title">My shelf</h2>
      {shelf.length === 0 ? (
        <p className="text-sm text-muted">Save a checked product to keep it here. We&apos;ll check your whole shelf for clashing actives.</p>
      ) : (
        <>
          <ul className="tk-rows">
            {shelf.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <button type="button" onClick={() => onShow(p.id)} className="min-w-0 flex-1 text-left min-h-11">
                  <span className="block text-sm font-medium text-primary truncate">{p.name || "Unnamed product"}</span>
                  <span className={`inline-block mt-1 text-xs font-semibold rounded-full px-2.5 py-0.5 ${BADGE_TONE[p.badge.key]}`}>{p.badge.label}</span>
                </button>
                <button type="button" onClick={() => onRemove(p.id)} disabled={busyId === p.id} aria-label={`Remove ${p.name || "product"} from shelf`} className="shrink-0 w-11 h-11 flex items-center justify-center rounded-full text-faint hover:text-danger transition-colors">
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <div className="pt-1" aria-label="Shelf audit">
            <h3 className="text-sm font-semibold text-primary">Shelf audit</h3>
            {audit.headline && <p className={`text-xs mb-2 ${audit.status === "review" || audit.locked ? "text-warn" : "text-success"}`}>{audit.headline}</p>}
            {audit.findings.length > 0 && (
              <ul className="space-y-1.5">
                {audit.findings.map((f) => (
                  <li key={f.msg} className={`text-sm leading-snug rounded-xl px-3 py-2 ${f.level === "caution" ? "bg-warn-soft text-warn" : "bg-blush text-muted"}`}>
                    <span className="block text-[11px] font-semibold uppercase tracking-wide opacity-70">{AUDIT_LABEL[f.kind] ?? "Note"}</span>
                    {f.msg}
                    {f.fix && <span className="block mt-0.5 font-medium">{f.fix}</span>}
                  </li>
                ))}
              </ul>
            )}
            {audit.locked > 0 && (
              <p className="mt-2 text-sm text-muted">
                {audit.locked} more {audit.locked === 1 ? "insight" : "insights"} about doubled-up or unsuitable products.{" "}
                <Link href="/pricing" className="font-semibold text-accent">See them with an upgrade</Link>
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

const AUDIT_LABEL = { conflict: "Clash", redundant: "Doubled up", mismatch: "Not right for you" };

const VERDICT = {
  good: { label: "Fits your plan", tone: "bg-success-soft text-success", icon: ShieldCheck },
  neutral: { label: "No clash, no clear benefit", tone: "bg-blush text-muted", icon: Info },
  caution: { label: "Use with care", tone: "bg-warn-soft text-warn", icon: TriangleAlert },
  avoid: { label: "Not for you right now", tone: "bg-danger-soft text-danger", icon: OctagonAlert },
};

// Kin only speaks when the result carries a warning; good results speak for themselves.
const KIN_LINES = {
  caution: "A couple of things to watch with that one. I listed them.",
  avoid: "I'd leave that one on the shelf for now. Here's why.",
};

async function shrinkImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function quotaLine(quota) {
  if (!quota || quota.limit == null) return "Unlimited checks on your plan.";
  return `${quota.left} of ${quota.limit} free checks left this month.`;
}

function HeartButton({ cls, label, liked, onToggle }) {
  return (
    <button
      type="button"
      onClick={() => onToggle(cls, !liked)}
      aria-pressed={liked}
      aria-label={liked ? `Remove ${label} from liked ingredients` : `Save ${label} to liked ingredients`}
      className="tk-chip shrink-0 min-w-11 min-h-11 justify-center"
    >
      <Heart size={14} aria-hidden="true" className={liked ? "fill-current text-accent" : ""} />
    </button>
  );
}

function IngredientsCard({ suggestions, liked, onLike }) {
  if (!suggestions.length) return null;
  return (
    <section className="tk-section" aria-label="Ingredients for you">
      <h2 className="tk-section-title">Ingredients to look for</h2>
      <ul className="tk-rows">
        {suggestions.map((s) => (
          <li key={s.cls} className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-primary">{s.label}{s.using && <span className="ml-1.5 text-xs font-normal text-success">you use this</span>}</p>
              <p className="text-sm text-muted leading-snug">{s.benefit}</p>
              {s.helps.length > 0 && <p className="mt-1 text-xs text-faint">Helps with {s.helps.join(", ").toLowerCase()}.</p>}
              {s.note && <p className="mt-0.5 text-xs text-warn">{s.note}</p>}
            </div>
            <HeartButton cls={s.cls} label={s.label} liked={liked.includes(s.cls)} onToggle={onLike} />
          </li>
        ))}
      </ul>
      <p className="text-xs text-faint">Ingredients only, not product picks. Patch test anything new.</p>
    </section>
  );
}

function Report({ check, liked, onLike }) {
  const r = check.report;
  const v = VERDICT[r.verdict] ?? VERDICT.neutral;
  const Icon = v.icon;
  const meaningful = r.classes.filter((c) => !c.trace);
  const trace = r.classes.filter((c) => c.trace);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className={`shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${v.tone}`}>
          <Icon size={19} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-primary truncate">{check.name || "Your product"}</p>
          <p className="text-sm text-muted">{v.label} · {check.ingredientCount} ingredients read</p>
        </div>
        {r.score != null && (
          <div className="ml-auto text-right shrink-0" aria-label={`Match score ${r.score} out of 100, ${r.scoreLabel}`}>
            <p className="text-2xl font-semibold leading-none text-primary">{r.score}<span className="text-xs font-normal text-muted">/100</span></p>
            <p className="text-xs text-muted mt-1">{r.scoreLabel}</p>
          </div>
        )}
      </div>
      {r.scoreParts?.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted">Why this score</summary>
          <ul className="mt-1.5 space-y-0.5">
            {r.scoreParts.map((x) => (
              <li key={x.label} className="flex justify-between gap-3 text-primary"><span>{x.label}</span><span className={x.points < 0 ? "text-danger" : "text-success"}>{x.points > 0 ? "+" : ""}{x.points}</span></li>
            ))}
          </ul>
        </details>
      )}

      <div>
        <p className="tk-section-title mb-1.5 flex items-center gap-1.5"><FlaskConical size={13} aria-hidden="true" /> What it does</p>
        {meaningful.length ? (
          <ul className="space-y-2">
            {meaningful.map((c) => (
              <li key={c.cls} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-primary">{c.label} <span className="font-normal text-faint">({c.names.join(", ")})</span></p>
                  {c.benefit && <p className="text-sm text-muted leading-snug">{c.benefit}</p>}
                </div>
                <HeartButton cls={c.cls} label={c.label} liked={liked.includes(c.cls)} onToggle={onLike} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No key actives we track. Likely a base product such as a cleanser or a simple moisturiser.</p>
        )}
        {trace.length > 0 && <p className="mt-1.5 text-xs text-faint">Only a trace of {trace.map((c) => c.label.toLowerCase()).join(", ")} (listed after the preservatives).</p>}
      </div>

      {r.fit.length > 0 && (
        <div>
          <p className="tk-section-title mb-1.5 flex items-center gap-1.5"><Target size={13} aria-hidden="true" /> Fits your goals</p>
          <ul className="space-y-1">
            {r.fit.map((f) => (
              <li key={f.key} className="text-sm text-primary"><span className="font-medium">{f.label}</span> <span className="text-muted">through {f.by.join(" and ").toLowerCase()}</span></li>
            ))}
          </ul>
        </div>
      )}

      {(r.flags.length > 0 || r.conflicts.length > 0) && (
        <div>
          <p className="tk-section-title mb-1.5">Watch for</p>
          <ul className="space-y-1.5">
            {r.flags.map((f) => (
              <li key={f.msg} className={`text-sm leading-snug rounded-xl px-3 py-2 ${f.level === "avoid" ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn"}`}>{f.msg}</li>
            ))}
            {r.conflicts.map((c) => (
              <li key={c} className="text-sm leading-snug rounded-xl px-3 py-2 bg-warn-soft text-warn">{c}</li>
            ))}
          </ul>
        </div>
      )}

      {r.verdict !== "avoid" && (
        <div className="flex items-start gap-2 text-sm text-primary">
          {r.slot === "am" ? <Sun size={16} className="mt-0.5 text-muted shrink-0" /> : <Moon size={16} className="mt-0.5 text-muted shrink-0" />}
          <p><span className="font-medium">Where it goes: </span>{r.placement}</p>
        </div>
      )}

      <p className="text-xs text-faint leading-relaxed">{r.disclaimer}</p>
    </div>
  );
}

export default function ProductsClient({ initialChecks = [], initialQuota = null, initialShelf = [], initialAudit = { status: "clear", findings: [], headline: "", locked: 0 }, initialInsights = { suggestions: [], liked: [] } }) {
  const [mode, setMode] = useState("paste");
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [checks, setChecks] = useState(initialChecks);
  const [quota, setQuota] = useState(initialQuota);
  const [shownId, setShownId] = useState(initialChecks[0]?.id ?? null);
  const [shelf, setShelf] = useState(initialShelf);
  const [audit, setAudit] = useState(initialAudit);
  const [shelfBusy, setShelfBusy] = useState(null);
  const [liked, setLiked] = useState(initialInsights.liked ?? []);
  const fileRef = useRef(null);

  const shown = checks.find((c) => c.id === shownId) ?? null;
  const outOfChecks = quota?.limit != null && quota.left <= 0;
  const ready = mode === "paste" ? text.trim().length > 10 : Boolean(photo);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    try {
      setPhoto(await shrinkImage(file));
    } catch {
      setError("That photo couldn't be opened. Try another one.");
    }
  };

  const toggleLike = async (cls, on) => {
    const before = liked;
    setLiked(on ? [...before.filter((c) => c !== cls), cls] : before.filter((c) => c !== cls));
    const res = await toggleLikedIngredientAction({ cls, on }).catch(() => null);
    if (!res?.success) {
      setLiked(before);
      setError(res?.error ?? "Something went wrong. Please try again.");
      return;
    }
    setLiked(res.liked);
  };

  const toggleShelf = async (id, on) => {
    if (shelfBusy) return;
    setShelfBusy(id);
    setError(null);
    const res = await (on ? addToShelfAction({ id }) : removeFromShelfAction({ id })).catch(() => null);
    setShelfBusy(null);
    if (!res?.success) {
      setError(res?.error ?? "Something went wrong. Please try again.");
      return;
    }
    setShelf(res.shelf);
    setAudit(res.audit);
    setChecks((list) => list.map((c) => (c.id === id ? { ...c, onShelf: on } : c)));
  };

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const res = await checkProductAction(mode === "paste" ? { text, name } : { image: photo, name }).catch(() => null);
    setBusy(false);
    if (!res?.success) {
      setError(res?.error ?? "Something went wrong. Please try again.");
      if (res?.quota) setQuota(res.quota);
      return;
    }
    setChecks((list) => [res.check, ...list].slice(0, 8));
    setShownId(res.check.id);
    setQuota(res.quota);
    setText("");
    setName("");
    setPhoto(null);
    { const line = KIN_LINES[res.check.report.verdict]; if (line) kinSay(line); }
  };

  return (
    <div className="tk-stack">
      <div className="grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-6 items-start">
        <section className="tk-hero p-5 sm:p-6 flex flex-col gap-3" aria-label="Check a product">
          <div className="relative">
            <h2 className="text-xl font-semibold">Check a product</h2>
            <p className="text-sm text-white/85 mt-0.5">Paste the ingredients or snap the label. We compare it with your plan.</p>
          </div>
          <div className="relative rounded-full bg-paper p-0.5 text-primary">
            <SegmentedTabs
              label="How to add the product"
              value={mode}
              onChange={(m) => { setMode(m); setError(null); }}
              items={[
                { id: "paste", label: "Paste list", icon: <ClipboardList size={15} /> },
                { id: "photo", label: "Label photo", icon: <Camera size={15} /> },
              ]}
            />
          </div>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            aria-label="Product name (optional)"
            placeholder="Product name (optional)"
            className="tk-input relative w-full rounded-2xl border border-line bg-paper px-4 py-3 text-base text-primary placeholder:text-faint"
          />
          <div className="relative h-40">
            {mode === "paste" ? (
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={4000}
                placeholder="Aqua, Glycerin, Niacinamide, ..."
                aria-label="Ingredient list"
                className="w-full h-full resize-none rounded-2xl border border-line bg-paper px-4 py-3 text-base text-primary placeholder:text-faint"
              />
            ) : (
              <>
                <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full h-full rounded-2xl border border-dashed border-[var(--tk-border-strong)] bg-paper overflow-hidden flex flex-col items-center justify-center gap-2 text-muted hover:bg-blush"
                >
                  {photo ? (
                    <span role="img" aria-label="Your product label" className="block w-full h-full bg-center bg-contain bg-no-repeat" style={{ backgroundImage: `url(${photo})` }} />
                  ) : (
                    <>
                      <Camera size={24} aria-hidden="true" />
                      <span className="text-sm font-medium">Snap the ingredient list</span>
                      <span className="text-xs text-faint">Flat, in good light, the whole list in frame</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
          <button type="button" onClick={submit} disabled={!ready || busy || outOfChecks} className="tk-hero-btn relative w-full disabled:opacity-60">
            {busy ? <><Loader2 size={16} className="animate-spin motion-reduce:animate-none" /> Checking…</> : "Check against my plan"}
          </button>
          <p className="relative min-h-5 text-xs text-white/80" aria-live="polite">
            {error ? <span className="font-semibold text-white">{error}</span> : quotaLine(quota)}
            {outOfChecks && !error && <> <Link href="/pricing" className="font-semibold underline">Upgrade</Link></>}
          </p>
        </section>

        <section className="tk-card p-4 sm:p-5 lg:max-h-[calc(100dvh-12rem)] lg:overflow-y-auto" aria-label="Result">
          {shown ? (
            <div className="tk-pop" key={shown.id}>
              <Report check={shown} liked={liked} onLike={toggleLike} />
              <button
                type="button"
                onClick={() => toggleShelf(shown.id, !shown.onShelf)}
                disabled={shelfBusy === shown.id}
                className="tk-pill-btn tk-btn-ghost mt-4 w-full py-2.5 text-sm"
              >
                <Bookmark size={15} aria-hidden="true" /> {shown.onShelf ? "Remove from my shelf" : "Save to my shelf"}
              </button>
            </div>
          ) : (
            <div className="py-6 text-center">
              <p className="text-sm font-semibold text-primary">Your result shows here</p>
              <p className="mt-1 text-sm text-muted">A match score, what it does for you, and anything to watch for.</p>
            </div>
          )}
        </section>
      </div>

      {checks.length > 1 && (
        <section className="tk-section" aria-label="Recent checks">
          <h2 className="tk-section-title">Recent checks</h2>
          <div className="flex flex-wrap gap-1.5">
            {checks.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setShownId(c.id)}
                aria-pressed={c.id === shownId}
                className={`tk-chip max-w-[12rem] truncate ${c.id === shownId ? "ring-2 ring-accent/40" : ""}`}
              >
                {c.name || new Date(c.createdAt).toLocaleDateString()}
              </button>
            ))}
          </div>
        </section>
      )}

      <ShelfCard shelf={shelf} audit={audit} onRemove={(id) => toggleShelf(id, false)} onShow={(id) => { if (checks.some((c) => c.id === id)) setShownId(id); }} busyId={shelfBusy} />

      <IngredientsCard suggestions={initialInsights.suggestions ?? []} liked={liked} onLike={toggleLike} />
    </div>
  );
}
