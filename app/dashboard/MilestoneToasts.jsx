"use client";

import { useEffect } from "react";
import { useToast } from "@/app/components/ToastProvider";
import { kinSay } from "@/app/components/companion/store";
import { milestoneLine } from "@/app/components/companion/brain";

/**
 * One toast per newly reached milestone, then Kin adds one line. It is
 * persisted as unlocked server-side, so a reload does not repeat it.
 * Renders nothing, so streaming it in never moves the page.
 */
export default function MilestoneToasts({ titles }) {
  const { showToast } = useToast();
  const first = titles?.[0];
  const count = titles?.length || 0;
  useEffect(() => {
    if (!first) return undefined;
    const more = count - 1;
    showToast({
      type: "success",
      title: `Milestone reached: ${first}`,
      message: more > 0 ? `And ${more} more in your trophy case.` : "See it in your trophy case.",
      duration: 6000,
    });
    const t = window.setTimeout(() => kinSay(milestoneLine(first)), 1500);
    return () => window.clearTimeout(t);
  }, [first, count, showToast]);
  return null;
}
