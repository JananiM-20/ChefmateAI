import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { CheforaFooter } from "@/components/CheforaBrand";
import { KitchenWakeupBanner } from "@/components/KitchenWakeupBanner";
import { RecipeDetailClient } from "@/components/RecipeDetailClient";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

interface RecipeDetailPageProps {
  params: Promise<{ id: string }>;
}

async function RecipeDetailContent({ params }: RecipeDetailPageProps) {
  const [{ id }, { me, backendError, isTransientBackendError, userEmail }] =
    await Promise.all([params, requireAuthenticatedMe()]);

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
        {backendError && (
          <KitchenWakeupBanner
            initialError={backendError}
            isTransient={isTransientBackendError}
          />
        )}

        <RecipeDetailClient recipeId={id} />
      </main>

      <CheforaFooter />
    </>
  );
}

export default function RecipeDetailPage({ params }: RecipeDetailPageProps) {
  return (
    <div className="flex min-h-screen flex-col">
      <Suspense
        fallback={
          <p className="p-8 text-sm text-[#70463F]/75">Loading recipe...</p>
        }
      >
        <RecipeDetailContent params={params} />
      </Suspense>
    </div>
  );
}
