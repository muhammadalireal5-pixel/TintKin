import Link from "next/link";
import { ScanFace, ArrowRight } from "lucide-react";

/**
 * Shown on Today until the user has a scan. A scan is never needed for the
 * plan; it only adds measured numbers next to the self-ratings. Flat, so it
 * reads as "what is coming" rather than another card.
 */
export default function ScanInvite() {
  return (
    <section aria-label="Optional progress scan" className="flex items-start gap-3">
      <span className="tk-icon-circle w-10 h-10 shrink-0"><ScanFace size={18} /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-primary">See your progress in numbers</p>
        <p className="text-sm text-muted mt-0.5">Optional. A scan measures your skin, so check-ins show real change. Your plan works without it.</p>
        <Link href="/capture" className="tk-pill-btn tk-btn-soft mt-3 px-4 py-2.5 text-sm">
          Scan <ArrowRight size={14} />
        </Link>
      </div>
    </section>
  );
}
