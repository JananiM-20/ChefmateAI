"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  fetchRecipes,
  toggleRecipeFavorite,
  type RecipeData,
} from "@/lib/api/recipes";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function RecipeLibrary() {
  const [recipes, setRecipes] = useState<RecipeData[]>([]);
  const [filter, setFilter] = useState<"all" | "pinned">("all");
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function getAccessToken(): Promise<string> {
    const supabase = createSupabaseBrowserClient();
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();
    if (sessionError || !session?.access_token) {
      throw new Error("Your session has expired. Please log in again.");
    }
    return session.access_token;
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getAccessToken();
        const data = await fetchRecipes(token, false);
        if (active) setRecipes(data);
      } catch (err: unknown) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load recipes."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  async function handleToggleFavorite(recipe: RecipeData) {
    setError(null);
    setTogglingId(recipe.id);
    try {
      const token = await getAccessToken();
      const updated = await toggleRecipeFavorite(
        token,
        recipe.id,
        !recipe.is_favorite
      );
      setRecipes((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to update pinned state."
      );
    } finally {
      setTogglingId(null);
    }
  }

  const visibleRecipes =
    filter === "pinned"
      ? recipes.filter((recipe) => recipe.is_favorite)
      : recipes;

  return (
    <div className="space-y-4">
      {error && (
        <p className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={
              filter === "all"
                ? "rounded bg-[#C2592B] px-3 py-1.5 text-xs font-medium text-white"
                : "rounded border border-[#E7DFD3] bg-white px-3 py-1.5 text-xs font-medium text-[#1F1D1A]"
            }
          >
            All recipes ({recipes.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("pinned")}
            className={
              filter === "pinned"
                ? "rounded bg-[#C2592B] px-3 py-1.5 text-xs font-medium text-white"
                : "rounded border border-[#E7DFD3] bg-white px-3 py-1.5 text-xs font-medium text-[#1F1D1A]"
            }
          >
            Pinned ({recipes.filter((r) => r.is_favorite).length})
          </button>
        </div>

        <Link
          href="/scan"
          className="rounded border border-[#C2592B] bg-white px-3 py-1.5 text-xs font-medium text-[#C2592B] hover:bg-[#FAF7F2]"
        >
          Cook with Chefora
        </Link>
      </div>

      {loading ? (
        <p className="text-sm text-[#5C554C]">Loading your recipes...</p>
      ) : visibleRecipes.length === 0 ? (
        <div className="space-y-2 rounded-lg border border-dashed border-[#E7DFD3] bg-white p-6 text-sm text-[#5C554C]">
          <p>
            {filter === "pinned"
              ? "No pinned recipes yet. Pin any generated recipe to find it quickly here."
              : "No recipes generated yet."}
          </p>
          <Link href="/scan" className="inline-block font-medium text-[#C2592B] underline">
            Go to Cook with Chefora to generate your first recipe
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleRecipes.map((recipe) => (
            <article
              key={recipe.id}
              className="flex flex-col justify-between gap-3 rounded-lg border border-[#E7DFD3] bg-white p-4 text-sm text-[#1F1D1A] shadow-xs sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/recipes/${recipe.id}`}
                    className="text-base font-semibold text-[#1F1D1A] underline decoration-[#C2592B]/50 hover:text-[#C2592B]"
                  >
                    {recipe.title}
                  </Link>
                  {recipe.is_favorite && (
                    <span className="rounded bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-medium text-[#92400E]">
                      Pinned
                    </span>
                  )}
                </div>
                {recipe.description && (
                  <p className="text-[#5C554C]">{recipe.description}</p>
                )}
                <p className="text-xs text-[#5C554C]">
                  Prep {recipe.prep_time_minutes}m · Cook{" "}
                  {recipe.cook_time_minutes}m ·{" "}
                  <span className="capitalize">{recipe.difficulty}</span> ·{" "}
                  {recipe.servings} servings
                  {recipe.nutrition_per_serving
                    ? ` · ${Math.round(recipe.nutrition_per_serving.calories_kcal)} kcal/serving`
                    : ""}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(recipe)}
                  disabled={togglingId === recipe.id}
                  className="rounded border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1F1D1A] hover:border-[#C2592B] disabled:opacity-50"
                >
                  {togglingId === recipe.id
                    ? "Saving..."
                    : recipe.is_favorite
                      ? "Unpin"
                      : "Pin"}
                </button>
                <Link
                  href={`/recipes/${recipe.id}`}
                  className="rounded bg-[#C2592B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#A6471E]"
                >
                  Open
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
