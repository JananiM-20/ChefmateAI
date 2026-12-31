"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type AuthState = "checking" | "signed_in" | "signed_out";

export function AuthActionLinks({ compact = false }: { compact?: boolean }) {
  const [authState, setAuthState] = useState<AuthState>("checking");

  useEffect(() => {
    let active = true;

    async function checkAuth() {
      if (!isSupabaseConfigured()) {
        if (active) setAuthState("signed_out");
        return;
      }

      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();
        if (active) {
          setAuthState(!error && user ? "signed_in" : "signed_out");
        }
      } catch {
        if (active) setAuthState("signed_out");
      }
    }

    void checkAuth();
    return () => {
      active = false;
    };
  }, []);

  if (authState === "checking") {
    return (
      <div
        className={compact ? "h-10 w-40" : "h-11 w-64"}
        aria-hidden="true"
      />
    );
  }

  const sizeClasses = compact
    ? "px-4 py-2 text-xs sm:text-sm"
    : "px-6 py-2.5 text-sm";

  return (
    <div className="flex flex-wrap items-center gap-3">
      {authState === "signed_in" ? (
        <>
          <Link
            href="/scan"
            className={`stitch-btn-primary inline-flex items-center gap-2 rounded-full font-bold ${sizeClasses}`}
          >
            Create a recipe
          </Link>
          <Link
            href="/dashboard"
            className={`stitch-btn-secondary inline-flex items-center rounded-full font-semibold ${sizeClasses}`}
          >
            Go to Dashboard
          </Link>
        </>
      ) : (
        <>
          <Link
            href="/login"
            className={`stitch-btn-primary inline-flex items-center rounded-full font-bold ${sizeClasses}`}
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className={`stitch-btn-secondary inline-flex items-center rounded-full font-semibold ${sizeClasses}`}
          >
            Create account
          </Link>
        </>
      )}
    </div>
  );
}
