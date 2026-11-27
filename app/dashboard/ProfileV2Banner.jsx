"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Sparkles, ArrowRight, X } from "lucide-react";

const KEY = "tintkin_dismissed_profile_v2";
const subscribe = (notify) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};
const readDismissed = () => {
  try { return localStorage.getItem(KEY) === "true"; } catch { return false; }
};

/**
 * Offered to people who answered the original questionnaire. Their plan keeps
 * working as it is; this only invites them to refresh their answers in the new
 * goal-first flow, and goes away for good when dismissed.
 */
export default function ProfileV2Banner() {
  const [hidden, setHidden] = useState(false);
  const dismissed = useSyncExternalStore(subscribe, readDismissed, () => true);
  if (hidden || dismissed) return null;

  const dismiss = () => {
    setHidden(true);
    try { localStorage.setItem(KEY, "true"); } catch { /* dismissal just will not stick */ }
  };

  return (
    <div className="tk-card p-4 flex items-center gap-3 !bg-accent-soft">
      <span className="tk-icon-circle w-10 h-10 bg-paper shrink-0"><Sparkles size={18} aria-hidden="true" /></span>
      <Link href="/profile/skin" className="min-w-0 flex-1 group">
        <span className="block text-sm font-semibold text-primary">Refresh your skin profile</span>
        <span className="block text-xs text-muted">New questions: your biggest challenge, a skin type quiz and your country. Your plan stays as it is until you choose to update it.</span>
      </Link>
      <Link href="/profile/skin" aria-label="Refresh your skin profile" className="text-accent shrink-0"><ArrowRight size={16} /></Link>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="text-muted hover:text-primary shrink-0"><X size={16} /></button>
    </div>
  );
}
