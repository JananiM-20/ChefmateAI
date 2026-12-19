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

  const nutrition = current.nutrition_per_serving ?? null;
  const ingredients = current.ingredients ?? [];
  const instructions = current.instructions ?? [];
  const missingIngredients = current.missing_ingredients ?? [];
  const substitutions = current.substitutions ?? [];
  const coveragePct =
    current.nutrition_coverage_ratio != null
      ? Math.round(current.nutrition_coverage_ratio * 100)
      : null;

  return (
    <article className="space-y-5 rounded-lg border border-[#E7DFD3] bg-white p-6 text-sm text-[#1F1D1A] shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-xl font-semibold text-[#1F1D1A]">
            {current.title}
          </h3>
          {current.description && (
            <p className="text-[#5C554C]">{current.description}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleFavorite}
            disabled={toggling}
            className={
              current.is_favorite
                ? "rounded border border-[#C2592B] bg-[#C2592B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#A6471E] disabled:opacity-50"
                : "rounded border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1F1D1A] hover:border-[#C2592B] disabled:opacity-50"
            }
          >
            {toggling
              ? "Saving..."
              : current.is_favorite
                ? "Pinned in My Recipes"
                : "Pin to My Recipes"}
          </button>
          {showOpenLink && (
            <Link
              href={`/recipes/${current.id}`}
              className="rounded border border-[#E7DFD3] bg-white px-3 py-1.5 text-xs font-medium text-[#1F1D1A] hover:border-[#C2592B]"
            >
              Open recipe
            </Link>
          )}
        </div>
      </div>

      {error && (
        <p className="rounded border border-red-300 bg-red-50 p-2.5 text-xs text-red-800">
          {error}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3 rounded border border-[#E7DFD3] bg-[#FAF7F2] p-3 sm:grid-cols-4">
        <div>
          <dt className="text-xs text-[#5C554C]">Prep time</dt>
          <dd className="font-medium">{current.prep_time_minutes} mins</dd>
        </div>
        <div>
          <dt className="text-xs text-[#5C554C]">Cook time</dt>
          <dd className="font-medium">{current.cook_time_minutes} mins</dd>
        </div>
        <div>
          <dt className="text-xs text-[#5C554C]">Difficulty</dt>
          <dd className="font-medium capitalize">{current.difficulty}</dd>
        </div>
        <div>
          <dt className="text-xs text-[#5C554C]">Servings</dt>
          <dd className="font-medium">{current.servings}</dd>
        </div>
      </dl>

      <section className="space-y-2 rounded border border-[#E7DFD3] bg-[#FAF7F2] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-[#1F1D1A]">
            Estimated Nutrition (Per Serving)
          </h4>
          <span
            className={
              current.nutrition_reliability === "high"
                ? "rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900"
                : current.nutrition_reliability === "partial"
                  ? "rounded bg-[#FEF3C7] px-2 py-0.5 text-xs font-medium text-[#92400E]"
                  : "rounded bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-700"
            }
          >
            {current.nutrition_reliability === "high"
              ? `USDA Verified${coveragePct != null ? ` (${coveragePct}% matched)` : ""}`
              : current.nutrition_reliability === "partial"
                ? `Partial Estimate${coveragePct != null ? ` (${coveragePct}% matched)` : ""}`
                : "Unavailable"}
          </span>
        </div>

        {nutrition ? (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded border border-[#E7DFD3] bg-white p-2.5">
                <dt className="text-xs text-[#5C554C]">Calories</dt>
                <dd className="text-base font-semibold">
                  {Math.round(nutrition.calories_kcal)} kcal
                </dd>
              </div>
              <div className="rounded border border-[#E7DFD3] bg-white p-2.5">
                <dt className="text-xs text-[#5C554C]">Protein</dt>
                <dd className="text-base font-semibold">
                  {nutrition.protein_g} g
                </dd>
              </div>
              <div className="rounded border border-[#E7DFD3] bg-white p-2.5">
                <dt className="text-xs text-[#5C554C]">Carbs</dt>
                <dd className="text-base font-semibold">
                  {nutrition.carbs_g} g
                </dd>
              </div>
              <div className="rounded border border-[#E7DFD3] bg-white p-2.5">
                <dt className="text-xs text-[#5C554C]">Fat</dt>
                <dd className="text-base font-semibold">{nutrition.fat_g} g</dd>
              </div>
              <div className="rounded border border-[#E7DFD3] bg-white p-2.5">
                <dt className="text-xs text-[#5C554C]">Fibre</dt>
                <dd className="text-base font-semibold">
                  {nutrition.fiber_g} g
                </dd>
              </div>
            </dl>
            <p className="text-xs text-[#5C554C]">
              {current.nutrition_reliability === "high"
                ? "Calculated from USDA FoodData Central ingredient weights."
                : "Partial estimate: only ingredients with measurable weights and USDA matches are included."}
            </p>
          </>
        ) : (
          <p className="text-xs text-[#5C554C]">
            Nutritional data is unavailable for this recipe (ingredients lacked
            measurable weights or USDA lookup could not be retrieved).
          </p>
        )}
      </section>

      <div className="space-y-2">
        <h4 className="font-semibold">Ingredients</h4>
        <ul className="list-disc space-y-1 pl-5">
          {ingredients.map((item, idx) => {
            const qty =
              item.quantity !== null && item.quantity !== undefined
                ? String(item.quantity)
                : "";
            const amount = [qty, item.unit ?? ""].filter(Boolean).join(" ");
            return (
              <li key={`${idx}-${item.name}`}>
                {amount ? <span className="font-medium">{amount} </span> : null}
                <span>{item.name}</span>
                {item.notes ? (
                  <span className="text-[#5C554C]"> ({item.notes})</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="space-y-2">
        <h4 className="font-semibold">Step-by-step instructions</h4>
        <ol className="list-decimal space-y-2 pl-5">
          {instructions.map((step, idx) => (
            <li key={idx}>{step}</li>
          ))}
        </ol>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 rounded border border-[#E7DFD3] bg-[#FAF7F2] p-3">
          <h4 className="font-semibold">Missing ingredients</h4>
          {missingIngredients.length === 0 ? (
            <p className="text-xs text-[#5C554C]">
              None — you already have the ingredients for this recipe.
            </p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-xs">
              {missingIngredients.map((item, idx) => (
                <li key={`${idx}-${item}`}>{item}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2 rounded border border-[#E7DFD3] bg-[#FAF7F2] p-3">
          <h4 className="font-semibold">Substitutions</h4>
          {substitutions.length === 0 ? (
            <p className="text-xs text-[#5C554C]">
              No substitutions suggested.
            </p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {substitutions.map((sub, idx) => (
                <li key={`${idx}-${sub.original_ingredient}`}>
                  <span className="font-medium">{sub.original_ingredient}</span>{" "}
                  &rarr; <span>{sub.substitute_with}</span>
                  {sub.notes ? (
                    <span className="text-[#5C554C]"> ({sub.notes})</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </article>
  );
}
