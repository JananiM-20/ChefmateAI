import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { CheforaFooter } from "@/components/CheforaBrand";
import { PreferencesForm } from "@/components/PreferencesForm";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

async function SettingsContent() {
  const { me, backendError, userEmail } = await requireAuthenticatedMe();

  if (me && !me.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  return (
    <>
      <AppNav
        active="profile"
        userName={me?.profile.display_name}
        userEmail={me?.profile.email ?? userEmail}
      />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
        <header className="space-y-2">
          <span className="inline-flex rounded-full border border-[#70463F] bg-[#D98289] px-3 py-0.5 font-hand text-base font-bold text-[#70463F]">
            My Kitchen &amp; Food Profile
          </span>
          <h1 className="font-display text-3xl font-bold text-[#70463F]">
            Cooking &amp; dietary preferences
          </h1>
          <p className="text-sm text-[#70463F]/80">
            Chefora uses your dietary styles, allergies, preferred cuisines,
            cooking skill, and time limits when matching and generating recipes.
          </p>
        </header>

        {backendError && (
          <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/25 p-4 text-sm font-medium text-[#70463F]">
            Backend error: {backendError}
          </p>
        )}

        {me && <PreferencesForm mode="settings" initialData={me} />}
      </main>

      <CheforaFooter />
    </>
  );
}

export default function SettingsPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Suspense
        fallback={
          <p className="p-8 text-sm text-[#70463F]/75">
            Loading kitchen profile...
          </p>
        }
      >
        <SettingsContent />
      </Suspense>
    </div>
  );
}
