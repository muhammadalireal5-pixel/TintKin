"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { registerUser } from "@/app/lib/auth-actions";
import { useAuthContext } from "@/app/context/AuthContext";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import AuthLayout from "@/app/components/AuthLayout";
import BrandLoader from "@/app/components/BrandLoader";
import { readPending } from "@/lib/utils/pending-onboarding";
import { JOURNEY } from "@/app/components/JourneyProgress";

const subscribe = (notify) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};
// True when the visitor already answered the questions before signing up.
const hasAnswers = () => readPending() !== null;

export default function SignUpPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuthContext();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const planReady = useSyncExternalStore(subscribe, hasAnswers, () => false);

  // A friend's invite link (?ref=CODE) is kept until the account exists, then applied from the profile page.
  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get("ref");
      if (ref && /^[A-Za-z0-9-]{4,16}$/.test(ref)) localStorage.setItem("tk_ref", ref);
    } catch {}
  }, []);

  useEffect(() => {
    if (user && !authLoading) {
      router.replace("/dashboard");
    }
  }, [user, authLoading, router]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      setLoading(false);
      return;
    }

    try {
      const regResult = await registerUser({ email, password, name });
      if (!regResult.success) {
        setError(regResult.error || "Failed to create account.");
        setLoading(false);
        return;
      }

      // Automatically log the user in
      const signInRes = await signIn("credentials", {
        email: email.trim(),
        password,
        redirect: false,
      });

      if (signInRes?.error) {
        window.location.href = "/sign-in?notice=account_created";
      } else {
        window.location.href = "/onboarding";
      }
    } catch {
      setError("Something went wrong, please try again later.");
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError("");
    setGoogleLoading(true);
    try {
      await signIn("google", { callbackUrl: "/onboarding" });
    } catch {
      setError("Failed to sign up with Google. Please try again.");
      setGoogleLoading(false);
    }
  };

  if (user && !authLoading) {
    return (
      <BrandLoader message="Opening your skin journal…" />
    );
  }

  return (
    <AuthLayout
      title={planReady ? "Save your plan" : "Create an account"}
      subtitle={planReady ? "Your answers are ready. We build your plan the moment you sign up." : "Free to start. Your plan is built around your skin."}
      progress={planReady ? JOURNEY.account : undefined}
      footer={
        <p className="text-center text-sm text-muted">
          Already have an account?{" "}
          <Link href="/sign-in" className="font-semibold text-accent hover:text-accent-deep">
            Sign in
          </Link>
        </p>
      }
    >
        <div className="space-y-6">
          {/* Google OAuth Button */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleLoading || loading || authLoading}
            className="tk-pill-btn tk-btn-ghost w-full gap-3 bg-paper disabled:opacity-50"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            {googleLoading ? "Connecting to Google..." : "Continue with Google"}
          </button>

          {/* Divider */}
          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-line" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-surface px-2 text-muted">Or use email</span>
            </div>
          </div>

          <form method="post" onSubmit={onSubmit} className="space-y-5">
            {error && (
              <div className="p-3 text-sm text-danger bg-danger-soft rounded-xl">
                {error}
              </div>
            )}
            
            <div className="tk-anim-2">
              <label htmlFor="su-name" className="block text-sm font-medium text-primary mb-1">Full name</label>
              <input
                id="su-name"
                type="text"
                name="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="tk-input"
                placeholder="Jane Doe"
                autoComplete="name"
              />
            </div>

            <div className="tk-anim-3">
              <label htmlFor="su-email" className="block text-sm font-medium text-primary mb-1">Email address</label>
              <input
                id="su-email"
                type="email"
                name="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="tk-input"
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>

            <div className="tk-anim-4">
              <label htmlFor="su-password" className="block text-sm font-medium text-primary mb-1">Password</label>
              <div className="relative">
                <input
                  id="su-password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="tk-input pr-11"
                  placeholder="••••••••"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-primary focus:outline-none"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <p className="mt-1 text-xs text-muted">Must be at least 8 characters.</p>
            </div>

            <button
              type="submit"
              disabled={loading || authLoading}
              className="tk-pill-btn tk-btn-primary tk-anim-5 w-full disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Creating account..." : planReady ? "Create account and build my plan" : "Create account"}
            </button>
          </form>

        </div>
    </AuthLayout>
  );
}
