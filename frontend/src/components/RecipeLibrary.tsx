"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChefCapLogo } from "@/components/CheforaBrand";
import {
  fetchRecipes,
  toggleRecipeFavorite,
  type RecipeData,
} from "@/lib/api/recipes";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function RecipeLibrary() {
  const [recipes, setRecipes] = useState<RecipeData[]>([]);
  const [filter, setFilter] = useState<"all" | "pinned">("all");
  const [searchQuery, setSearchQuery] = useState("");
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

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleRecipes = recipes.filter((recipe) => {
    if (filter === "pinned" && !recipe.is_favorite) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    const inTitle = recipe.title.toLowerCase().includes(normalizedQuery);
    const inDesc = (recipe.description ?? "")
      .toLowerCase()
      .includes(normalizedQuery);
    const inIng = (recipe.ingredients ?? []).some((i) =>
      i.name.toLowerCase().includes(normalizedQuery)
    );
    return inTitle || inDesc || inIng;
  });

  return (
    <div className="space-y-6">
      {error && (
        <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/25 p-3.5 text-sm font-medium text-[#70463F]">
          {error}
        </p>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1.5 rounded-full border-[1.5px] border-[#70463F] bg-white p-1">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={
              filter === "all"
                ? "rounded-full border border-[#70463F] bg-[#D98289] px-4 py-1.5 text-xs font-bold text-[#70463F]"
                : "rounded-full px-4 py-1.5 text-xs font-semibold text-[#70463F] hover:bg-[#FFF5E9]"
            }
          >
            Saved Recipes ({recipes.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("pinned")}
            className={
              filter === "pinned"
                ? "rounded-full border border-[#70463F] bg-[#D98289] px-4 py-1.5 text-xs font-bold text-[#70463F]"
                : "rounded-full px-4 py-1.5 text-xs font-semibold text-[#70463F] hover:bg-[#FFF5E9]"
            }
          >
            Favourites ({recipes.filter((r) => r.is_favorite).length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search your cookbook..."
            aria-label="Search your cookbook"
            className="w-full rounded-full border-[1.5px] border-[#70463F] bg-white px-4 py-2 text-xs text-[#70463F] focus:border-[#D98289] focus:outline-none sm:w-56"
          />
          <Link
            href="/scan"
            className="stitch-btn-primary rounded-full px-4 py-2 text-xs"
          >
            + Scan Ingredients
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="journal-card rounded-3xl p-8 text-center text-sm text-[#70463F]/80">
          Opening your cookbook...
        </div>
      ) : visibleRecipes.length === 0 ? (
        <div className="journal-card flex flex-col items-center gap-3 rounded-3xl p-10 text-center">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9]">
            <ChefCapLogo className="h-9 w-9" />
          </span>
          <h2 className="font-display text-xl font-bold text-[#70463F]">
            {normalizedQuery
              ? "No matching recipes found"
              : filter === "pinned"
                ? "No favourite recipes pinned yet"
                : "Your cookbook is waiting for its first recipe"}
          </h2>
          <p className="max-w-md text-sm text-[#70463F]/80">
            {normalizedQuery
              ? "Try a different keyword or clear the search filter."
              : filter === "pinned"
                ? "Pin any generated recipe to keep it handy here for cozy repeat nights."
                : "Head over to Scan Ingredients to upload a kitchen photo or enter what you have on hand."}
          </p>
          <Link
            href="/scan"
            className="stitch-btn-primary mt-2 rounded-full px-5 py-2 text-sm"
          >
            Cook with Chefora &rarr;
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {visibleRecipes.map((recipe) => {
            const totalMinutes =
              (recipe.prep_time_minutes ?? 0) + (recipe.cook_time_minutes ?? 0);
            const calories =
              recipe.nutrition_per_serving?.calories_kcal != null
                ? `${Math.round(recipe.nutrition_per_serving.calories_kcal)} kcal`
                : null;

            return (
              <article
                key={recipe.id}
                className="journal-card flex flex-col justify-between overflow-hidden rounded-3xl transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div className="flex-1 space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        recipe.is_favorite
                          ? "border-[#70463F] bg-[#D98289] text-[#70463F]"
                          : "border-[#70463F]/40 bg-[#FFF5E9] text-[#70463F]"
                      }`}
                    >
                      {recipe.is_favorite ? "Favourite" : "Saved"}
                    </span>
                    <span className="rounded-full border border-[#70463F] bg-[#70463F] px-2.5 py-0.5 text-[11px] font-semibold capitalize text-white">
                      {recipe.difficulty}
                    </span>
                  </div>

                  <Link
                    href={`/recipes/${recipe.id}`}
                    className="block font-display text-lg font-bold leading-snug text-[#70463F] underline-offset-4 hover:underline"
                  >
                    {recipe.title}
                  </Link>

                  {recipe.description && (
                    <p className="line-clamp-3 text-sm leading-relaxed text-[#70463F]/80">
                      {recipe.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-[#70463F]/20 pt-3 text-xs font-medium text-[#70463F]/85">
                    <span>{totalMinutes} min</span>
                    <span aria-hidden="true">&bull;</span>
                    <span>{recipe.servings} servings</span>
                    {calories && (
                      <>
                        <span aria-hidden="true">&bull;</span>
                        <span>{calories}/serving</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t-[1.5px] border-[#70463F]/25 bg-[#FFF5E9]/70 px-5 py-3">
                  <Link
                    href={`/recipes/${recipe.id}`}
                    className="text-xs font-bold text-[#70463F] underline decoration-[#D98289] decoration-2 underline-offset-4 hover:text-[#D98289]"
                  >
                    Open recipe &rarr;
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleToggleFavorite(recipe)}
                    disabled={togglingId === recipe.id}
                    className={`rounded-full border-[1.5px] px-3.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                      recipe.is_favorite
                        ? "border-[#70463F] bg-[#D98289] text-[#70463F]"
                        : "border-[#70463F]/60 bg-white text-[#70463F] hover:border-[#70463F]"
                    }`}
                  >
                    {togglingId === recipe.id
                      ? "Saving..."
                      : recipe.is_favorite
                        ? "Unpin"
                        : "Pin"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
