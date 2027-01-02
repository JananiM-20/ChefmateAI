"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChefCapLogo } from "@/components/CheforaBrand";
import { PreferencesForm } from "@/components/PreferencesForm";
import {
  attemptOnboardingRecovery,
  fetchMe,
  isTransientBackendError,
  type MeResponse,
} from "@/lib/api/profile";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface OnboardingRecoveryProps {
  mode?: "onboarding" | "settings";
  initialError: string;
  isTransient: boolean;
}

export function OnboardingRecovery({
  mode = "onboarding",
  initialError,
  isTransient,
}: OnboardingRecoveryProps) {
  const router = useRouter();
  const inFlightRef = useRef(false);
  const autoAttemptedRef = useRef(false);

  const [recoveredMe, setRecoveredMe] = useState<MeResponse | null>(null);
  const [retrying, setRetrying] = useState(isTransient);
  const [errorMessage, setErrorMessage] = useState(initialError);
  const [transientError, setTransientError] = useState(isTransient);

  const loadProfile = useCallback(async () => {
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    setRetrying(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const outcome = await attemptOnboardingRecovery({
        getAccessToken: async () => {
          const {
            data: { session },
            error: sessionError,
          } = await supabase.auth.getSession();
          if (sessionError || !session?.access_token) {
            return null;
          }
          return session.access_token;
        },
        fetchProfile: (token) => fetchMe(token),
        allowCompleted: mode === "settings",
      });

      if (outcome.status === "unauthenticated") {
        router.push(
          mode === "settings" ? "/login?next=/settings" : "/login?next=/onboarding"
        );
        return;
      }

      if (outcome.status === "already_completed") {
        router.push("/dashboard");
        router.refresh();
        return;
      }

      if (mode === "settings" && !outcome.me.profile.onboarding_completed) {
        router.push("/onboarding");
        router.refresh();
        return;
      }

      setRecoveredMe(outcome.me);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to load profile from FastAPI backend."
      );
      setTransientError(isTransientBackendError(err));
    } finally {
      inFlightRef.current = false;
      setRetrying(false);
    }
  }, [mode, router]);

  useEffect(() => {
    if (!isTransient || autoAttemptedRef.current) {
      return;
    }
    autoAttemptedRef.current = true;
    void loadProfile();
  }, [isTransient, loadProfile]);

  if (recoveredMe) {
    return <PreferencesForm mode={mode} initialData={recoveredMe} />;
  }

  return (
    <div
      role={retrying ? "status" : "alert"}
      aria-live="polite"
      className="journal-card space-y-4 rounded-3xl p-6 text-[#70463F]"
    >
      <div className="flex items-start gap-4">
        <span
          className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-[#D98289]/30 ${
            retrying ? "animate-pulse" : ""
          }`}
        >
          <ChefCapLogo className="h-7 w-7" />
        </span>

        <div className="min-w-0 flex-1 space-y-1.5">
          <h2 className="font-display text-xl font-bold text-[#70463F]">
            {retrying
              ? "Waking up Chefora's kitchen..."
              : "Could not load your kitchen profile"}
          </h2>
          <p className="text-sm text-[#70463F]/80">
            {retrying
              ? "Our kitchen server was resting and is warming up now. Your preferences will appear automatically in a few seconds."
              : transientError
                ? "The kitchen server took longer than expected to wake up. Tap Try again to load your preferences — your session is still signed in."
                : "Please try again, or sign out and log back in if your session needs refreshing."}
          </p>
        </div>
      </div>

      {!retrying && (
        <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/25 p-3.5 text-sm font-medium break-words text-[#70463F]">
          Backend error: {errorMessage}
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={() => void loadProfile()}
          disabled={retrying}
          className="stitch-btn-primary min-h-[44px] w-full rounded-full px-6 py-2.5 text-sm font-bold disabled:opacity-60 sm:w-auto"
        >
          {retrying ? "Waking up Chefora's kitchen..." : "Try again"}
        </button>
      </div>
    </div>
  );
}
