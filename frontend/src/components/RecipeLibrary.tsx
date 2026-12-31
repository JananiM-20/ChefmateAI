"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ChefCapLogo,
  SparkleDoodle,
  StrawberryDoodle,
} from "@/components/CheforaBrand";
import { CheforaCookingLoader } from "@/components/CheforaCookingLoader";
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
  const [failedImageUrls, setFailedImageUrls] = useState<Record<string, boolean>>({});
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
        <div className="grid w-full grid-cols-2 items-center gap-1.5 rounded-full border-[1.5px] border-[#70463F] bg-white p-1 sm:inline-flex sm:w-auto">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={
              filter === "all"
                ? "min-h-[36px] rounded-full border border-[#70463F] bg-[#D98289] px-3 py-1.5 text-center text-xs font-bold text-[#70463F] sm:px-4"
                : "min-h-[36px] rounded-full px-3 py-1.5 text-center text-xs font-semibold text-[#70463F] hover:bg-[#FFF5E9] sm:px-4"
            }
          >
            Saved ({recipes.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("pinned")}
            className={
              filter === "pinned"
                ? "min-h-[36px] rounded-full border border-[#70463F] bg-[#D98289] px-3 py-1.5 text-center text-xs font-bold text-[#70463F] sm:px-4"
                : "min-h-[36px] rounded-full px-3 py-1.5 text-center text-xs font-semibold text-[#70463F] hover:bg-[#FFF5E9] sm:px-4"
            }
          >
            Favourites ({recipes.filter((r) => r.is_favorite).length})
          </button>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search your cookbook..."
            aria-label="Search your cookbook"
            className="min-h-[40px] w-full rounded-full border-[1.5px] border-[#70463F] bg-white px-4 py-2 text-xs text-[#70463F] focus:border-[#D98289] focus:outline-none sm:w-56"
          />
          <Link
            href="/scan"
            className="stitch-btn-primary inline-flex min-h-[40px] w-full items-center justify-center rounded-full px-4 py-2 text-xs font-bold sm:w-auto"
          >
            + Scan Ingredients
          </Link>
        </div>
      </div>

      {loading ? (
        <CheforaCookingLoader
          variant="pot"
          title="Opening your cookbook..."
          subtitle="Gathering your saved dishes, photographs, and nutrition notes."
        />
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
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {visibleRecipes.map((recipe, index) => {
            const totalMinutes =
              (recipe.prep_time_minutes ?? 0) + (recipe.cook_time_minutes ?? 0);
            const calories =
              recipe.nutrition_per_serving?.calories_kcal != null
                ? `${Math.round(recipe.nutrition_per_serving.calories_kcal)} kcal`
                : null;
            const ragCount = recipe.rag_source_ids?.length ?? 0;
            const badgeText = recipe.is_favorite
              ? "Favourite"
              : ragCount > 0
                ? "CulinaryDB"
                : "Saved";
            const showRecipePhoto = Boolean(
              recipe.image_url && !failedImageUrls[recipe.image_url]
            );

            return (
              <article
                key={recipe.id}
                className="journal-card-interactive flex flex-col justify-between rounded-3xl p-4"
              >
                <div className="space-y-3.5">
                  {/* Recipe Photograph or Chefora Fallback */}
                  <div className="relative overflow-hidden rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9]">
                    <span className="absolute left-3 top-3 z-10 rounded-full border border-[#70463F] bg-[#D98289] px-3 py-0.5 text-[11px] font-bold text-[#70463F]">
                      {badgeText}
                    </span>

                    <button
                      type="button"
                      aria-label={
                        recipe.is_favorite
                          ? `Remove ${recipe.title} from favourites`
                          : `Save ${recipe.title} to favourites`
                      }
                      onClick={() => handleToggleFavorite(recipe)}
                      disabled={togglingId === recipe.id}
                      className={`absolute right-3 top-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-[#70463F] transition-colors disabled:opacity-50 ${
                        recipe.is_favorite
                          ? "bg-[#D98289] text-[#70463F]"
                          : "bg-white text-[#70463F] hover:bg-[#D98289]/40"
                      }`}
                    >
                      <svg
                        viewBox="0 0 20 20"
                        fill={recipe.is_favorite ? "currentColor" : "none"}
                        aria-hidden="true"
                        className={`h-4 w-4 ${recipe.is_favorite ? "animate-heart-pop" : ""}`}
                      >
                        <path
                          d="M10 16.5C10 16.5 3.5 12.2 3.5 7.4C3.5 5.2 5.2 3.5 7.3 3.5C8.5 3.5 9.5 4.1 10 5C10.5 4.1 11.5 3.5 12.7 3.5C14.8 3.5 16.5 5.2 16.5 7.4C16.5 12.2 10 16.5 10 16.5Z"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>

                    <Link href={`/recipes/${recipe.id}`} className="block">
                      {showRecipePhoto ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={recipe.image_url ?? undefined}
                          alt={recipe.title}
                          onError={() => {
                            const url = recipe.image_url;
                            if (url) {
                              setFailedImageUrls((prev) => ({
                                ...prev,
                                [url]: true,
                              }));
                            }
                          }}
                          className="card-photo-zoom h-44 w-full object-cover"
                        />
                      ) : (
                        <div className="relative flex h-44 flex-col items-center justify-center gap-2 p-4 pt-10 text-center">
                          <span className="inline-flex h-14 w-14 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-white shadow-[2px_2px_0_#70463F]">
                            {index % 2 === 0 ? (
                              <ChefCapLogo className="h-8 w-8" />
                            ) : (
                              <StrawberryDoodle className="h-8 w-8" />
                            )}
                          </span>
                          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold text-[#70463F]/85">
                            <span>{recipe.servings} servings</span>
                            {calories && (
                              <>
                                <span aria-hidden="true">&bull;</span>
                                <span>{calories}/serving</span>
                              </>
                            )}
                          </div>
                          <SparkleDoodle className="absolute bottom-2.5 right-2.5 h-4 w-4 opacity-70" />
                        </div>
                      )}
                    </Link>
                  </div>

                  <Link href={`/recipes/${recipe.id}`} className="block space-y-1.5">
                    <h2 className="font-display text-lg font-bold leading-snug text-[#70463F] hover:underline">
                      {recipe.title}
                    </h2>
                    {recipe.description && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-[#70463F]/80">
                        {recipe.description}
                      </p>
                    )}
                  </Link>
                </div>

                <div className="mt-4 space-y-3 border-t border-[#70463F]/20 pt-3 text-xs font-semibold text-[#70463F]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[#70463F]/80">
                      <span>{totalMinutes} min</span>
                      <span aria-hidden="true">&bull;</span>
                      <span>{recipe.servings} servings</span>
                      {calories && (
                        <>
                          <span aria-hidden="true">&bull;</span>
                          <span>{calories}</span>
                        </>
                      )}
                    </span>
                    <span
                      className={`rounded-full border border-[#70463F] px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                        recipe.difficulty === "easy"
                          ? "bg-[#D98289] text-[#70463F]"
                          : "bg-[#FFF5E9] text-[#70463F]"
                      }`}
                    >
                      {recipe.difficulty}
                    </span>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#70463F]/15 pt-2.5">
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
                      className={`rounded-full border-[1.5px] px-3 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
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
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
