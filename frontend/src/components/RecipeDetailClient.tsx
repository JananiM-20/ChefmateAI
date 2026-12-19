"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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
    return <p className="text-sm text-[#5C554C]">Loading recipe...</p>;
  }

  if (error || !recipe) {
    return (
      <div className="space-y-3 rounded border border-red-300 bg-red-50 p-4 text-sm text-red-800">
        <p>{error ?? "Recipe not found."}</p>
        <Link href="/recipes" className="inline-block underline">
          Back to My Recipes
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs">
        <Link href="/recipes" className="underline">
          &larr; Back to My Recipes
        </Link>
        <span className="text-[#5C554C]">
          Generated {new Date(recipe.created_at).toLocaleString()}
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
