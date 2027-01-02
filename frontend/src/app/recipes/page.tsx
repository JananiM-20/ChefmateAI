import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { CheforaFooter } from "@/components/CheforaBrand";
import { KitchenWakeupBanner } from "@/components/KitchenWakeupBanner";
import { RecipeLibrary } from "@/components/RecipeLibrary";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

async function RecipesContent() {
  const { me, backendError, isTransientBackendError, userEmail } =
    await requireAuthenticatedMe();

  if (me && !me.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  return (
    <>
      <AppNav
        active="recipes"
        userName={me?.profile.display_name}
        userEmail={me?.profile.email ?? userEmail}
      />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
        <header className="space-y-1.5">
          <span className="inline-flex rounded-full border border-[#70463F] bg-[#D98289] px-3 py-0.5 font-hand text-base font-bold text-[#70463F]">
            Personal cookbook
          </span>
          <h1 className="font-display text-3xl font-bold text-[#70463F]">
            My Recipes
          </h1>
          <p className="text-sm text-[#70463F]/80">
            Your digital collection of generated dishes, USDA nutrition notes,
            and pinned weeknight favourites.
          </p>
        </header>

        {backendError && (
          <KitchenWakeupBanner
            initialError={backendError}
            isTransient={isTransientBackendError}
          />
        )}

        <RecipeLibrary />
      </main>

      <CheforaFooter />
    </>
  );
}

export default function RecipesPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Suspense
        fallback={
          <p className="p-8 text-sm text-[#70463F]/75">Loading recipes...</p>
        }
      >
        <RecipesContent />
      </Suspense>
    </div>
  );
}
