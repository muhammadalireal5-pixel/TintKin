"use client";

import { useSyncExternalStore } from "react";

// Where each banner remembers that it was dismissed or snoozed. Mirrors the
// banners' own logic so a dismissed banner never blocks the next one in line.
const readFlag = (key) => {
  try { return localStorage.getItem(key) === "true"; } catch { return false; }
};
const readSnooze = (key) => {
  try {
    const until = Number(localStorage.getItem(key));
    return Number.isFinite(until) && until > Date.now();
  } catch { return false; }
};
const DISMISSED = {
  profileV2: () => readFlag("tintkin_dismissed_profile_v2"),
  freshness: () => readSnooze("tk:freshness-snooze"),
  location: () => readFlag("tintkin_dismissed_location"),
};

const subscribe = (notify) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};

/**
 * The dashboard shows at most one banner at a time. The server passes the
 * eligible banners in priority order (first = most important); this shows the
 * first one that has not been dismissed on this device. The rest wait.
 */
export default function BannerQueue({ items }) {
  const ids = items.map((i) => i.id);
  // Server and hydration render nothing; the client then picks the banner.
  const activeId = useSyncExternalStore(
    subscribe,
    () => ids.find((id) => !DISMISSED[id]?.()) ?? "",
    () => ""
  );
  const active = items.find((i) => i.id === activeId);
  if (!active) return null;
  return <div key={active.id}>{active.node}</div>;
}
