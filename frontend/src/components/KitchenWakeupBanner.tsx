"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChefCapLogo } from "@/components/CheforaBrand";
import { fetchMe, isTransientBackendError } from "@/lib/api/profile";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface KitchenWakeupBannerProps {
  initialError: string;
  isTransient: boolean;
}

export function KitchenWakeupBanner({
  initialError,
  isTransient,
}: KitchenWakeupBannerProps) {
  const router = useRouter();
  const inFlightRef = useRef(false);
  const autoAttemptedRef = useRef(false);

  const [waking, setWaking] = useState(isTransient);
  const [errorMessage, setErrorMessage] = useState(initialError);
  const [transientError, setTransientError] = useState(isTransient);
  const [recovered, setRecovered] = useState(false);

  const wakeAndRefresh = useCallback(async () => {
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    setWaking(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        router.push("/login");
        return;
      }

      const me = await fetchMe(session.access_token);
      setRecovered(true);

      if (!me.profile.onboarding_completed) {
        router.push("/onboarding");
      }
      router.refresh();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to reach the Chefora kitchen backend."
      );
      setTransientError(isTransientBackendError(err));
    } finally {
      inFlightRef.current = false;
      setWaking(false);
    }
  }, [router]);

  useEffect(() => {
    if (!isTransient || autoAttemptedRef.current) {
      return;
    }
    autoAttemptedRef.current = true;
    void wakeAndRefresh();
  }, [isTransient, wakeAndRefresh]);

  if (recovered) {
    return null;
  }

  return (
    <div
      role={waking ? "status" : "alert"}
      aria-live="polite"
      className="journal-card flex flex-col gap-3 rounded-2xl p-4 text-sm text-[#70463F] sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <span
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-[#D98289]/30 ${
            waking ? "animate-pulse" : ""
          }`}
        >
          <ChefCapLogo className="h-6 w-6" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <p className="font-bold text-[#70463F]">
            {waking
              ? "Waking up Chefora's kitchen..."
              : transientError
                ? "Kitchen server took too long to wake up"
                : "Could not load kitchen profile"}
          </p>
          <p className="text-xs text-[#70463F]/80 break-words">
            {waking
              ? "Hold on for a few seconds while we reconnect your recipes and preferences."
              : errorMessage}
          </p>
        </div>
      </div>

      {!waking && (
        <button
          type="button"
          onClick={() => void wakeAndRefresh()}
          className="stitch-btn-primary min-h-[44px] w-full shrink-0 rounded-full px-5 py-2 text-xs font-bold sm:w-auto"
        >
          Try again
        </button>
      )}
    </div>
  );
}
