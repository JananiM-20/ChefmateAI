"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ChefCapLogo } from "@/components/CheforaBrand";
import { env, isSupabaseConfigured } from "@/lib/env";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface AuthFormProps {
  mode: "login" | "signup";
  nextPath?: string;
  configMissing?: boolean;
}

function sanitizeNextPath(nextPath?: string): string {
  if (!nextPath || !nextPath.startsWith("/") || nextPath.startsWith("//")) {
    return "/dashboard";
  }
  return nextPath;
}

export function AuthForm({ mode, nextPath, configMissing }: AuthFormProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const supabaseReady = isSupabaseConfigured();
  const safeNext = sanitizeNextPath(nextPath);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!supabaseReady) {
      setError(
        "Supabase credentials are missing. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in frontend/.env.local."
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();

      if (mode === "signup") {
        const trimmedName = displayName.trim();
        if (!trimmedName) {
          setError("Please enter your name.");
          return;
        }
        const redirectTo = `${window.location.origin}/auth/callback?next=/onboarding`;
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: redirectTo,
            data: { display_name: trimmedName },
          },
        });

        if (signUpError) {
          setError(signUpError.message);
          return;
        }

        if (data.session) {
          router.push("/onboarding");
          router.refresh();
          return;
        }

        setNotice(
          "Account created. Please check your email inbox to confirm your email address, then log in."
        );
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message);
        return;
      }

      router.push(safeNext);
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    if (!supabaseReady) {
      setError("Supabase credentials are missing.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
        },
      });
      if (oauthError) {
        setError(oauthError.message);
        setLoading(false);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
      setLoading(false);
    }
  }

  return (
    <div className="journal-card animate-fade-up mx-auto w-full max-w-md space-y-6 rounded-3xl p-7 text-[#70463F] sm:p-8">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="font-hand text-lg font-bold text-[#D98289]">
            Welcome back to Chefora
          </p>
          <h1 className="font-display text-2xl font-bold text-[#70463F]">
            {mode === "login"
              ? "Open your kitchen journal"
              : "Start your cooking journal"}
          </h1>
          <p className="text-xs text-[#70463F]/80">
            {mode === "login"
              ? "Sign in to scan ingredients, generate recipes, and view saved favourites."
              : "Create an account to save your food profile and recipes."}
          </p>
        </div>
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9]">
          <ChefCapLogo className="h-7 w-7" />
        </span>
      </div>

      {(configMissing || !supabaseReady) && (
        <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9] p-3 text-xs text-[#70463F]">
          Supabase environment variables are not configured yet. Copy{" "}
          <code>frontend/.env.example</code> to <code>frontend/.env.local</code>{" "}
          and add your Supabase URL and anon key.
        </p>
      )}

      {error && (
        <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/30 p-3 text-sm font-semibold text-[#70463F]">
          {error}
        </p>
      )}

      {notice && (
        <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9] p-3 text-sm font-semibold text-[#70463F]">
          &#10003; {notice}
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === "signup" && (
          <div className="space-y-1.5">
            <label
              htmlFor="displayName"
              className="block text-sm font-semibold text-[#70463F]"
            >
              Name
            </label>
            <input
              id="displayName"
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-2xl border-[1.5px] border-[#70463F] px-4 py-2.5 text-sm focus:bg-[#FFF5E9]/40 focus:outline-none"
              placeholder="Your name"
            />
          </div>
        )}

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
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-2xl border-[1.5px] border-[#70463F] px-4 py-2.5 text-sm focus:bg-[#FFF5E9]/40 focus:outline-none"
            placeholder="you@example.com"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="password"
            className="block text-sm font-semibold text-[#70463F]"
          >
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={8}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-2xl border-[1.5px] border-[#70463F] px-4 py-2.5 text-sm focus:bg-[#FFF5E9]/40 focus:outline-none"
            placeholder="Minimum 8 characters"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="stitch-btn-primary w-full rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-50"
        >
          {loading
            ? "Please wait..."
            : mode === "login"
              ? "Log in"
              : "Sign up"}
        </button>
      </form>

      {env.googleOAuthEnabled && (
        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading}
          className="stitch-btn-secondary w-full rounded-full bg-[#FFF5E9] px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
        >
          Continue with Google
        </button>
      )}

      <div className="flex flex-col gap-2 border-t border-[#70463F]/20 pt-4 text-xs text-[#70463F]/85">
        {mode === "login" ? (
          <>
            <Link
              href="/forgot-password"
              className="font-semibold underline decoration-[#D98289] decoration-2"
            >
              Forgot your password?
            </Link>
            <span>
              Don&apos;t have an account?{" "}
              <Link
                href="/signup"
                className="font-bold text-[#70463F] underline decoration-[#D98289] decoration-2"
              >
                Sign up
              </Link>
            </span>
          </>
        ) : (
          <span>
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-bold text-[#70463F] underline decoration-[#D98289] decoration-2"
            >
              Log in
            </Link>
          </span>
        )}
      </div>
    </div>
  );
}
