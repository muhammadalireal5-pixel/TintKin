"use client";

import { openCookieSettings } from "@/lib/consent-client";

/** A text button that re-opens the cookie choices panel. Pass `className` to match the surrounding links. */
export default function CookieSettingsButton({ className = "", children = "Cookie settings" }) {
  return (
    <button type="button" onClick={openCookieSettings} className={className}>
      {children}
    </button>
  );
}
