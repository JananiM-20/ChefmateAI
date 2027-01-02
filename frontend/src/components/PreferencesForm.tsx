"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { ChefCapLogo } from "@/components/CheforaBrand";
import {
  completeOnboarding,
  updatePreferences,
  type MeResponse,
  type SkillLevel,
} from "@/lib/api/profile";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const DIETARY_OPTIONS = [
  "Vegetarian",
  "Vegan",
  "Gluten-Free",
  "Dairy-Free",
  "High-Protein",
  "Low-Carb",
  "Halal",
  "Kosher",
] as const;

const ALLERGY_OPTIONS = [
  "Peanuts",
  "Tree Nuts",
  "Dairy",
  "Eggs",
  "Soy",
  "Wheat",
  "Shellfish",
  "Fish",
  "Sesame",
] as const;

const CUISINE_OPTIONS = [
  "Indian",
  "Italian",
  "Mexican",
  "Mediterranean",
  "Chinese",
  "Japanese",
  "Thai",
  "American",
] as const;

interface PreferencesFormProps {
  mode: "onboarding" | "settings";
  initialData: MeResponse;
}

function toggleItem(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

function parseCommaList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function PreferencesForm({ mode, initialData }: PreferencesFormProps) {
  const router = useRouter();

  const knownAllergies = new Set<string>(ALLERGY_OPTIONS);
  const initialCustomAllergies = initialData.preferences.allergies.filter(
    (a) => !knownAllergies.has(a)
  );

  const [displayName, setDisplayName] = useState(
    initialData.profile.display_name ?? ""
  );
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>(
    initialData.preferences.dietary_preferences
  );
  const [selectedAllergies, setSelectedAllergies] = useState<string[]>(
    initialData.preferences.allergies.filter((a) => knownAllergies.has(a))
  );
  const [customAllergies, setCustomAllergies] = useState(
    initialCustomAllergies.join(", ")
  );
  const [skillLevel, setSkillLevel] = useState<SkillLevel>(
    initialData.preferences.cooking_preferences.skill_level
  );
  const [maxCookTime, setMaxCookTime] = useState<number>(
    initialData.preferences.cooking_preferences.max_cook_time_minutes
  );
  const [preferredCuisines, setPreferredCuisines] = useState<string[]>(
    initialData.preferences.cooking_preferences.preferred_cuisines
  );
  const [defaultServings, setDefaultServings] = useState<number>(
    initialData.preferences.default_servings
  );

  const submittingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || saving) {
      return;
    }

    submittingRef.current = true;
    setError(null);
    setSavedNotice(null);
    setSaving(true);
    let navigated = false;

    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        setError("Your session expired. Please log in again.");
        navigated = true;
        router.push("/login");
        return;
      }

      const combinedAllergies = [
        ...selectedAllergies,
        ...parseCommaList(customAllergies),
      ];

      const basePayload = {
        dietary_preferences: dietaryPreferences,
        allergies: combinedAllergies,
        default_servings: defaultServings,
        cooking_preferences: {
          skill_level: skillLevel,
          max_cook_time_minutes: maxCookTime,
          preferred_cuisines: preferredCuisines,
        },
      };

      if (mode === "onboarding") {
        const trimmedName = displayName.trim();
        if (!trimmedName) {
          setError("Please enter a display name.");
          return;
        }
        await completeOnboarding(session.access_token, {
          ...basePayload,
          display_name: trimmedName,
        });
        navigated = true;
        router.push("/dashboard");
        router.refresh();
        return;
      }

      await updatePreferences(session.access_token, basePayload);
      setSavedNotice("Kitchen preferences saved.");
      router.refresh();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to save preferences."
      );
    } finally {
      if (!navigated) {
        submittingRef.current = false;
        setSaving(false);
      }
    }
  }

  const kitchenTitle = displayName.trim()
    ? `${displayName.trim()}'s Kitchen`
    : "Your Kitchen";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-[#D98289]/25 p-3.5 text-sm font-medium text-[#70463F]">
          {error}
        </p>
      )}
      {savedNotice && (
        <p className="rounded-2xl border-[1.5px] border-[#70463F] bg-white p-3.5 text-sm font-semibold text-[#70463F]">
          &#10003; {savedNotice}
        </p>
      )}

      {/* Kitchen Header Card */}
      <div className="journal-card rounded-3xl p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="inline-flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-[#70463F] bg-[#D98289]/30">
              <ChefCapLogo className="h-10 w-10" />
            </span>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-2xl font-bold text-[#70463F]">
                  {kitchenTitle}
                </h2>
                <span className="rounded-full border border-[#70463F]/30 bg-[#FFF5E9] px-3 py-0.5 text-xs font-semibold capitalize text-[#70463F]">
                  {skillLevel} cook
                </span>
              </div>
              <p className="text-sm text-[#70463F]/80">
                Chefora tailors every recipe suggestion, ingredient swap, and
                portion size to match your preferences below.
              </p>
            </div>
          </div>

          {mode === "onboarding" && (
            <div className="w-full space-y-1 sm:max-w-xs">
              <label
                htmlFor="displayName"
                className="block text-xs font-semibold uppercase tracking-wider text-[#70463F]"
              >
                Display name
              </label>
              <input
                id="displayName"
                type="text"
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="min-h-[44px] w-full rounded-2xl border-[1.5px] border-[#70463F] bg-white px-4 py-2 text-sm text-[#70463F] focus:border-[#D98289] focus:outline-none"
                placeholder="How should Chefora address you?"
              />
            </div>
          )}
        </div>
      </div>

      {/* 2x2 Preferences Grid */}
      <div className="grid gap-5 md:grid-cols-2">
        {/* Dietary preferences */}
        <fieldset className="journal-card space-y-4 rounded-3xl p-6">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#70463F] bg-[#70463F] text-sm text-white">
              &#127807;
            </span>
            <div>
              <legend className="font-display text-lg font-bold text-[#70463F]">
                Dietary preferences
              </legend>
              <p className="text-xs text-[#70463F]/75">
                Select any eating styles you follow.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {DIETARY_OPTIONS.map((option) => {
              const checked = dietaryPreferences.includes(option);
              return (
                <label
                  key={option}
                  className={`inline-flex min-h-[40px] cursor-pointer items-center rounded-full border-[1.5px] px-4 py-1.5 text-sm font-medium transition-colors focus-within:outline-2 focus-within:outline-[#70463F] focus-within:outline-offset-2 ${
                    checked
                      ? "border-[#70463F] bg-[#D98289] font-semibold text-[#70463F]"
                      : "border-[#70463F]/50 bg-[#FFF5E9]/70 text-[#70463F] hover:border-[#70463F] hover:bg-white"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={() =>
                      setDietaryPreferences((prev) => toggleItem(prev, option))
                    }
                  />
                  {option}
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Allergies to avoid */}
        <fieldset className="journal-card space-y-4 rounded-3xl p-6">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#70463F] bg-[#D98289] text-sm font-bold text-[#70463F]">
              !
            </span>
            <div>
              <legend className="font-display text-lg font-bold text-[#70463F]">
                Allergies to avoid
              </legend>
              <p className="text-xs text-[#70463F]/75">
                Chefora strictly blocks these ingredients and derivatives.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {ALLERGY_OPTIONS.map((allergy) => {
              const checked = selectedAllergies.includes(allergy);
              return (
                <label
                  key={allergy}
                  className={`inline-flex min-h-[40px] cursor-pointer items-center rounded-full border-[1.5px] px-4 py-1.5 text-sm font-medium transition-colors focus-within:outline-2 focus-within:outline-[#70463F] focus-within:outline-offset-2 ${
                    checked
                      ? "border-[#70463F] bg-[#D98289] font-semibold text-[#70463F]"
                      : "border-[#70463F]/50 bg-[#FFF5E9]/70 text-[#70463F] hover:border-[#70463F] hover:bg-white"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={() =>
                      setSelectedAllergies((prev) => toggleItem(prev, allergy))
                    }
                  />
                  {allergy}
                </label>
              );
            })}
          </div>

          <div className="pt-1">
            <label
              htmlFor="customAllergies"
              className="block text-xs font-semibold text-[#70463F]/80"
            >
              Other allergies or exclusions (comma-separated)
            </label>
            <input
              id="customAllergies"
              type="text"
              value={customAllergies}
              onChange={(e) => setCustomAllergies(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-2xl border-[1.5px] border-[#70463F]/50 bg-white px-3.5 py-2 text-sm text-[#70463F] focus:border-[#D98289] focus:outline-none"
              placeholder="e.g. Mustard, Lupin"
            />
          </div>
        </fieldset>

        {/* Preferred cuisines */}
        <fieldset className="journal-card space-y-4 rounded-3xl p-6">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#70463F] bg-[#FFF5E9] text-sm font-bold text-[#70463F]">
              &#127869;
            </span>
            <div>
              <legend className="font-display text-lg font-bold text-[#70463F]">
                Preferred cuisines
              </legend>
              <p className="text-xs text-[#70463F]/75">
                Used to rank CulinaryDB inspirations and tailor flavours.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {CUISINE_OPTIONS.map((cuisine) => {
              const checked = preferredCuisines.includes(cuisine);
              return (
                <label
                  key={cuisine}
                  className={`inline-flex min-h-[40px] cursor-pointer items-center rounded-full border-[1.5px] px-4 py-1.5 text-sm font-medium transition-colors focus-within:outline-2 focus-within:outline-[#70463F] focus-within:outline-offset-2 ${
                    checked
                      ? "border-[#70463F] bg-[#D98289] font-semibold text-[#70463F]"
                      : "border-[#70463F]/50 bg-[#FFF5E9]/70 text-[#70463F] hover:border-[#70463F] hover:bg-white"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={() =>
                      setPreferredCuisines((prev) => toggleItem(prev, cuisine))
                    }
                  />
                  {cuisine}
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Kitchen defaults */}
        <div className="journal-card space-y-4 rounded-3xl p-6">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#70463F] bg-[#D98289] text-sm font-bold text-[#70463F]">
              &#9201;
            </span>
            <div>
              <h3 className="font-display text-lg font-bold text-[#70463F]">
                Kitchen defaults
              </h3>
              <p className="text-xs text-[#70463F]/75">
                Your typical skill comfort, time budget, and servings.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="space-y-1">
              <label
                htmlFor="skillLevel"
                className="block text-xs font-semibold text-[#70463F]/80"
              >
                Cooking skill level
              </label>
              <select
                id="skillLevel"
                value={skillLevel}
                onChange={(e) => setSkillLevel(e.target.value as SkillLevel)}
                className="min-h-[44px] w-full rounded-2xl border-[1.5px] border-[#70463F]/60 bg-white px-3.5 py-2.5 text-sm text-[#70463F] focus:border-[#D98289] focus:outline-none"
              >
                <option value="beginner">Beginner — Simple everyday steps</option>
                <option value="intermediate">
                  Intermediate — Comfortable with techniques
                </option>
                <option value="advanced">
                  Advanced — Ready for complex recipes
                </option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="maxCookTime"
                  className="block text-xs font-semibold text-[#70463F]/80"
                >
                  Max cooking time
                </label>
                <select
                  id="maxCookTime"
                  value={maxCookTime}
                  onChange={(e) => setMaxCookTime(Number(e.target.value))}
                  className="min-h-[44px] w-full rounded-2xl border-[1.5px] border-[#70463F]/60 bg-white px-3.5 py-2.5 text-sm text-[#70463F] focus:border-[#D98289] focus:outline-none"
                >
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes</option>
                  <option value={45}>45 minutes</option>
                  <option value={60}>60 minutes</option>
                  <option value={90}>90 minutes</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="defaultServings"
                  className="block text-xs font-semibold text-[#70463F]/80"
                >
                  Default servings
                </label>
                <div className="flex items-center justify-between rounded-2xl border-[1.5px] border-[#70463F]/60 bg-white px-2 py-1">
                  <button
                    type="button"
                    aria-label="Decrease servings"
                    onClick={() =>
                      setDefaultServings((prev) => Math.max(1, prev - 1))
                    }
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-base font-bold text-[#70463F] hover:bg-[#FFF5E9]"
                  >
                    &minus;
                  </button>
                  <input
                    id="defaultServings"
                    type="number"
                    min={1}
                    max={20}
                    value={defaultServings}
                    onChange={(e) =>
                      setDefaultServings(
                        Math.max(1, Math.min(20, Number(e.target.value) || 1))
                      )
                    }
                    className="w-14 border-none bg-transparent text-center text-sm font-bold text-[#70463F] focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Increase servings"
                    onClick={() =>
                      setDefaultServings((prev) => Math.min(20, prev + 1))
                    }
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-base font-bold text-[#70463F] hover:bg-[#FFF5E9]"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="stitch-btn-primary min-h-[44px] w-full rounded-full px-6 py-2.5 text-sm font-bold disabled:opacity-50 sm:w-auto"
        >
          {saving
            ? "Saving..."
            : mode === "onboarding"
              ? "Save & open kitchen"
              : "Save kitchen preferences"}
        </button>
      </div>
    </form>
  );
}
