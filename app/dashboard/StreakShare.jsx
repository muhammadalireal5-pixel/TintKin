"use client";

import { useRef, useState } from "react";
import { Share2, Flame } from "lucide-react";
import { useToast } from "@/app/components/ToastProvider";
import { shareNodeAsPng } from "./shareImage";

/**
 * "Day N of care" card, rendered off-screen and shared as an image. Only
 * shown for an active streak. No score or health claims, just the habit.
 */
export default function StreakShare({ streak, className = "" }) {
  const { showToast } = useToast();
  const cardRef = useRef(null);
  const [busy, setBusy] = useState(false);
  if (!(streak > 0)) return null;

  const onShare = async () => {
    if (!cardRef.current) return;
    setBusy(true);
    try {
      const r = await shareNodeAsPng(cardRef.current, { filename: "tintkin-streak.png", title: `Day ${streak} of care` });
      if (r === "downloaded") showToast({ type: "success", title: "Card saved", message: "Your streak card is ready to share." });
    } catch {
      showToast({ type: "error", title: "Share failed", message: "Could not make the card. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={onShare} disabled={busy} className={`tk-pill-btn tk-btn-ghost w-full px-4 py-2 text-sm disabled:opacity-60 ${className}`}>
        <Flame size={14} /> {busy ? "Making card..." : "Share my streak card"}
      </button>
      <div aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0 }}>
        <div
          ref={cardRef}
          style={{ width: 360, padding: 28, borderRadius: 32, background: "linear-gradient(160deg, #FCF4F2 0%, #F8DCE1 100%)", textAlign: "center", fontFamily: "inherit" }}
        >
          <span style={{ fontFamily: "var(--font-wordmark)", fontWeight: 600, fontSize: 32, color: "#6B3342" }}>tintkin</span>
          <div style={{ background: "#fff", border: "1px solid #EFDCDC", borderRadius: 24, padding: "32px 16px", margin: "22px 0" }}>
            <p style={{ fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "#8a6a72", fontWeight: 600 }}>Day</p>
            <p style={{ fontSize: 84, lineHeight: 1, fontWeight: 600, color: "#B5546A", margin: "6px 0" }}>{streak}</p>
            <p style={{ fontSize: 18, fontWeight: 600, color: "#6B3342" }}>of care</p>
            <p style={{ fontSize: 12, color: "#8a6a72", marginTop: 10 }}>Showing up for my skin, one step at a time.</p>
          </div>
          <p style={{ fontSize: 12, fontWeight: 700, color: "#6B3342", letterSpacing: "0.05em" }}>tintkin.com</p>
        </div>
      </div>
    </>
  );
}
