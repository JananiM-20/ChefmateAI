import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CheforaBrandMark } from "@/components/CheforaBrand";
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
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-[1.5px] border-[#70463F]/25 pb-5">
        <CheforaBrandMark href="/" />
        <LogoutButton />
      </header>

      <div className="space-y-2 pt-2">
        <span className="inline-flex rounded-full border border-[#70463F] bg-[#D98289] px-3 py-0.5 font-hand text-base font-bold text-[#70463F]">
          Step 1 &middot; Welcome to your kitchen
        </span>
        <h1 className="font-display text-3xl font-bold text-[#70463F]">
          Set your cooking &amp; dietary preferences
        </h1>
        <p className="text-sm text-[#70463F]/80">
          Signed in as {userEmail ?? "authenticated user"}. These preferences
          guide recipe generation and allergy checks.
        </p>
      </div>

      {backendError && (
        <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/25 p-4 text-sm font-medium text-[#70463F]">
          Backend error: {backendError}
        </p>
      )}

      {me && <PreferencesForm mode="onboarding" initialData={me} />}
    </>
  );
}

export default function OnboardingPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <Suspense
        fallback={
          <p className="text-sm text-[#70463F]/75">Loading onboarding...</p>
        }
      >
        <OnboardingContent />
      </Suspense>
    </main>
  );
}
