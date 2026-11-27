// Everything the companion ("Kin") says is hard-coded here: a small rules
// engine over the account snapshot (see getCompanionState) and the time of day.
// No AI calls, so it is instant, free and predictable.

export const dayKeyNow = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const TIPS = [
  "Scan in soft daylight, facing a window, so your check-ins are comparable.",
  "Sunscreen is the single biggest thing you can do for spots and fine lines.",
  "A finished morning routine beats a perfect plan.",
  "Try the What-If simulator to preview how your routine could change your skin.",
  "Skin changes slowly. One check-in scan a week, in the same light, shows your progress best.",
  "Your plan has two focus areas. Their progress shows on your plan page.",
  "Tick steps as you do them. It keeps your streak and your plan honest.",
  "Felt a sting? Say so in your check-in. Your actives rest, then restart one step lower.",
  "Thinking of buying something new? Run a product check first to spot clashes with your plan.",
  "A one-tap mirror check each day is how you earn a scan.",
];

// Tips are shuffled once per day (seeded by the date) so tapping "Tip" never
// walks the same fixed order.
export const nextTip = (i, day = dayKeyNow()) => {
  let seed = 0;
  for (const ch of day) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const order = TIPS.map((_, n) => n);
  for (let n = order.length - 1; n > 0; n--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (n + 1);
    [order[n], order[j]] = [order[j], order[n]];
  }
  return TIPS[order[i % order.length]];
};

// Kin may volunteer at most this many reminders per day.
export const DAILY_REMINDER_CAP = 1;
export const remindersToday = (seen, today) =>
  Object.entries(seen || {}).filter(([id, day]) => day === today && id !== "tip" && id !== "say" && !id.startsWith("tour-") && !id.startsWith("greet-")).length;

/**
 * Guided tours, shown step by step. `target` is an optional CSS selector to
 * highlight (elements carry data-tour="..." attributes).
 */
export const TOURS = {
  scan: {
    path: "/capture",
    offer: "Want a 30-second walkthrough of your first scan?",
    steps: [
      { text: "Find soft, natural light. Facing a window works best." },
      { text: "Take off glasses, pull your hair back and keep a relaxed, neutral face." },
      { text: "No filters or heavy makeup, so the scan reads your real skin." },
      { text: "Hold the phone at eye level, then tap the big round button." },
    ],
  },
  today: {
    path: "/dashboard",
    offer: "Want a 20-second look around your plan?",
    steps: [
      { text: "This is your next step. Tap it to open today's routine and tick things off.", target: '[data-tour="plan-card"]' },
      { text: "Use the bottom bar to move around: Plan, Progress and Profile. The round button is for optional progress scans.", target: '[data-tour="nav"]' },
      { text: "Under Explore you'll find What-If, Reports, the Leaderboard and the Shop. That is the tour.", target: '[data-tour="explore"]' },
    ],
  },
};

/**
 * Pick the one message worth interrupting for right now.
 * Returns { id, text, cta?: {label, href}, tour?: key, urgent?: true } or null.
 * `seen` maps message id -> day key it last showed, so each reminder shows
 * at most once per day. Kin only volunteers real information: a streak at
 * risk, a check-in or report waiting, a one-time offer. Anything the page
 * already says (the next routine step, banners) is left to the page.
 */
export function pickMessage({ state, pathname, hour, seen, tours, today }) {
  if (!state) return null;
  const done = (id) => seen?.[id] === today;

  // The first-scan welcome walks them through it on its own.
  if (pathname === "/welcome") return null;

  // 1. No plan yet: the plan comes first, and it needs no scan.
  if (!state.hasPlan) {
    if (pathname === "/capture") {
      if (!tours?.scan) return { id: "tour-offer-scan", text: TOURS.scan.offer, tour: "scan" };
      return null;
    }
    if (!done("first-plan")) {
      return {
        id: "first-plan",
        text: "I'm Kin. Let's build your plan; it takes a few seconds.",
        cta: { label: "Build my plan", href: "/welcome" },
      };
    }
    return null;
  }

  // 2. Warning: the streak ends tonight. Allowed past the usual cap, once a day.
  if (!state.activeToday && state.streak > 0 && hour >= 17 && !done("streak-risk")) {
    return {
      id: "streak-risk",
      urgent: true,
      text: `Your ${state.streak}-day streak ends tonight unless you tick one step.`,
      cta: { label: "Open my plan", href: "/routine" },
    };
  }

  // 3. Walkthrough of Today once they have a plan.
  if (pathname === "/dashboard" && !tours?.today) {
    return { id: "tour-offer-today", text: TOURS.today.offer, tour: "today" };
  }

  // Once, right after the first scan, on the home screen: offer gentle
  // reminders. The browser's own permission prompt only appears if they say yes.
  if (pathname === "/dashboard" && state.pushAskDue && !done("push-ask")) {
    return {
      id: "push-ask",
      text: "Want reminders for your routine? A couple a day at most.",
      cta: { label: "Yes, remind me", action: "enable-push" },
    };
  }

  // 4. Things waiting elsewhere. On the home screen the hero and banner already say it.
  if (remindersToday(seen, today) >= DAILY_REMINDER_CAP) return null;
  if (pathname !== "/dashboard") {
    if (state.checkInDue && !done("check-in-due")) {
      return {
        id: "check-in-due",
        text: "Your check-in is ready. It takes 30 seconds and shows what your plan has changed.",
        cta: { label: "Do my check-in", href: "/routine" },
      };
    }
    if (state.reportReady && !done("report-ready")) {
      return {
        id: "report-ready",
        text: "Your skin report is ready to read.",
        cta: { label: "View report", href: "/reports" },
      };
    }
  }
  return null;
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/**
 * A line for arriving on a page. Kin does not greet: the only arrival line is
 * after a first scan, which carries a fact (it is the starting point).
 */
export function pageGreeting(pathname, { name, justScanned } = {}) {
  if (justScanned && pathname === "/dashboard") {
    return `Scan complete${name ? `, ${name}` : ""}. That is your starting point; the next scan shows the change.`;
  }
  return null;
}

// Kin only celebrates real actions: a routine step, a finished routine, a
// milestone. Never a bare click on a button, tab or toggle.
export const ROUTINE_PRAISE = {
  step: (left) =>
    left > 0
      ? pick([`Done. ${left} to go today.`, `${left} left today.`, `Ticked. ${left} more and you're set.`])
      : "That was the last step today.",
  get am() {
    return pick([
      "Morning routine done.",
      "Morning done. Evening is next.",
      "Every morning step ticked.",
    ]);
  },
  get pm() {
    return pick([
      "Evening routine done. Your skin repairs overnight.",
      "Evening wrapped up.",
      "All evening steps ticked.",
    ]);
  },
  get all() {
    return pick([
      "Both routines done today. That is what moves the needle.",
      "Morning and evening both done.",
      "A full routine day, logged.",
    ]);
  },
};

/** One line when a milestone unlocks, then Kin goes quiet about it. */
export const milestoneLine = (title) =>
  pick([`New milestone: ${title}.`, `${title}. That one's yours now.`, `You reached "${title}".`]);
