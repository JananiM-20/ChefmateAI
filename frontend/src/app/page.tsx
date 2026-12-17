import Link from "next/link";
import { Suspense } from "react";
import { BackendStatus } from "@/components/BackendStatus";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function AuthActionLinks() {
  const supabase = await createSupabaseServerClient();
  const userResult = supabase ? await supabase.auth.getUser() : null;
  const isSignedIn = Boolean(userResult?.data.user);

  return (
    <div className="flex flex-wrap gap-3">
      {isSignedIn ? (
        <Link
          href="/dashboard"
          className="rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
        >
          Go to Dashboard
        </Link>
      ) : (
        <>
          <Link
            href="/login"
            className="rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className="rounded border border-zinc-300 px-4 py-2 text-sm font-medium"
          >
            Create account
          </Link>
        </>
      )}
    </div>
  );
}

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-12">
      <header className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
          ChefMate.AI
        </p>
        <h1 className="text-2xl font-semibold">Chefora</h1>
        <p className="text-sm text-zinc-600">
          AI-powered cooking and nutrition assistant. Sign in to set your
          dietary preferences and prepare your kitchen profile.
        </p>
      </header>

      <Suspense fallback={<div className="h-9" />}>
        <AuthActionLinks />
      </Suspense>

      <BackendStatus />
    </main>
  );
}
