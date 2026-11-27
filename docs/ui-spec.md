# TintKin UI/UX spec (all pages follow this)

Goal: every screen answers "what should I do right now?" with one clear
action, then calmly shows the rest. Warm, human, not a stack of identical boxes.

## Surfaces (globals.css, bottom section)
1. **Hero** `tk-hero` (+ `tk-hero-btn` for its button): exactly ONE per screen. It holds the
   next best action (tick next step, build plan, do check-in). White text on accent gradient.
2. **Standard** `tk-card`: use sparingly, for self-contained interactive things (a form, a chart,
   a scan result). Never wrap plain lists or headings in a card.
3. **Flat**: a `tk-section` with a `tk-section-title` and `tk-rows` (divided rows) directly on the
   page background. Default for lists, settings, history, metrics rows.

Page skeleton: PageHeader -> (optional single banner) -> Hero -> `tk-stack` of sections
grouped into at most 3-4 labelled groups. Group gap (2rem) > in-group gap.

## Laws we apply
- Tesler: the system decides (next action, which banner), not the user.
- Hick: <= 1 primary action per screen, 2-3 secondary. Collapse the rest ("More").
- Miller: group into <= 5-7 chunks with titles.
- Fitts: primary button large (>= 44px), full width on phones, thumb zone.
- Von Restorff: only the hero is visually loud. Everything else recedes.
- Zeigarnik / goal-gradient: show progress toward the unfinished thing (day X of N, steps left).
- Peak-end: spend motion on peaks (tick a step, plan reveal, milestone); keep the rest still.
- Doherty/aesthetic-usability: skeletons or optimistic UI, nothing blank, nothing janky.
- Jakob: keep standard nav and patterns; personality goes in details and copy.

## Banners
At most ONE banner at a time on a page, chosen by priority; the rest wait. Never stack prompts.

## Kin (the companion)
- The floating companion is the ONLY Kin chat entry point. No "Ask Kin" cards inline.
- Kin speaks unprompted only when it carries real information (milestone, warning, plan change).
  No generic greetings ("Hello beautiful human"), no per-page cheerleading on every visit.
- Kin avatar appears inline only at moments: welcome/plan reveal, commit, milestones, empty states.
- Never two Kin voices on one screen.

## Copy
Short, specific, warm. Say what will happen and what to do. No filler, no exclamation spam,
no "gorgeous/beautiful". Empty states: a skeleton of what is coming + one button.

## Motion
Spring easing `cubic-bezier(0.34,1.56,0.64,1)` for taps/ticks. Existing classes: tk-pop, tk-anim-N,
tk-flash, tk-burst, tk-shock. Always respect prefers-reduced-motion (CSS media query or matchMedia).
Animate transform/opacity only.

## Hard rules for editors
- Do not break behavior, server actions, data flow, auth/redirect logic, or tests.
- Do not edit app/globals.css, docs/ui-spec.md, proxy.js, or files outside your assignment.
  Use Tailwind utilities + the primitives above. Need a new primitive? Say so in your report.
- Keep accessibility: labels, focus rings, aria, 16px+ inputs, contrast. Mobile first, check lg layout.
- Run `npx eslint <files you changed>` and fix errors. Do NOT run git commit/push.
- Report: what you changed per file, any behavior you were unsure about, anything left.
