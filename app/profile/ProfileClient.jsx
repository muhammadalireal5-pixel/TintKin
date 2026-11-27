"use client";

import Link from "next/link";
import {
  ChevronRight,
  Settings,
  ClipboardList,
  Crown,
  Sparkles,
  FileText,
  Trophy,
  ShoppingBag,
  FlaskConical,
  History,
  Share2,
  Shield,
  ScrollText,
  Mail,
  LogOut,
  MapPin,
  MessageSquareHeart,
  NotebookPen,
  Cookie,
  Download,
} from "lucide-react";
import { openCookieSettings } from "@/lib/consent-client";
import { useAuthContext } from "@/app/context/AuthContext";
import { useSettings } from "@/app/context/SettingsContext";
import UserAvatar from "@/app/components/UserAvatar";
import ThemeToggle from "@/app/components/ThemeToggle";
import { updateCompanionPrefs, useCompanionPrefs } from "@/app/components/companion/store";
import { openFeedback } from "@/app/components/companion/FeedbackModal";
import { resetSeenTours } from "@/app/lib/tour-actions";
import { TIERS, TIER_NAMES } from "@/lib/constants/tiers";
import ReferralCard from "./ReferralCard";

function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? "bg-accent" : "bg-line"}`}
    >
      <span className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-paper shadow transition-transform motion-reduce:transition-none ${checked ? "translate-x-5" : ""}`} />
    </button>
  );
}

function Row({ icon: Icon, label, sub, href, onClick, external }) {
  const inner = (
    <>
      <Icon size={18} className="shrink-0 text-accent" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[15px] font-medium text-primary">{label}</span>
        {sub && <span className="block text-xs text-muted">{sub}</span>}
      </span>
      <ChevronRight size={16} className="text-faint shrink-0" aria-hidden="true" />
    </>
  );
  const cls = "flex items-center gap-3 w-full min-h-11 rounded-lg transition-colors hover:text-accent-deep focus-visible:outline-2 focus-visible:outline-accent";
  if (href) {
    return external
      ? <a href={href} className={cls}>{inner}</a>
      : <Link href={href} className={cls}>{inner}</Link>;
  }
  return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

function Section({ title, children }) {
  return (
    <section className="tk-section">
      <h2 className="tk-section-title">{title}</h2>
      <div className="tk-rows">{children}</div>
    </section>
  );
}

function SwitchRow({ label, sub, checked, onChange }) {
  return (
    <div className="flex items-center gap-3">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-primary">{label}</span>
        {sub && <span className="block text-xs text-muted">{sub}</span>}
      </span>
      <Switch label={label} checked={checked} onChange={onChange} />
    </div>
  );
}

export default function ProfileClient({ profile }) {
  const { user, signOutUser } = useAuthContext();
  const { openSettings } = useSettings();
  const kin = useCompanionPrefs();

  const name = profile?.displayName || user?.displayName || "Your account";
  const email = profile?.email || user?.email || "";
  const tier = profile?.effectiveTier || profile?.tier || TIERS.FREE;
  const tierName = profile?.hackathonAccess ? "Pro (free for the hackathon)" : TIER_NAMES[tier] || "Free";
  const place = [profile?.location?.city, profile?.location?.country].filter(Boolean).join(", ");
  const credits = profile?.creditBalance || 0;
  const isFree = tier === TIERS.FREE && !profile?.hackathonAccess;

  // One thing to act on: finish the skin profile first, otherwise the upgrade.
  const hero = !profile?.hasSkinProfile
    ? { title: "Finish your skin profile", body: "A few more answers sharpen your plan and product checks.", href: "/profile/skin", cta: "Answer questions" }
    : isFree
      ? { title: "Get more from your plan", body: "More scans, reports and the full What-If simulator.", href: "/pricing", cta: "See plans" }
      : null;

  return (
    <div className="mx-auto w-full max-w-2xl tk-stack">
      <header className="flex items-center gap-4">
        <span className="w-20 h-20 shrink-0 rounded-full overflow-hidden bg-accent-soft flex items-center justify-center">
          <UserAvatar photoURL={profile?.photoURL || user?.photoURL} name={name} email={email} className="text-2xl" />
        </span>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-primary break-words">{name}</h1>
          {email && <p className="text-sm text-muted break-all">{email}</p>}
          <p className="mt-1 text-xs text-muted flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="inline-flex items-center gap-1"><Crown size={12} aria-hidden="true" /> {tierName} plan</span>
            {profile?.skinType && <span className="capitalize">{String(profile.skinType)} skin</span>}
            {credits > 0 && <span>{credits} {credits === 1 ? "credit" : "credits"}</span>}
            {place && <span className="inline-flex items-center gap-1"><MapPin size={12} aria-hidden="true" /> {place}</span>}
          </p>
        </div>
      </header>

      {hero && (
        <section className="tk-hero p-6 tk-pop" aria-label={hero.title}>
          <h2 className="relative text-xl font-semibold">{hero.title}</h2>
          <p className="relative mt-1 text-sm text-white/85">{hero.body}</p>
          <Link href={hero.href} className="tk-hero-btn relative z-10 mt-4 w-full sm:w-auto">{hero.cta}</Link>
        </section>
      )}

      <Section title="My skin">
        <Row icon={NotebookPen} label="Journey & journal" sub="Routine, saved products and a private daily note" href="/profile/journey" />
        <Row icon={ClipboardList} label="Skin profile" sub={profile?.hasSkinProfile ? "Update your answers and rebuild your plan" : "Answer a few questions for a better plan"} href="/profile/skin" />
        <Row icon={FileText} label="My plan & answers" sub="Your answers and the plan we built" href="/profile/answers" />
        <Row icon={History} label="Weekly history" href="/history" />
      </Section>

      <Section title="Tools">
        <Row icon={FlaskConical} label="Product check" sub="See how a product fits your plan" href="/products" />
        <Row icon={Sparkles} label="What-If simulator" sub="Preview your skin 6 months ahead" href="/what-if" />
        <Row icon={FileText} label="Skin reports" sub="AI summaries of your progress" href="/reports" />
        <Row icon={Share2} label="Share your score card" href="/share" />
        <Row icon={Trophy} label="Leaderboard" href="/leaderboard" />
      </Section>

      <ReferralCard />

      <Section title="Preferences">
        <div><ThemeToggle /></div>
        <SwitchRow
          label="Show Kin on my screens"
          sub="Drag Kin anywhere. Tap for quick links, double tap for feedback."
          checked={kin.enabled}
          onChange={(v) => updateCompanionPrefs({ enabled: v })}
        />
        {kin.enabled && (
          <div>
            <SwitchRow
              label="Quiet hours"
              sub="Kin stays silent during this window."
              checked={kin.quietHours.enabled}
              onChange={(v) => updateCompanionPrefs((p) => ({ quietHours: { ...p.quietHours, enabled: v } }))}
            />
            {kin.quietHours.enabled && (
              <div className="mt-3 flex items-center gap-2 text-sm text-muted">
                <input
                  type="time"
                  aria-label="Quiet hours start"
                  value={kin.quietHours.start}
                  onChange={(e) => updateCompanionPrefs((p) => ({ quietHours: { ...p.quietHours, start: e.target.value } }))}
                  className="tk-input !w-auto py-2"
                />
                <span>to</span>
                <input
                  type="time"
                  aria-label="Quiet hours end"
                  value={kin.quietHours.end}
                  onChange={(e) => updateCompanionPrefs((p) => ({ quietHours: { ...p.quietHours, end: e.target.value } }))}
                  className="tk-input !w-auto py-2"
                />
              </div>
            )}
          </div>
        )}
        <Row icon={Settings} label="Notifications, privacy & data" sub="Open full settings" onClick={openSettings} />
        <div>
          <button
            type="button"
            onClick={() => {
              updateCompanionPrefs({ enabled: true, pos: null, tours: {}, seen: {} });
              resetSeenTours();
            }}
            className="text-sm font-semibold text-accent hover:text-accent-deep"
          >
            Replay the walkthrough and reset Kin&apos;s position
          </button>
        </div>
      </Section>

      <Section title="Account">
        <Row icon={Crown} label="Plans & billing" sub={`Current plan: ${tierName}`} href="/pricing" />
        <Row icon={ShoppingBag} label="Shop" sub="Extra scans and credits" href="/shop" />
        <Row icon={MessageSquareHeart} label="Send feedback" sub="Ideas, bugs, complaints" onClick={openFeedback} />
        <Row icon={Mail} label="Contact us" href="mailto:muhammad0alire@gmail.com" external />
      </Section>

      <Section title="Legal & data">
        <Row icon={Shield} label="Privacy policy" href="/privacy" />
        <Row icon={ScrollText} label="Terms of service" href="/terms" />
        <Row icon={Cookie} label="Cookie settings" sub="Change what we may collect" onClick={openCookieSettings} />
        <Row icon={Download} label="Export or delete my data" sub="In Settings, under Privacy & data" onClick={openSettings} />
      </Section>

      <div className="pb-4">
        <button
          type="button"
          onClick={() => signOutUser()}
          className="inline-flex items-center gap-2 min-h-11 text-sm font-medium text-muted hover:text-danger transition-colors"
        >
          <LogOut size={16} aria-hidden="true" /> Sign out
        </button>
      </div>
    </div>
  );
}
