# TintKin Architecture

Status: target architecture · 2026-11-27 · Built from the code as of commit `495170c`.
Items marked **[built]** exist today. **[gap]** means the code differs from the target and needs work. **[new]** is not started.

## 1. Goals, in priority order

1. **Safe by construction.** Face photos and health answers are the most sensitive data we hold. Authorisation, consent and deletion are enforced on the server, not in the UI.
2. **Cheap to run.** Every paid vendor call (YouCam, Qwen) must be justified, cached or avoided. The server does the minimum work per request.
3. **Pay as you go.** Revenue follows usage. Credits are the unit of account. A user never pays for capacity they didn't use.
4. **Predictable behaviour.** Anything with more than two states is a pure state machine with tests for illegal transitions.
5. **Fast on weak phones and slow networks.** First markets are Pakistan and Indonesia.

## 2. System overview

```
 Browser / PWA ──► Next.js (Vercel) ──► MongoDB Atlas      (users, plans, logs, credits)
   service worker     proxy.js: CSP nonce + route guards
   offline shell      server components + server actions ──► Cloudinary   (private images)
                      /api: webhooks, cron, health        ──► YouCam      (scan, simulation)   PAID
                                                          ──► Qwen        (LLM text)           PAID
                                                          ──► Payments    (credits purchase)
                                                          ──► Resend, Web Push, Sentry
```

Principle: the **deterministic engine (`lib/plan/*`) does the daily work for free**. Paid APIs are used only for measurement (YouCam) and language (Qwen), and never in the daily loop.

## 3. Layers and responsibilities

| Layer | Where | Rule |
|---|---|---|
| Edge | `proxy.js` | CSP nonce, redirect unauthenticated users from protected paths. No DB access. |
| Pages | `app/**/page.jsx` | Server components. Fetch once, pass plain props down. |
| Mutations | `app/lib/*-actions.js` | Server actions. Each starts with `requireUser()`, validates input, then calls a pure domain function. |
| Domain | `lib/**` | Pure functions, no I/O. State machines, scoring, plan engine, quota maths. Fully unit-tested. |
| Data | `app/lib/mongoose.js` | Schemas and indexes only. No business rules. |
| Vendors | `app/lib/youcam.js`, `qwen.js`, `lib/utils/polar.js`, `cloudinary*.js` | One module per vendor. Timeouts, retries and error mapping live here and nowhere else. |

**[gap]** `app/lib/actions.js` is 2,970 lines. Split it by domain (scans, simulations, routine logs, account, reports) so the import graph, the review surface and bundle tracing all shrink. Do this with no behaviour change.

## 4. Security architecture

### 4.1 Identity and sessions [built]
- Auth.js v5 with credentials and Google, JWT sessions, argon2 password hashing.
- `findSessionUserCached` loads the user once per request. A session version (`sv`) lets us revoke all sessions after a password reset.
- Admin uses a separate login and signed session (`ADMIN_SESSION_SECRET`) with a read-only viewer role.

### 4.2 Authorisation rules
1. Every server action and route handler begins with the session check. No exceptions.
2. Every query includes `userId` from the session. A user id is never taken from the client.
3. Image URLs the client sends are checked against ownership (`security-utils` tests cover this).
4. Admin mutations are blocked for the viewer role on the server.

**[new]** Add a lint rule or test that fails when an exported server action doesn't call `requireUser()` (or an explicit `// public` marker). This catches the most likely regression as the codebase grows.

### 4.3 Sensitive data
- Health answers are encrypted at rest (`field-crypto.js`, `encrypt-health-fields.mjs`). Journal text is encrypted.
- Images use Cloudinary `authenticated` delivery with signed URLs. **[gap]** The live migration (AUDIT M8) isn't confirmed done.
- Consent is recorded before any photo is sent to a vendor (`lib/consent.js`). Deletion removes DB rows and Cloudinary assets (`delete-account.js`); export covers all collections.
- PII is scrubbed from Sentry (`pii-scrubber.js`).

### 4.4 Abuse and cost protection
| Threat | Control | State |
|---|---|---|
| Credential stuffing | Per-IP and per-account rate limit (`RateLimit`, TTL index) | built; **[gap]** `ratelimits` compound index must be `unique` in prod |
| Quota bypass by parallel requests | Atomic reservation before the vendor call, refund on failure | built |
| Quota bypass by timezone change | Period keys normalised | built, tested |
| Referral farming | Cap 10 per referrer, redeem before first scan | built |
| Webhook replay or reorder | Idempotent order ids, `lastBillingEventAt` ordering in `lib/billing/subscription.js` | built |
| Free-tier scan farming for resale of VTO or analysis | Daily scan cap, per-account and per-device limits | **[new]** add device/IP signals before launch |
| Bot sign-ups consuming free credits | Email verification before free credits unlock; optional Turnstile on sign-up | **[new]** |

### 4.5 Headers and secrets [built]
CSP with nonce and `strict-dynamic`, HSTS, `X-Frame-Options: DENY`, `Permissions-Policy` limited to camera and geolocation. Secrets exist only in Vercel env vars. CI uses placeholder values.
**[new]** Add a startup check that fails the deployment if a required env var is missing, so a bad deploy never reaches users.

## 5. State machines

Rule: one pure function owns the transitions. Callers can't write the state field directly. Tests cover illegal transitions.

| Machine | File | States | Status |
|---|---|---|---|
| Subscription | `lib/billing/subscription.js` | none → active → cancelling → ended | built |
| Journey stage | `lib/journey.js` | needs_onboarding → needs_plan → active | built |
| Plan prompt | `lib/plan/state.js` | ratings > review > next_plan > check_in > none | built |
| Check-in | `lib/plan/state.js` | due → done / missed (terminal) | built |
| Capture | `app/capture/capture-machine.js` | idle → cropping → preview → checking → uploading → analyzing → done | built |
| Welcome / Commitment | `*-machine.js` | reducers with a failure state | built |
| **Credit ledger** | `lib/credits/ledger.js` | reserved → committed / refunded | **[new]**, see §6 |
| **Vendor job** | `lib/jobs/state.js` | queued → running → succeeded / failed / expired | **[new]**, see §7 |
| **Payment order** | `lib/billing/order.js` | pending → paid → refunded / failed | **[new]**, needed once there are several gateways |

## 6. Pay-as-you-go monetisation

### 6.1 Model
No subscription. Users buy **credit packs** and spend credits on scans, simulations and product checks. Plan building, daily sessions, check-ins, journal and streaks cost nothing, because they cost us nothing.

`lib/constants/credits.js` already prices credits from YouCam's real cost (scan 9 credits, simulation 4, at $0.048 a credit) and `creditBalance`, packs and the shop exist **[built]**. What changes:

- Keep a small **free monthly allowance** (for example 1 scan) so people experience the value before paying.
- Retire the `standard` and `premium` tiers once credits carry the model. Keep `tier` only as a fallback for existing subscribers during migration. The subscription state machine stays until the last subscriber ends.
- Show the cost in credits and in local currency before every paid action. Never charge without that confirmation.

### 6.2 Credit ledger (the key new piece)
`creditBalance` as a single number is fragile: a retry, a crash between the vendor call and the decrement, or a refund can corrupt it. Replace it with an append-only **ledger**:

```
CreditEntry { userId, delta, reason, ref, state, createdAt }
reason: purchase | scan | simulation | product_check | referral | refund | grant | expiry
state:  reserved → committed | refunded         (one pure transition function)
balance = sum(committed + reserved)             (cached on User, repaired from the ledger)
```

- **Reserve** atomically before the vendor call (`findOneAndUpdate` with `balance >= cost`). **Commit** on success, **refund** on any failure or timeout. Unique `ref` makes retries idempotent.
- Purchases are idempotent on the gateway's order id (already done for Polar; keep that rule for every gateway).
- Credits don't expire in the first version. Expiry is a legal and consumer-protection question; decide it with counsel before adding it.
- Admin refunds and grants write ledger rows, so every balance is auditable.

### 6.3 Pricing for Pakistan and Indonesia
- Priced in **PKR and IDR**, not converted USD. Small packs, for example the cost of two to three scans, because first purchases are small. Round numbers per country, stored in `ShopSettings` per currency **[new]**.
- Unit economics per credit already assume $0.048 YouCam cost. Add a **target margin per currency** and a check that fails the admin save if a pack falls below it, after gateway fees. Card and wallet fees are a larger share of a small pack, so set a minimum pack price.
- Watch the exchange rate. Reprice monthly from the admin panel. Don't hardcode.

### 6.4 Payments by market [new, decision needed]
The current gateway is Polar (merchant of record). **Before launch, verify that Polar can pay out to your company's country and that buyers in Pakistan and Indonesia can pay.** Many card payments from those markets fail on international cards, and card penetration is low.

Design for **multiple gateways behind one interface** (`lib/billing/gateway.js`: `createCheckout`, `verifyWebhook`, `parseOrder`). The credit ledger and the order state machine are gateway-independent.

| Market | Typical local methods | To investigate |
|---|---|---|
| Pakistan | Cards via a local processor, JazzCash, Easypaisa, bank transfer | processors that settle to your company account |
| Indonesia | QRIS, GoPay, OVO, DANA, virtual-account bank transfer | Xendit or Midtrans |
| Others | Cards | Polar as the default |

Choose the gateway by the user's country (`lib/utils/country.js` is already there). Tax: Polar handles VAT as merchant of record, while a local gateway does not, so confirm your own tax obligations per country.

## 7. Minimal load and minimal API calls

### 7.1 Where the cost comes from today
- **Dashboard load**: `getLatestData` fires about 15 Mongo queries (several `Selfie` queries on the same user, plus counts and activity windows) and the page is `force-dynamic`. Every open of the dashboard repeats them.
- **Hourly cron** loads every push subscriber and aggregates for all of them each hour, even when no one is at a reminder hour.
- **Vendors** are billed per call; only YouCam is protected by quotas, and Qwen costs aren't tied to credits.

### 7.2 Data fetching rules
1. **One read model per screen.** Each page calls a single function that returns exactly its view model. **[gap]** Merge the repeated `Selfie` queries in `getLatestData` into one query (last 20 selfies) and derive "latest", "latest analysed" and the first-three-scores from it in memory. This removes 4–5 queries per dashboard load.
2. **Counters, not counts.** Keep `selfieCount`, `simulationCount`, `reportCount` on `User`, incremented atomically on write. Replace `countDocuments` on every load. Repair with a script.
3. **Denormalise the hot summary.** Store `latestScore`, `latestScanAt` and `streak` on `User` at write time. The dashboard header then needs no scan query.
4. **Always `.lean()` and `.select()`.** 67 `.lean()` calls exist; enforce it with a review checklist. Never load image arrays or encrypted blobs unless the screen shows them.
5. **Index every query shape.** Existing indexes cover `userId + time` patterns. Add: `User` on `{ timezone, onboardingComplete }` for the cron (see 7.4), and verify with `explain()` on staging.
6. **Cache what isn't per-user.** Announcements, shop packs, prices, knowledge tables: `unstable_cache` or `"use cache"` with tags and `revalidateTag` on admin edit. Per-user data stays uncached but is fetched once per request (React `cache`, as done for the session user).
7. **Stream the slow parts.** The page shell renders from the cheap query. Charts, leaderboard and history load behind `<Suspense>`, so they never block first paint.

### 7.3 Vendor call rules
- **Never call a vendor twice for the same input.** Hash the image (or ingredient list) and keep the result keyed by `(userId, hash)`. A retap or retry returns the stored result and charges nothing.
- **Product checks**: normalise the ingredient list, then look up a shared, non-personal **ingredient-list cache** (hash → parsed ingredients and class tags). Most popular products repeat across users, so Qwen is called once per product, not once per user. Personal scoring then runs on the deterministic engine.
- **Qwen only where language adds value**: label OCR, Kin chat, plan explanations. Scoring, conflicts and shelf audit are already deterministic **[built]**; keep them that way. Kin chat is credit-metered or capped (`KIN_CHAT_MONTHLY`).
- **Check before you spend.** Run `image-quality.js` on the client and server first, and reject unusable photos before they reach YouCam **[built]**. Keep the check strict.
- **Compress on the device.** Resize and re-encode selfies on the client before upload. This cuts bandwidth for slow networks and shortens vendor time. Server `sharp` is the safety net, not the primary path.
- **Direct upload to Cloudinary** (`direct-upload.js`) keeps big files off the serverless function **[built]**; keep it the only path.
- **Backoff and budget** on 429s is already built for YouCam. Add a **circuit breaker**: after N consecutive vendor failures, stop calling it for a minute and show a calm "try again shortly" instead of burning retries.

### 7.4 Background work
- **Cron**: select only users whose local time is at a reminder slot, in the database query, not in JavaScript. Store `nextReminderAt` on the subscription (UTC) and query `nextReminderAt <= now`. The hourly run then touches only the due users and the cost scales with sends, not with the user base.
- **Long jobs** (scan, simulation) already poll within a time budget. For scale, move them to a **job record** (`queued → running → succeeded/failed`) and let the client poll a cheap status endpoint or listen over a push. This frees serverless time and makes retries safe. Needed once concurrent scans make the YouCam limit bite.
- **Rate-limit store**: the Mongo-backed limiter is fine at low volume. Move it to Redis (Upstash) if the request rate makes it a hot spot.

### 7.5 Client weight
- Charts (`recharts`), `lottie-web` and `framer-motion` load lazily (dashboard charts already do via `LazyCharts`). **[gap]** Audit the first-load JS of `/`, `/start` and `/sign-up` and keep the marketing and onboarding routes free of chart and animation libraries unless used above the fold.
- Replace the 5 remaining `<img>` tags with `next/image`; for avatars and thumbnails set explicit sizes.
- Respect `prefers-reduced-motion` and the user's data-saver setting; skip Lottie and autoplay on `saveData`.

## 8. App usability

- **One next action.** The dashboard shows one primary action (`NextActionHero`); everything else is secondary **[built]**. Keep this rule when adding features.
- **Offline-tolerant core loop.** Ticking a routine step must work with a poor connection: write locally, queue, and sync **[new]**. The service worker has an offline shell today; extend it to queue routine ticks and journal notes.
- **Language and currency.** Add i18n before launch: **Urdu** (right-to-left) and **Bahasa Indonesia**, with English as the base **[new]**. Make the layout RTL-safe now (logical CSS properties) because retrofitting it is expensive.
- **Locale-aware content.** Climate advice by city (monsoon humidity, UV), local product availability and local price ranges. Country is already collected in onboarding **[built]**.
- **Clear costs.** Show the credit cost on every paid button, plus the balance. Never surprise a user with a charge.
- **Skin tone fairness.** YouCam accuracy varies across skin tones and lighting. Keep the confidence labels and the "low-confidence scans are excluded" behaviour **[built]**, and test the capture flow on darker phototypes and low-end phone cameras.
- **Accessibility.** Contrast, tap targets of 44px or more, visible focus, screen-reader labels on timers and step cards.

## 9. SaaS value loop

The product's value is **a plan that adapts**, and that is measurable. Instrument it (privacy-friendly, behind consent):

```
visit → start → onboarding done → plan built → first session → day-7 → first paid credits → repeat purchase
```

Targets to set from beta data: day-7 and day-30 retention, credits bought per active user per month, credit cost versus revenue per user, and the share of users who reach the earned-scan loop.

- **Free value first.** The plan, sessions and adaptation are free and are the retention engine. Credits are bought at moments of measurement (the first scan, a progress check, the What-If preview).
- **Earned scans** stay: consistent mirror checks earn a scan. This ties spending to engagement and keeps cost low.
- **Referrals** give credits to both sides; keep the cap and the verification gate.
- **Admin**: add margin per user, credits sold versus vendor cost, and refund rate to the admin dashboard.

## 10. Reliability and operations

- **Observability** [built]: Sentry with PII scrubbing. **[new]** add structured logs with a request id, plus alerts on vendor error rate, credit-ledger imbalance, webhook failures and cron lag.
- **Health**: `/api/health` exists. Extend it to report DB and vendor reachability separately; point an uptime monitor at it.
- **Backups**: enable Atlas continuous backup; test a restore once before launch.
- **Migrations**: scripts under `scripts/` are dry-run first, then `--apply`. Keep that convention.
- **Cost guardrails**: budget alerts on YouCam, Qwen and Vercel; a global daily vendor-spend cap that disables free allowances (not paid credits) if breached.
- **CI** [built]: tests and build gate merges; lint and type-check are informational. Plan to make them gate once the 685 type errors are cleared (most are implicit `any` in plain JS).

## 11. Data governance for Pakistan and Indonesia

Confirm the details with local counsel before launch; this is a design assumption, not legal advice.

- **Indonesia** has a comprehensive personal data protection law with explicit-consent rules, and biometric and health data are treated as specific data. Face photos and health answers need clear, separate consent, a defined retention period and a deletion path. All of that already exists in the app; the policy text and consent wording must match it and be available in Bahasa Indonesia.
- **Pakistan** has no finished comprehensive data law at the time of writing; treat the draft principles (consent, purpose limitation, deletion) as the standard anyway.
- **Cross-border transfer.** Photos go to YouCam and text to Qwen (Alibaba). Disclose both as processors in the privacy policy and consent screen, and keep the retention at those vendors as short as their terms allow.
- **Claims.** Keep wellness language, not medical. Advertising of cosmetic-like claims is regulated in Indonesia, so keep marketing copy conservative.
- **Minors.** Age is collected; block photo features under the age you set (18 is the simplest line).

## 12. Roadmap from this architecture

| Order | Work | Why now |
|---|---|---|
| 1 | Credit ledger and reserve/commit/refund (§6.2) | Money correctness comes before any new gateway |
| 2 | Dashboard read model, counters, denormalised summary (§7.2) | Biggest load win, lowest risk |
| 3 | Result caching by hash for scans and product checks (§7.3) | Direct vendor-cost saving |
| 4 | Gateway interface plus a local gateway for each launch market (§6.4) | Without it, users in the first markets can't pay |
| 5 | PKR/IDR pricing and the margin guard (§6.3) | Needed before the beta |
| 6 | i18n (Urdu, Bahasa) and RTL layout (§8) | Needed before the beta |
| 7 | Cron by `nextReminderAt` (§7.4) | Cost scales with sends, not users |
| 8 | Job records for scans and simulations (§7.4), circuit breaker (§7.3) | Matters once concurrency grows |
| 9 | Action-auth lint test, env validation, unique `ratelimits` index (§4) | Security hardening before public launch |
| 10 | Split `actions.js`, clear type errors, make lint and types gate CI | Keeps the codebase maintainable |
| 11 | Phase 2 routine work (plan tiers, weather, reminder actions) | Retention, after beta data |
