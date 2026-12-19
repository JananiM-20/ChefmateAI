import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LogoutButton } from "@/components/LogoutButton";
import { PreferencesForm } from "@/components/PreferencesForm";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

async function OnboardingContent() {
  const { me, backendError, userEmail } = await requireAuthenticatedMe();

  if (me?.profile.onboarding_completed) {
    redirect("/dashboard");
  }

  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wider text-[#C2592B]">
            Chefora Onboarding
          </p>
          <h1 className="text-2xl font-semibold">
            Set your cooking &amp; dietary preferences
          </h1>
          <p className="text-sm text-[#5C554C]">
            Signed in as {userEmail ?? "authenticated user"}. These preferences
            guide recipe generation and safety checks.
          </p>
        </div>
        <LogoutButton />
      </header>

      {backendError && (
        <p className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          Backend error: {backendError}
        </p>
      )}

      {me && <PreferencesForm mode="onboarding" initialData={me} />}
    </>
  );
}

export default function OnboardingPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading onboarding...</p>}>
        <OnboardingContent />
      </Suspense>
    </main>
  );
}
