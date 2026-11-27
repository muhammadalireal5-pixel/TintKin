"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Share2, Camera, ImageOff } from "lucide-react";
import { ReactCompareSlider, ReactCompareSliderImage, ReactCompareSliderHandle } from "react-compare-slider";
import { useToast } from "@/app/components/ToastProvider";
import { shareNodeAsPng } from "@/app/dashboard/shareImage";
import { compareScans, formatDelta } from "@/lib/compare";
import { METRIC_LABELS } from "@/lib/constants/metrics";

const ARROW = "→";
const fmtDate = (d) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** First scan vs latest scan: photos (when kept), date gap and per-metric changes. */
export default function CompareSection({ data }) {
  const { showToast } = useToast();
  const cardRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const { first, latest, photosKept } = data || {};
  const cmp = compareScans(first, latest);

  if (!cmp) {
    return (
      <div className="text-center py-6">
        <div className="tk-icon-circle w-12 h-12 mx-auto mb-3"><Camera size={20} className="text-accent" /></div>
        <h3 className="text-base font-semibold text-primary mb-1">Your before and after starts here</h3>
        <p className="text-sm text-muted max-w-sm mx-auto mb-4">
          Once you have two scans, you can compare your first with your latest. Scan again in a few weeks to see how your skin is changing.
        </p>
        <Link href="/capture" className="tk-pill-btn tk-btn-primary inline-flex px-5 py-2 text-sm">Scan again</Link>
      </div>
    );
  }

  const hasPhotos = Boolean(first.imageUrl && latest.imageUrl);

  const onShare = async () => {
    if (!cardRef.current) return;
    setBusy(true);
    try {
      const r = await shareNodeAsPng(cardRef.current, { filename: "tintkin-before-after.png", title: "My TintKin before and after" });
      if (r === "downloaded") showToast({ type: "success", title: "Card saved", message: "Your comparison card is ready to share." });
    } catch {
      showToast({ type: "error", title: "Share failed", message: "Could not make the card. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tk-card p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-[15px] font-semibold text-primary">First scan vs latest</h2>
          <p className="text-xs text-muted">{fmtDate(first.takenAt)} to {fmtDate(latest.takenAt)} ({cmp.gapLabel})</p>
        </div>
        <button type="button" onClick={onShare} disabled={busy} className="tk-pill-btn tk-btn-soft px-4 py-2 text-sm shrink-0 disabled:opacity-60">
          <Share2 size={14} /> {busy ? "Making..." : "Share card"}
        </button>
      </div>

      {hasPhotos ? (
        <div className="relative rounded-2xl overflow-hidden bg-blush mb-4" style={{ aspectRatio: "4/3" }}>
          <ReactCompareSlider
            handle={<ReactCompareSliderHandle buttonStyle={{ background: "rgba(255,255,255,0.9)", border: "1px solid var(--tk-border-solid)", color: "var(--tk-accent)" }} linesStyle={{ opacity: 0.6, color: "#FFFFFF" }} />}
            itemOne={<ReactCompareSliderImage src={first.imageUrl} alt="Your first scan" className="w-full h-full object-cover" />}
            itemTwo={<ReactCompareSliderImage src={latest.imageUrl} alt="Your latest scan" className="w-full h-full object-cover" />}
            className="w-full h-full"
          />
          <span className="absolute left-2 top-2 tk-chip">First</span>
          <span className="absolute right-2 top-2 tk-chip">Latest</span>
        </div>
      ) : (
        <div className="flex items-start gap-2.5 rounded-xl bg-blush/70 px-3 py-2.5 mb-4 text-xs text-muted">
          <ImageOff size={15} className="text-accent shrink-0 mt-0.5" />
          <p>
            {photosKept === false
              ? "You chose not to keep photos after analysis, so only your scores are compared. You can change this in Settings."
              : "To protect your privacy, TintKin keeps only your newest photo, so this comparison uses your scores."}
          </p>
        </div>
      )}

      <Rows cmp={cmp} />
      <p className="text-[11px] text-muted mt-3">Scores can shift with lighting and angle. Treat changes as a guide, not a promise.</p>

      {/* Off-screen share card: stats only, no face photos. */}
      <div aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0 }}>
        <div ref={cardRef} style={{ width: 360, padding: 28, borderRadius: 32, background: "linear-gradient(160deg, #FCF4F2 0%, #F8DCE1 100%)", textAlign: "center" }}>
          <span style={{ fontFamily: "var(--font-wordmark)", fontWeight: 600, fontSize: 32, color: "#6B3342" }}>tintkin</span>
          <p style={{ fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "#8a6a72", fontWeight: 600, margin: "14px 0 10px" }}>
            My skin journey - {cmp.gapLabel}
          </p>
          <div style={{ background: "#fff", border: "1px solid #EFDCDC", borderRadius: 24, padding: "20px 16px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14 }}>
              <div><p style={{ fontSize: 10, color: "#8a6a72" }}>{fmtDate(first.takenAt)}</p><p style={{ fontSize: 40, fontWeight: 600, color: "#6B3342" }}>{first.overallScore ?? "-"}</p></div>
              <span style={{ fontSize: 22, color: "#B5546A" }}>{ARROW}</span>
              <div><p style={{ fontSize: 10, color: "#8a6a72" }}>{fmtDate(latest.takenAt)}</p><p style={{ fontSize: 40, fontWeight: 600, color: "#B5546A" }}>{latest.overallScore ?? "-"}</p></div>
            </div>
            <div style={{ marginTop: 14, textAlign: "left" }}>
              {cmp.metrics.filter((m) => m.change !== null).map((m) => (
                <div key={m.key} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0", color: "#6B3342" }}>
                  <span>{METRIC_LABELS[m.key]}</span>
                  <span style={{ fontWeight: 700 }}>{m.from} {ARROW} {m.to} ({formatDelta(m.change)})</span>
                </div>
              ))}
            </div>
          </div>
          <p style={{ fontSize: 11, color: "#8a6a72", marginTop: 12 }}>Results vary from person to person.</p>
          <p style={{ fontSize: 12, fontWeight: 700, color: "#6B3342", marginTop: 6 }}>tintkin.com</p>
        </div>
      </div>
    </div>
  );
}

function Rows({ cmp }) {
  return (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-4">
      <li className="col-span-2 flex justify-between text-sm">
        <span className="font-medium text-primary">Overall</span>
        <span className="font-semibold text-primary">{formatDelta(cmp.overall)}</span>
      </li>
      {cmp.metrics.map((m) => (
        <li key={m.key} className="flex justify-between items-end text-xs">
          <span className="font-medium text-muted">{METRIC_LABELS[m.key]}</span>
          <span className="text-sm font-semibold text-primary">
            {m.from ?? "-"} <span className="text-muted">to</span> {m.to ?? "-"} <span className={m.change > 0 ? "text-success" : "text-muted"}>({formatDelta(m.change)})</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
