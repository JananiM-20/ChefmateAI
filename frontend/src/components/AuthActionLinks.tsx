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
    ? "min-h-[38px] px-3.5 py-2 text-xs sm:px-4 sm:text-sm"
    : "min-h-[44px] w-full justify-center px-6 py-3 text-sm sm:w-auto";

  return (
    <div
      className={
        compact
          ? "flex flex-wrap items-center gap-2 sm:gap-3"
          : "flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
      }
    >
      {authState === "signed_in" ? (
        <>
          <Link
            href="/scan"
            className={`stitch-btn-primary inline-flex items-center gap-2 rounded-full font-bold ${sizeClasses}`}
          >
            {!compact && (
              <svg
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden="true"
                className="h-4 w-4"
              >
                <path
                  d="M4 11C4 14.3 6.7 16.5 10 16.5C13.3 16.5 16 14.3 16 11H4Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path
                  d="M7 8C7 6.5 8 5.8 8 4.5M10 8C10 6.5 11 5.8 11 4.5M13 8C13 6.5 14 5.8 14 4.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            )}
            <span>Create a recipe</span>
          </Link>
          <Link
            href="/dashboard"
            className={`stitch-btn-secondary inline-flex items-center rounded-full font-bold ${sizeClasses}`}
          >
            {compact ? "Dashboard" : "Go to Dashboard"}
          </Link>
        </>
      ) : (
        <>
          <Link
            href={compact ? "/login" : "/signup"}
            className={`stitch-btn-primary inline-flex items-center gap-2 rounded-full font-bold ${sizeClasses}`}
          >
            {!compact && (
              <svg
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden="true"
                className="h-4 w-4"
              >
                <path
                  d="M4 11C4 14.3 6.7 16.5 10 16.5C13.3 16.5 16 14.3 16 11H4Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path
                  d="M7 8C7 6.5 8 5.8 8 4.5M10 8C10 6.5 11 5.8 11 4.5M13 8C13 6.5 14 5.8 14 4.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            )}
            <span>{compact ? "Log in" : "Start creating recipes"}</span>
          </Link>
          <Link
            href={compact ? "/signup" : "/login"}
            className={`stitch-btn-secondary inline-flex items-center rounded-full font-bold ${sizeClasses}`}
          >
            {compact ? "Create account" : "Log in"}
          </Link>
        </>
      )}
    </div>
  );
}
