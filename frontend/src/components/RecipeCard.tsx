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

interface RecipeCardProps {
  recipe: RecipeData;
  showOpenLink?: boolean;
  onUpdated?: (updated: RecipeData) => void;
}

export function RecipeCard({
  recipe,
  showOpenLink = false,
  onUpdated,
}: RecipeCardProps) {
  const [current, setCurrent] = useState<RecipeData>(recipe);
  const [toggling, setToggling] = useState(false);
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleToggleFavorite() {
    setError(null);
    setToggling(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();
      if (sessionError || !session?.access_token) {
        throw new Error("Your session has expired. Please log in again.");
      }

      const updated = await toggleRecipeFavorite(
        session.access_token,
        current.id,
        !current.is_favorite
      );
      setCurrent(updated);
      onUpdated?.(updated);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to update saved status."
      );
    } finally {
      setToggling(false);
    }
  }

  function toggleIngredientCheck(index: number) {
    setCheckedSteps((prev) => ({ ...prev, [index]: !prev[index] }));
  }

  const nutrition = current.nutrition_per_serving ?? null;
  const ingredients = current.ingredients ?? [];
  const instructions = current.instructions ?? [];
  const missingIngredients = current.missing_ingredients ?? [];
  const substitutions = current.substitutions ?? [];
  const ragCount = current.rag_source_ids?.length ?? 0;
  const coveragePct =
    current.nutrition_coverage_ratio != null
      ? Math.round(current.nutrition_coverage_ratio * 100)
      : null;
  const showRecipePhoto = Boolean(
    current.image_url && failedImageUrl !== current.image_url
  );

  return (
    <div className="space-y-6 text-sm text-[#70463F]">
      {/* Stitch Recipe Hero Card: Photo Left + Details Right */}
      <article className="journal-card rounded-3xl p-5 sm:p-8">
        <div className="grid items-center gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Left: Recipe Photograph or Honest Illustrative Fallback */}
          <div className="lg:col-span-5">
            {showRecipePhoto ? (
              <div className="overflow-hidden rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={current.image_url ?? undefined}
                  alt={current.title}
                  onError={() => setFailedImageUrl(current.image_url ?? null)}
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>
            ) : (
              <div
                aria-label="Illustrative recipe placeholder"
                className="relative flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9] p-6 text-center"
              >
                <SparkleDoodle className="absolute right-4 top-4 h-5 w-5 opacity-75" />
                <StrawberryDoodle className="absolute bottom-4 left-4 h-6 w-6 opacity-80" />
                <span className="inline-flex h-16 w-16 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-[#D98289]/35 shadow-[2px_3px_0_#70463F]">
                  <ChefCapLogo className="h-10 w-10" />
                </span>
                <div className="space-y-1">
                  <p className="font-hand text-base font-bold text-[#70463F]">
                    Illustrative recipe card
                  </p>
                  <p className="mx-auto max-w-[220px] text-[11px] leading-snug text-[#70463F]/75">
                    No verified dish photograph matched this recipe
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Right: Badges, Title, Summary, Metadata Tiles & Save Action */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[#70463F] bg-[#D98289] px-3 py-0.5 text-xs font-bold capitalize text-[#70463F]">
                {current.difficulty}
              </span>
              <span
                className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${
                  current.nutrition_reliability === "high"
                    ? "border-[#70463F] bg-[#FFF5E9] text-[#70463F]"
                    : current.nutrition_reliability === "partial"
                      ? "border-[#70463F] bg-[#D98289]/35 text-[#70463F]"
                      : "border-[#70463F]/40 bg-white text-[#70463F]/75"
                }`}
              >
                {current.nutrition_reliability === "high"
                  ? `USDA Verified${coveragePct != null ? ` (${coveragePct}%)` : ""}`
                  : current.nutrition_reliability === "partial"
                    ? `Partial Nutrition${coveragePct != null ? ` (${coveragePct}%)` : ""}`
                    : "Nutrition Unavailable"}
              </span>
              {ragCount > 0 && (
                <span className="rounded-full border border-[#70463F]/50 bg-[#FFF5E9] px-3 py-0.5 text-xs font-semibold text-[#70463F]">
                  CulinaryDB inspired
                </span>
              )}
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-3xl font-bold leading-tight text-[#70463F] sm:text-4xl">
                {current.title}
              </h1>

              {current.description && (
                <p className="text-sm leading-relaxed text-[#70463F]/85 sm:text-base">
                  {current.description}
                </p>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="journal-inset rounded-2xl px-3.5 py-2.5">
                <dt className="text-[11px] font-semibold text-[#70463F]/75">
                  Prep time
                </dt>
                <dd className="mt-0.5 font-display text-base font-bold text-[#70463F]">
                  {current.prep_time_minutes} mins
                </dd>
              </div>
              <div className="journal-inset rounded-2xl px-3.5 py-2.5">
                <dt className="text-[11px] font-semibold text-[#70463F]/75">
                  Cook time
                </dt>
                <dd className="mt-0.5 font-display text-base font-bold text-[#70463F]">
                  {current.cook_time_minutes} mins
                </dd>
              </div>
              <div className="journal-inset rounded-2xl px-3.5 py-2.5">
                <dt className="text-[11px] font-semibold text-[#70463F]/75">
                  Servings
                </dt>
                <dd className="mt-0.5 font-display text-base font-bold text-[#70463F]">
                  {current.servings} servings
                </dd>
              </div>
              <div className="journal-inset rounded-2xl px-3.5 py-2.5">
                <dt className="text-[11px] font-semibold text-[#70463F]/75">
                  Difficulty
                </dt>
                <dd className="mt-0.5 font-display text-base font-bold capitalize text-[#70463F]">
                  {current.difficulty}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <button
                type="button"
                onClick={handleToggleFavorite}
                disabled={toggling}
                className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold disabled:opacity-50 sm:w-auto ${
                  current.is_favorite
                    ? "stitch-btn-secondary bg-[#FFF5E9]"
                    : "stitch-btn-primary"
                }`}
              >
                <svg
                  viewBox="0 0 20 20"
                  fill={current.is_favorite ? "currentColor" : "none"}
                  aria-hidden="true"
                  className={`h-4 w-4 ${current.is_favorite ? "animate-heart-pop" : ""}`}
                >
                  <path
                    d="M10 16.5C10 16.5 3.5 12.2 3.5 7.4C3.5 5.2 5.2 3.5 7.3 3.5C8.5 3.5 9.5 4.1 10 5C10.5 4.1 11.5 3.5 12.7 3.5C14.8 3.5 16.5 5.2 16.5 7.4C16.5 12.2 10 16.5 10 16.5Z"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>
                  {toggling
                    ? "Saving..."
                    : current.is_favorite
                      ? "Pinned in My Recipes"
                      : "Save to My Recipes"}
                </span>
              </button>
              {showOpenLink && (
                <Link
                  href={`/recipes/${current.id}`}
                  className="stitch-btn-secondary rounded-full px-4 py-2.5 text-sm font-bold"
                >
                  Open recipe
                </Link>
              )}
            </div>

            {error && (
              <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/25 p-3 text-xs font-medium text-[#70463F]">
                {error}
              </p>
            )}
          </div>
        </div>
      </article>

      {/* Two-Column Magazine Spread */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Ingredients + Nutrition + Notes */}
        <div className="space-y-6 lg:col-span-5">
          {/* Ingredients Checklist */}
          <section className="journal-card space-y-4 rounded-3xl p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-[#70463F]">
                Ingredients
              </h2>
              <span className="font-hand text-sm font-bold text-[#70463F]">
                Tap to check off
              </span>
            </div>

            <ul className="space-y-2.5">
              {ingredients.map((item, idx) => {
                const qty =
                  item.quantity !== null && item.quantity !== undefined
                    ? String(item.quantity)
                    : "";
                const amount = [qty, item.unit ?? ""].filter(Boolean).join(" ");
                const isChecked = Boolean(checkedSteps[idx]);
                return (
                  <li key={`${idx}-${item.name}`}>
                    <label
                      className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-3.5 py-2.5 transition-colors ${
                        isChecked
                          ? "border-[#70463F]/25 bg-[#FFF5E9]/60 line-through opacity-70"
                          : "border-[#70463F]/30 bg-white hover:bg-[#FFF5E9]/40"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleIngredientCheck(idx)}
                        className="mt-0.5 h-4 w-4 accent-[#D98289]"
                      />
                      <span className="leading-snug">
                        {amount ? (
                          <span className="font-semibold text-[#70463F]">
                            {amount}{" "}
                          </span>
                        ) : null}
                        <span>{item.name}</span>
                        {item.notes ? (
                          <span className="text-[#70463F]/75">
                            {" "}
                            ({item.notes})
                          </span>
                        ) : null}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Nutrition Per Serving */}
          <section className="journal-card space-y-4 rounded-3xl p-6">
            <h2 className="font-display text-xl font-bold text-[#70463F]">
              Nutrition per serving
            </h2>

            {nutrition ? (
              <>
                <dl className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2">
                  <div className="journal-inset flex items-center justify-between rounded-full px-3.5 py-2">
                    <dt className="text-xs font-medium text-[#70463F]/80">
                      Calories
                    </dt>
                    <dd className="font-display text-sm font-bold text-[#70463F]">
                      {Math.round(nutrition.calories_kcal)} kcal
                    </dd>
                  </div>
                  <div className="journal-inset flex items-center justify-between rounded-full px-3.5 py-2">
                    <dt className="text-xs font-medium text-[#70463F]/80">
                      Protein
                    </dt>
                    <dd className="font-display text-sm font-bold text-[#70463F]">
                      {nutrition.protein_g} g
                    </dd>
                  </div>
                  <div className="journal-inset flex items-center justify-between rounded-full px-3.5 py-2">
                    <dt className="text-xs font-medium text-[#70463F]/80">
                      Carbs
                    </dt>
                    <dd className="font-display text-sm font-bold text-[#70463F]">
                      {nutrition.carbs_g} g
                    </dd>
                  </div>
                  <div className="journal-inset flex items-center justify-between rounded-full px-3.5 py-2">
                    <dt className="text-xs font-medium text-[#70463F]/80">
                      Fat
                    </dt>
                    <dd className="font-display text-sm font-bold text-[#70463F]">
                      {nutrition.fat_g} g
                    </dd>
                  </div>
                  <div className="journal-inset col-span-1 flex items-center justify-between rounded-full px-3.5 py-2 min-[380px]:col-span-2">
                    <dt className="text-xs font-medium text-[#70463F]/80">
                      Fibre
                    </dt>
                    <dd className="font-display text-sm font-bold text-[#70463F]">
                      {nutrition.fiber_g} g
                    </dd>
                  </div>
                </dl>
                <p className="text-xs leading-relaxed text-[#70463F]/75">
                  {current.nutrition_reliability === "high"
                    ? "Calculated from USDA FoodData Central ingredient weights."
                    : "Partial estimate: only ingredients with measurable weights and USDA matches are included."}
                </p>
              </>
            ) : (
              <p className="rounded-2xl border border-[#70463F]/30 bg-[#FFF5E9] p-3.5 text-xs leading-relaxed text-[#70463F]/80">
                Nutritional data is unavailable for this recipe (ingredients
                lacked measurable weights or USDA lookup could not be
                retrieved).
              </p>
            )}
          </section>

          {/* Pantry Gaps & Substitutions */}
          <section className="journal-card space-y-4 rounded-3xl p-6">
            <h2 className="font-display text-lg font-bold text-[#70463F]">
              Pantry notes &amp; swaps
            </h2>

            <div className="journal-inset space-y-1.5 rounded-2xl p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#70463F]">
                Missing ingredients
              </h3>
              {missingIngredients.length === 0 ? (
                <p className="text-xs text-[#70463F]/80">
                  None — you already have the ingredients for this recipe.
                </p>
              ) : (
                <ul className="list-disc space-y-1 pl-4 text-xs text-[#70463F]">
                  {missingIngredients.map((item, idx) => (
                    <li key={`${idx}-${item}`}>{item}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="journal-inset space-y-1.5 rounded-2xl p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#70463F]">
                Substitutions
              </h3>
              {substitutions.length === 0 ? (
                <p className="text-xs text-[#70463F]/80">
                  No substitutions suggested.
                </p>
              ) : (
                <ul className="space-y-1.5 text-xs text-[#70463F]">
                  {substitutions.map((sub, idx) => (
                    <li key={`${idx}-${sub.original_ingredient}`}>
                      <span className="font-semibold">
                        {sub.original_ingredient}
                      </span>{" "}
                      &rarr; <span>{sub.substitute_with}</span>
                      {sub.notes ? (
                        <span className="text-[#70463F]/75">
                          {" "}
                          ({sub.notes})
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Step-by-Step Instructions */}
        <section className="journal-card h-fit space-y-5 rounded-3xl p-6 sm:p-8 lg:col-span-7">
          <div>
            <p className="font-hand text-base font-bold text-[#70463F]">
              Kitchen guide
            </p>
            <h2 className="font-display text-2xl font-bold text-[#70463F]">
              Step-by-step instructions
            </h2>
          </div>

          <ol className="space-y-5">
            {instructions.map((step, idx) => (
              <li key={idx} className="flex items-start gap-4">
                <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-[#D98289] font-display text-sm font-bold text-[#70463F]">
                  {idx + 1}
                </span>
                <p className="leading-relaxed text-[#70463F]">{step}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
