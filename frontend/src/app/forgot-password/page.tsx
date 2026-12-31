"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { CheforaBrandMark, ChefCapLogo } from "@/components/CheforaBrand";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!isSupabaseConfigured()) {
      setError("Supabase credentials are not configured yet.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        }
      );

      if (resetError) {
        setError(resetError.message);
        return;
      }

      setSent(true);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to send password reset email."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <CheforaBrandMark href="/" />
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 pb-16 sm:px-6">
        <div className="journal-card animate-fade-up mx-auto w-full max-w-md space-y-6 rounded-3xl p-7 sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="font-hand text-lg font-bold text-[#70463F]">
                Kitchen key recovery
              </p>
              <h1 className="font-display text-2xl font-bold text-[#70463F]">
                Reset your password
              </h1>
              <p className="text-xs text-[#70463F]/80">
                Enter your email address and we will send a password reset link.
              </p>
            </div>
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9]">
              <ChefCapLogo className="h-7 w-7" />
            </span>
          </div>

          {error && (
            <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/30 p-3 text-sm font-semibold text-[#70463F]">
              {error}
            </p>
          )}

          {sent ? (
            <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9] p-3.5 text-sm font-semibold text-[#70463F]">
              &#10003; If an account exists for that email, a reset link has been
              sent.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="email"
                  className="block text-sm font-semibold text-[#70463F]"
                >
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-2xl border-[1.5px] border-[#70463F] px-4 py-2.5 text-sm focus:bg-[#FFF5E9]/40 focus:outline-none"
                  placeholder="you@example.com"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="stitch-btn-primary w-full rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-50"
              >
                {loading ? "Sending..." : "Send reset link"}
              </button>
            </form>
          )}

          <div className="border-t border-[#70463F]/20 pt-4">
            <Link
              href="/login"
              className="text-xs font-semibold text-[#70463F] underline decoration-[#D98289] decoration-2"
            >
              &larr; Back to login
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
