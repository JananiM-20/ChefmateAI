"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type AuthState = "checking" | "signed_in" | "signed_out";

export function AuthActionLinks() {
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
    return <div className="h-9" aria-hidden="true" />;
  }

  return (
    <div className="flex flex-wrap gap-3">
      {authState === "signed_in" ? (
        <Link
          href="/dashboard"
          className="rounded bg-[#C2592B] px-4 py-2 text-sm font-medium text-white hover:bg-[#A6471E]"
        >
          Go to Dashboard
        </Link>
      ) : (
        <>
          <Link
            href="/login"
            className="rounded bg-[#C2592B] px-4 py-2 text-sm font-medium text-white hover:bg-[#A6471E]"
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className="rounded border border-[#E7DFD3] bg-white px-4 py-2 text-sm font-medium text-[#1F1D1A] hover:border-[#C2592B]"
          >
            Create account
          </Link>
        </>
      )}
    </div>
  );
}
