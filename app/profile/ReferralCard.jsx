"use client";

import { useEffect, useState, useTransition } from "react";
import { Copy, Check } from "lucide-react";
import { getReferralInfo, applyReferralCode } from "@/app/lib/journey-actions";

const STORAGE_KEY = "tk_ref";

export default function ReferralCard() {
  const [info, setInfo] = useState(null);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let stored = "";
      try { stored = localStorage.getItem(STORAGE_KEY) || ""; } catch {}
      // A code from a friend's link (kept by the sign-up page) is applied once.
      if (stored) {
        try { localStorage.removeItem(STORAGE_KEY); } catch {}
        const res = await applyReferralCode(stored);
        if (!cancelled && res.success) setMessage(`Code applied. You got ${res.reward} extra ${res.reward === 1 ? "scan" : "scans"}.`);
      }
      const next = await getReferralInfo();
      if (!cancelled && next.success) setInfo(next);
    })();
    return () => { cancelled = true; };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(info.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const redeem = () => {
    setMessage("");
    startTransition(async () => {
      const res = await applyReferralCode(code);
      if (res.success) {
        setMessage(`Code applied. You got ${res.reward} extra ${res.reward === 1 ? "scan" : "scans"}.`);
        setInfo((i) => (i ? { ...i, alreadyReferred: true } : i));
      } else setMessage(res.error || "Could not apply that code.");
    });
  };

  if (!info) return null;

  return (
    <section className="tk-section" aria-label="Invite friends">
      <h2 className="tk-section-title">Invite a friend</h2>
      <p className="text-sm text-muted">
        You both get {info.rewardScans} extra {info.rewardScans === 1 ? "scan" : "scans"} when they join with your code.
        {info.count > 0 && <> {info.count} {info.count === 1 ? "friend has" : "friends have"} joined so far.</>}
        {info.rewardsLeft === 0 && " You have earned the most rewards you can."}
      </p>
      <div className="flex items-center gap-2">
        <code className="flex-1 rounded-xl bg-blush/60 px-3 py-2.5 text-center text-lg font-semibold tracking-widest text-primary">{info.code}</code>
        <button type="button" onClick={copy} className="tk-pill-btn tk-btn-soft px-4 py-2.5 text-sm" aria-label="Copy invite link">
          {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy link"}
        </button>
      </div>

      {!info.alreadyReferred && (
        <div className="pt-3 border-t border-line">
          <label htmlFor="ref-code" className="text-sm font-medium text-primary">Have a friend&apos;s code?</label>
          <div className="mt-2 flex gap-2">
            <input id="ref-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} autoCapitalize="characters" className="tk-input flex-1 uppercase" placeholder="ABCD2345" />
            <button type="button" onClick={redeem} disabled={pending || !code.trim()} className="tk-pill-btn tk-btn-primary px-4 py-2.5 text-sm disabled:opacity-60">Apply</button>
          </div>
        </div>
      )}
      {message && <p role="status" className="text-sm text-muted">{message}</p>}
    </section>
  );
}
