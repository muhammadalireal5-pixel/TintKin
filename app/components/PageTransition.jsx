"use client";

import { usePathname } from "next/navigation";

// Route-change fade. Pure CSS: the new page starts fading in as soon as it
// renders (no exit phase to wait for, no animation library on the critical path).
// Remounting on pathname change restarts the animation. Chrome lives in AppShell.
export default function PageTransition({ children }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="tk-page-in flex-1 flex flex-col w-full min-w-0">
      {children}
    </div>
  );
}
