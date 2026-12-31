"use client";

import Link from "next/link";
import { useState } from "react";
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

  return (
    <div className="animate-fade-up space-y-6 text-sm text-[#70463F]">
      {/* Recipe Hero Card */}
      <article className="journal-card rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[#70463F] bg-[#70463F] px-3 py-0.5 text-xs font-semibold capitalize text-white">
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
                <span className="rounded-full border border-[#70463F]/40 bg-[#FFF5E9] px-3 py-0.5 text-xs font-medium text-[#70463F]">
                  CulinaryDB inspired
                </span>
              )}
            </div>

            <h1 className="font-display text-3xl font-bold leading-tight text-[#70463F] sm:text-4xl">
              {current.title}
            </h1>

            {current.description && (
              <p className="max-w-2xl text-base leading-relaxed text-[#70463F]/85">
                {current.description}
              </p>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleFavorite}
              disabled={toggling}
              className={`rounded-full px-5 py-2.5 text-sm disabled:opacity-50 ${
                current.is_favorite
                  ? "stitch-btn-primary"
                  : "stitch-btn-secondary"
              }`}
            >
              {toggling
                ? "Saving..."
                : current.is_favorite
                  ? "Pinned in My Recipes"
                  : "Save to Favourites"}
            </button>
            {showOpenLink && (
              <Link
                href={`/recipes/${current.id}`}
                className="rounded-full border-[1.5px] border-[#70463F] bg-white px-4 py-2.5 text-sm font-semibold text-[#70463F] hover:bg-[#FFF5E9]"
              >
                Open recipe
              </Link>
            )}
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/25 p-3 text-xs font-medium text-[#70463F]">
            {error}
          </p>
        )}

        <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="journal-inset rounded-2xl px-4 py-3">
            <dt className="text-xs font-medium text-[#70463F]/75">Prep time</dt>
            <dd className="mt-0.5 font-display text-lg font-bold text-[#70463F]">
              {current.prep_time_minutes} mins
            </dd>
          </div>
          <div className="journal-inset rounded-2xl px-4 py-3">
            <dt className="text-xs font-medium text-[#70463F]/75">Cook time</dt>
            <dd className="mt-0.5 font-display text-lg font-bold text-[#70463F]">
              {current.cook_time_minutes} mins
            </dd>
          </div>
          <div className="journal-inset rounded-2xl px-4 py-3">
            <dt className="text-xs font-medium text-[#70463F]/75">Difficulty</dt>
            <dd className="mt-0.5 font-display text-lg font-bold capitalize text-[#70463F]">
              {current.difficulty}
            </dd>
          </div>
          <div className="journal-inset rounded-2xl px-4 py-3">
            <dt className="text-xs font-medium text-[#70463F]/75">Servings</dt>
            <dd className="mt-0.5 font-display text-lg font-bold text-[#70463F]">
              {current.servings} servings
            </dd>
          </div>
        </dl>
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
                <dl className="grid grid-cols-2 gap-2.5">
                  <div className="journal-inset flex items-center justify-between rounded-full px-4 py-2">
                    <dt className="text-xs font-medium text-[#70463F]/80">
                      Calories
                    </dt>
                    <dd className="font-display text-sm font-bold text-[#70463F]">
                      {Math.round(nutrition.calories_kcal)} kcal
                    </dd>
                  </div>
                  <div className="journal-inset flex items-center justify-between rounded-full px-4 py-2">
                    <dt className="text-xs font-medium text-[#70463F]/80">
                      Protein
                    </dt>
                    <dd className="font-display text-sm font-bold text-[#70463F]">
                      {nutrition.protein_g} g
                    </dd>
                  </div>
                  <div className="journal-inset flex items-center justify-between rounded-full px-4 py-2">
                    <dt className="text-xs font-medium text-[#70463F]/80">
                      Carbs
                    </dt>
                    <dd className="font-display text-sm font-bold text-[#70463F]">
                      {nutrition.carbs_g} g
                    </dd>
                  </div>
                  <div className="journal-inset flex items-center justify-between rounded-full px-4 py-2">
                    <dt className="text-xs font-medium text-[#70463F]/80">
                      Fat
                    </dt>
                    <dd className="font-display text-sm font-bold text-[#70463F]">
                      {nutrition.fat_g} g
                    </dd>
                  </div>
                  <div className="journal-inset col-span-2 flex items-center justify-between rounded-full px-4 py-2">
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
