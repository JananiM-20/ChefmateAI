"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ChefCapLogo,
  SparkleDoodle,
  StrawberryDoodle,
} from "@/components/CheforaBrand";
import { toggleRecipeFavorite, type RecipeData } from "@/lib/api/recipes";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const STARTER_PROMPTS = [
  {
    badge: "Italian Starter",
    title: "Cherry Tomato & Burrata Pasta",
    description:
      "Pre-fill cherry tomatoes, pasta, garlic, and basil in the scanner to generate 3 tailored recipes.",
    timeLabel: "20 min",
    difficulty: "Easy",
    difficultyBlush: true,
    image: "/images/hero-pasta.jpg",
    imageAlt: "Pasta with blistered cherry tomatoes and burrata",
    ingredients: "cherry tomatoes, pasta, garlic, fresh basil, olive oil",
  },
  {
    badge: "Bakery Starter",
    title: "Rustic Peach & Thyme Galette",
    description:
      "Pre-fill ripe peaches, ricotta, honey, and thyme in the scanner to whip up warm oven bakes.",
    timeLabel: "35 min",
    difficulty: "Medium",
    difficultyBlush: false,
    image: "/images/hero-galette.jpg",
    imageAlt: "Golden baked peach and thyme galette",
    ingredients: "ripe peaches, ricotta, honey, fresh thyme, flour",
  },
  {
    badge: "Pantry Bowl",
    title: "Roasted Sweet Potato Grain Bowl",
    description:
      "Pre-fill sweet potato, avocado, eggs, and greens for a quick weeknight bowl idea.",
    timeLabel: "25 min",
    difficulty: "Easy",
    difficultyBlush: true,
    image: "/images/hero-bowl.jpg",
    imageAlt: "Warm roasted sweet potato and grain bowl",
    ingredients: "sweet potato, avocado, eggs, lemon, spinach",
  },
] as const;

export function DashboardRecipeShowcase({
  initialRecipes,
}: {
  initialRecipes: RecipeData[];
}) {
  const [recipes, setRecipes] = useState<RecipeData[]>(initialRecipes);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [failedImageUrls, setFailedImageUrls] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  async function handleToggleFavorite(recipe: RecipeData) {
    setError(null);
    setTogglingId(recipe.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();
      if (sessionError || !session?.access_token) {
        throw new Error("Please log in again to update favourites.");
      }

      const updated = await toggleRecipeFavorite(
        session.access_token,
        recipe.id,
        !recipe.is_favorite
      );
      setRecipes((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not update favourite."
      );
    } finally {
      setTogglingId(null);
    }
  }

  const featuredRecipes = recipes.slice(0, 3);
  const hasSavedRecipes = featuredRecipes.length > 0;

  return (
    <section id="journal-picks" className="space-y-6">
      {/* Header row matching Stitch */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#70463F]/75">
            {hasSavedRecipes ? "From your cookbook" : "Starter inspirations"}
          </p>
          <h2 className="font-display text-3xl font-bold text-[#70463F] sm:text-4xl">
            Fresh from the Chefora journal
          </h2>
          <p className="text-sm text-[#70463F]/80">
            {hasSavedRecipes
              ? "Your latest generated dishes, pinned favourites, and USDA calorie notes."
              : "No saved recipes in your cookbook yet — pick a starter combo below to scan & generate."}
          </p>
        </div>

        <Link
          href="/recipes"
          className="stitch-btn-secondary inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-bold"
        >
          <span>Browse all recipes</span>
          <span aria-hidden="true">&rarr;</span>
        </Link>
      </div>

      {error && (
        <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/25 p-3 text-xs font-medium text-[#70463F]">
          {error}
        </p>
      )}

      {/* 3-Card Stitch Spread */}
      {hasSavedRecipes ? (
        <div className="grid gap-6 md:grid-cols-3">
          {featuredRecipes.map((recipe, index) => {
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
                : "Saved Recipe";
            const isEasy = recipe.difficulty === "easy";
            const showRecipePhoto = Boolean(
              recipe.image_url && !failedImageUrls[recipe.image_url]
            );

            return (
              <article
                key={recipe.id}
                style={{ animationDelay: `${index * 90}ms` }}
                className="journal-card-interactive animate-fade-up flex flex-col justify-between rounded-3xl p-4"
              >
                <div className="space-y-3.5">
                  {/* Recipe Photograph or Chefora Illustrative Fallback */}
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
                      disabled={togglingId === recipe.id}
                      onClick={() => handleToggleFavorite(recipe)}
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
                    <h3 className="font-display text-lg font-bold leading-snug text-[#70463F] hover:underline">
                      {recipe.title}
                    </h3>
                    <p className="line-clamp-2 text-xs leading-relaxed text-[#70463F]/80">
                      {recipe.description ||
                        recipe.ingredients
                          .slice(0, 4)
                          .map((ing) => ing.name)
                          .join(", ")}
                    </p>
                  </Link>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#70463F]/20 pt-3 text-xs font-semibold text-[#70463F]">
                  <span className="inline-flex items-center gap-1.5 text-[#70463F]/80">
                    <svg
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-hidden="true"
                      className="h-3.5 w-3.5"
                    >
                      <circle
                        cx="8"
                        cy="8"
                        r="6"
                        stroke="currentColor"
                        strokeWidth="1.4"
                      />
                      <path
                        d="M8 4.8V8.2L10.3 9.5"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                      />
                    </svg>
                    <span>
                      {totalMinutes > 0 ? `${totalMinutes} min` : "Time varies"}
                    </span>
                  </span>

                  <span
                    className={`rounded-full border border-[#70463F] px-3 py-0.5 text-[11px] font-bold capitalize ${
                      isEasy
                        ? "bg-[#D98289] text-[#70463F]"
                        : "bg-[#FFF5E9] text-[#70463F]"
                    }`}
                  >
                    {recipe.difficulty}
                  </span>
                </div>
              </article>
            );
          })}

          {Array.from({ length: Math.max(0, 3 - featuredRecipes.length) }).map(
            (_, slotIdx) => (
              <Link
                key={`create-slot-${slotIdx}`}
                href="/scan"
                className="journal-card flex flex-col items-center justify-center gap-3 rounded-3xl border-dashed bg-[#FFF5E9]/70 p-6 text-center transition-colors hover:bg-white"
              >
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-[#D98289]">
                  <ChefCapLogo className="h-7 w-7" />
                </span>
                <div className="space-y-1">
                  <p className="font-display text-lg font-bold text-[#70463F]">
                    Generate 3 more dishes
                  </p>
                  <p className="text-xs leading-relaxed text-[#70463F]/80">
                    Scan another ingredient photo or enter staples to expand
                    your journal.
                  </p>
                </div>
                <span className="stitch-btn-primary rounded-full px-4 py-1.5 text-xs font-bold">
                  Open scanner &rarr;
                </span>
              </Link>
            )
          )}
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-3">
          {STARTER_PROMPTS.map((starter) => (
            <Link
              key={starter.title}
              href={`/scan?ingredients=${encodeURIComponent(starter.ingredients)}`}
              className="journal-card-interactive group flex flex-col justify-between rounded-3xl p-4"
            >
              <div className="space-y-3.5">
                <div className="relative overflow-hidden rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={starter.image}
                    alt={starter.imageAlt}
                    className="card-photo-zoom h-44 w-full object-cover"
                  />
                  <span className="absolute left-3 top-3 rounded-full border border-[#70463F] bg-[#D98289] px-3 py-0.5 text-[11px] font-bold text-[#70463F]">
                    {starter.badge}
                  </span>
                  <span className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-white text-[#70463F]">
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      aria-hidden="true"
                      className="h-4 w-4"
                    >
                      <path
                        d="M10 16.5C10 16.5 3.5 12.2 3.5 7.4C3.5 5.2 5.2 3.5 7.3 3.5C8.5 3.5 9.5 4.1 10 5C10.5 4.1 11.5 3.5 12.7 3.5C14.8 3.5 16.5 5.2 16.5 7.4C16.5 12.2 10 16.5 10 16.5Z"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold leading-snug text-[#70463F] group-hover:underline">
                    {starter.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-[#70463F]/80">
                    {starter.description}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#70463F]/20 pt-3 text-xs font-semibold text-[#70463F]">
                <span className="inline-flex items-center gap-1.5 text-[#70463F]/80">
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    className="h-3.5 w-3.5"
                  >
                    <circle
                      cx="8"
                      cy="8"
                      r="6"
                      stroke="currentColor"
                      strokeWidth="1.4"
                    />
                    <path
                      d="M8 4.8V8.2L10.3 9.5"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>{starter.timeLabel}</span>
                </span>

                <span
                  className={`rounded-full border border-[#70463F] px-3 py-0.5 text-[11px] font-bold ${
                    starter.difficultyBlush
                      ? "bg-[#D98289] text-[#70463F]"
                      : "bg-[#FFF5E9] text-[#70463F]"
                  }`}
                >
                  {starter.difficulty}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
