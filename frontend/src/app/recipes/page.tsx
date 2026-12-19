import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { RecipeLibrary } from "@/components/RecipeLibrary";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

async function RecipesContent() {
  const { me, backendError } = await requireAuthenticatedMe();

  if (me && !me.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  return (
    <>
      <AppNav active="recipes" />

      <header className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-wider text-[#C2592B]">
          My Recipes
        </p>
        <h1 className="text-2xl font-semibold">Saved &amp; pinned recipes</h1>
        <p className="text-sm text-[#5C554C]">
          Reopen your previously generated recipes or filter by pinned
          favorites.
        </p>
      </header>

      {backendError && (
        <p className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          Backend error: {backendError}
        </p>
      )}

      <RecipeLibrary />
    </>
  );
}

export default function RecipesPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading recipes...</p>}>
        <RecipesContent />
      </Suspense>
    </main>
  );
}
