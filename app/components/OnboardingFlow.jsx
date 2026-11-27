"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { completeOnboarding } from "@/app/lib/actions";
import SkinQuestionnaire from "@/app/components/SkinQuestionnaire";
import CommitmentScreen from "@/app/components/CommitmentScreen";
import BrandLoader from "@/app/components/BrandLoader";
import { CONCERNS } from "@/lib/constants/profile";
import { savePending, readPending, clearPending } from "@/lib/utils/pending-onboarding";
import { validateOnboarding } from "@/lib/validations/onboarding";

/**
 * The goal-first onboarding: questions, then the commitment screen.
 *
 * - Visitors without an account answer first (`authed` false). Their answers
 *   wait in this browser; after "I commit" they go to sign-up, and the first
 *   screen after sign-up (this same component, `authed`) submits them.
 * - Signed-in people answer, commit, and are saved straight away.
 * - `v2` false is the original single questionnaire, saved on the last step.
 */
export default function OnboardingFlow({ authed, v2 = true }) {
  const router = useRouter();
  const [phase, setPhase] = useState(authed && v2 ? "boot" : "questions");
  const [payload, setPayload] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const save = async (data) => {
    const res = await completeOnboarding(data);
    if (res?.success) {
      clearPending();
      router.replace("/welcome");
    }
    return res;
  };

  // Just signed up with answers waiting from before: submit them once.
  useEffect(() => {
    if (phase !== "boot") return;
    const pending = readPending();
    if (!pending || !validateOnboarding(pending).isValid) {
      clearPending();
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPhase("questions");
      return;
    }
    setPhase("saving");
    save(pending)
      .then((res) => {
        if (res?.success) return;
        clearPending();
        setNotice("We couldn't save your earlier answers. Please answer them once more.");
        setPhase("questions");
      })
      .catch(() => {
        setNotice("We couldn't save your earlier answers. Please answer them once more.");
        setPhase("questions");
      });
    // Runs once when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === "boot" || phase === "saving") return <BrandLoader message="Setting up your plan..." />;

  if (!v2) {
    return <SkinQuestionnaire fit onSubmit={save} />;
  }

  const commit = async () => {
    setError("");
    if (!authed) {
      router.push("/sign-up");
      return;
    }
    setBusy(true);
    try {
      const res = await save(payload);
      if (!res?.success) {
        setError(res?.error || "Something went wrong. Please try again.");
        setBusy(false);
      }
    } catch {
      setError("Something went wrong. Please try again.");
      setBusy(false);
    }
  };

  return (
    <>
      {phase === "questions" && notice && (
        <p role="status" className="mx-auto mt-3 max-w-md rounded-2xl bg-warn-soft px-4 py-2.5 text-sm text-warn">{notice}</p>
      )}
      {/* Kept mounted behind the commitment screen so "Edit answers" loses nothing. */}
      <div hidden={phase !== "questions"} className="flex-1 flex flex-col">
        <SkinQuestionnaire
          v2
          fit
          stayBusy={false}
          finalLabel="Continue"
          onSubmit={async (data) => {
            setPayload(data);
            if (!authed) savePending(data);
            setPhase("commit");
            return { success: true };
          }}
        />
      </div>
      {phase === "commit" && payload && (
        <CommitmentScreen
          goal={CONCERNS[payload.primaryChallenge]?.label ?? ""}
          months={payload.planMonths}
          busy={busy}
          error={error}
          onBack={() => setPhase("questions")}
          onCommit={commit}
        />
      )}
    </>
  );
}
