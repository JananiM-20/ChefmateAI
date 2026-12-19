import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { IngredientScanner } from "@/components/IngredientScanner";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

async function ScanContent() {
  const { me, backendError } = await requireAuthenticatedMe();

  if (me && !me.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  return (
    <>
      <AppNav active="cook" />

      <header className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-wider text-[#C2592B]">
          Cook with Chefora
        </p>
        <h1 className="text-2xl font-semibold">Add or scan ingredients</h1>
        <p className="text-sm text-[#5C554C]">
          Upload a photo of your ingredients or add them manually, confirm your
          list, and generate a personalized recipe.
        </p>
      </header>

      {backendError && (
        <p className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          Backend error: {backendError}
        </p>
      )}

      <IngredientScanner />
    </>
  );
}

export default function ScanPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading scanner...</p>}>
        <ScanContent />
      </Suspense>
    </main>
  );
}
