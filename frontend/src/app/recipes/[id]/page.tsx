import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { RecipeDetailClient } from "@/components/RecipeDetailClient";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

interface RecipeDetailPageProps {
  params: Promise<{ id: string }>;
}

async function RecipeDetailContent({ params }: RecipeDetailPageProps) {
  const [{ id }, { me, backendError }] = await Promise.all([
    params,
    requireAuthenticatedMe(),
  ]);

  if (me && !me.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  return (
    <>
      <AppNav active="recipes" />

      {backendError && (
        <p className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          Backend error: {backendError}
        </p>
      )}

      <RecipeDetailClient recipeId={id} />
    </>
  );
}

export default function RecipeDetailPage({ params }: RecipeDetailPageProps) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading recipe...</p>}>
        <RecipeDetailContent params={params} />
      </Suspense>
    </main>
  );
}
