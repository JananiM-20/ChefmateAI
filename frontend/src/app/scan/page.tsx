import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { CheforaFooter, SparkleDoodle } from "@/components/CheforaBrand";
import { IngredientScanner } from "@/components/IngredientScanner";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

async function ScanContent() {
  const { me, backendError, userEmail } = await requireAuthenticatedMe();

  if (me && !me.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  return (
    <>
      <AppNav
        active="cook"
        userName={me?.profile.display_name}
        userEmail={me?.profile.email ?? userEmail}
      />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6">
        <header className="space-y-2 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-[#70463F] bg-[#D98289] px-4 py-1 text-xs font-bold text-[#70463F] shadow-[2px_2px_0_#70463F]">
            <SparkleDoodle className="h-3.5 w-3.5" />
            <span>Pantry &amp; Fridge Scanner</span>
          </div>
          <h1 className="font-display text-3xl font-bold text-[#70463F] sm:text-4xl">
            What&apos;s in your kitchen today?
          </h1>
          <p className="mx-auto max-w-xl text-sm text-[#70463F]/80">
            Snap a photo of your ingredients for AI vision recognition, or type
            them manually, confirm your basket, and generate three tailored
            recipes.
          </p>
        </header>

        {backendError && (
          <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/25 p-4 text-sm font-medium text-[#70463F]">
            Backend error: {backendError}
          </p>
        )}

        <IngredientScanner />
      </main>

      <CheforaFooter />
    </>
  );
}

export default function ScanPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Suspense
        fallback={
          <p className="p-8 text-sm text-[#70463F]/75">Loading scanner...</p>
        }
      >
        <ScanContent />
      </Suspense>
    </div>
  );
}
