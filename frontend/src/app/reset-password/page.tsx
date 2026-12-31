"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CheforaBrandMark, ChefCapLogo } from "@/components/CheforaBrand";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!isSupabaseConfigured()) {
      setError("Supabase credentials are not configured yet.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        setError(updateError.message);
        return;
      }

      setUpdated(true);
      setTimeout(() => {
        router.push("/dashboard");
        router.refresh();
      }, 1000);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to update password."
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
                Almost back in the kitchen
              </p>
              <h1 className="font-display text-2xl font-bold text-[#70463F]">
                Choose a new password
              </h1>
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

          {updated ? (
            <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9] p-3.5 text-sm font-semibold text-[#70463F]">
              &#10003; Password updated. Redirecting to your kitchen...
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="password"
                  className="block text-sm font-semibold text-[#70463F]"
                >
                  New password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-2xl border-[1.5px] border-[#70463F] px-4 py-2.5 text-sm focus:bg-[#FFF5E9]/40 focus:outline-none"
                  placeholder="Minimum 8 characters"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="confirmPassword"
                  className="block text-sm font-semibold text-[#70463F]"
                >
                  Confirm new password
                </label>
                <input
                  id="confirmPassword"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-2xl border-[1.5px] border-[#70463F] px-4 py-2.5 text-sm focus:bg-[#FFF5E9]/40 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="stitch-btn-primary w-full rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-50"
              >
                {loading ? "Updating..." : "Update password"}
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
