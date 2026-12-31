"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheforaCookingLoader } from "@/components/CheforaCookingLoader";
import { RecipeCard } from "@/components/RecipeCard";
import { fetchRecipe, type RecipeData } from "@/lib/api/recipes";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function RecipeDetailClient({ recipeId }: { recipeId: string }) {
  const [recipe, setRecipe] = useState<RecipeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();
        if (sessionError || !session?.access_token) {
          throw new Error("Your session has expired. Please log in again.");
        }
        const data = await fetchRecipe(session.access_token, recipeId);
        if (active) setRecipe(data);
      } catch (err: unknown) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load recipe."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [recipeId]);

  if (loading) {
    return (
      <CheforaCookingLoader
        variant="pot"
        title="Something delicious is plating..."
        subtitle="Loading ingredients, cooking steps, and USDA nutrition."
      />
    );
  }

  if (error || !recipe) {
    return (
      <div className="journal-card space-y-3 rounded-3xl p-6 text-sm text-[#70463F]">
        <p className="font-semibold">{error ?? "Recipe not found."}</p>
        <Link
          href="/recipes"
          className="inline-flex rounded-full border-[1.5px] border-[#70463F] bg-[#FFF5E9] px-4 py-1.5 text-xs font-semibold text-[#70463F]"
        >
          &larr; Back to My Recipes
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Link
          href="/recipes"
          className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[#70463F] bg-white px-4 py-1.5 font-semibold text-[#70463F] transition-colors hover:bg-[#FFF5E9]"
        >
          &larr; Back to My Recipes
        </Link>
        <span className="font-medium text-[#70463F]/75">
          Saved {new Date(recipe.created_at).toLocaleString()}
        </span>
      </div>
      <RecipeCard
        key={recipe.id}
        recipe={recipe}
        onUpdated={(updated) => setRecipe(updated)}
      />
    </div>
  );
}
