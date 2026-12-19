import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { PreferencesForm } from "@/components/PreferencesForm";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

async function SettingsContent() {
  const { me, backendError } = await requireAuthenticatedMe();

  if (me && !me.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  return (
    <>
      <AppNav active="profile" />

      <header className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-wider text-[#C2592B]">
          My Food Profile
        </p>
        <h1 className="text-2xl font-semibold">Cooking &amp; dietary preferences</h1>
        <p className="text-sm text-[#5C554C]">
          Chefora uses your dietary preferences, allergies, cuisines, cooking
          skill, and time limits when generating recipes.
        </p>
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
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading profile...</p>}>
        <SettingsContent />
      </Suspense>
    </main>
  );
}
