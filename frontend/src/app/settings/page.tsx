import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LogoutButton } from "@/components/LogoutButton";
import { PreferencesForm } from "@/components/PreferencesForm";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

async function SettingsContent() {
  const { me, backendError } = await requireAuthenticatedMe();

  if (me && !me.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Chefora Settings
          </p>
          <h1 className="text-2xl font-semibold">Cooking &amp; dietary preferences</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/dashboard"
            className="rounded border border-zinc-300 px-3 py-1.5 text-sm font-medium"
          >
            Dashboard
          </Link>
          <LogoutButton />
        </div>
      </header>

      {backendError && (
        <p className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          Backend error: {backendError}
        </p>
      )}

      {me && <PreferencesForm mode="settings" initialData={me} />}
    </>
  );
}

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-12">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading settings...</p>}>
        <SettingsContent />
      </Suspense>
    </main>
  );
}
