"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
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

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSavedNotice(null);
    setSaving(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        setError("Your session expired. Please log in again.");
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
        router.push("/dashboard");
        router.refresh();
        return;
      }

      await updatePreferences(session.access_token, basePayload);
      setSavedNotice("Preferences saved.");
      router.refresh();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to save preferences."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 rounded-lg border border-[#E7DFD3] bg-white p-6 text-[#1F1D1A] shadow-xs">
      {error && (
        <p className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {savedNotice && (
        <p className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
          {savedNotice}
        </p>
      )}

      {mode === "onboarding" && (
        <div className="space-y-1">
          <label htmlFor="displayName" className="block text-sm font-medium">
            Display name
          </label>
          <input
            id="displayName"
            type="text"
            required
            maxLength={80}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full rounded border border-zinc-300 px-3 py-2 text-sm"
            placeholder="How should Chefora address you?"
          />
        </div>
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Dietary preferences</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DIETARY_OPTIONS.map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={dietaryPreferences.includes(option)}
                onChange={() =>
                  setDietaryPreferences((prev) => toggleItem(prev, option))
                }
              />
              <span>{option}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Allergies &amp; exclusions</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ALLERGY_OPTIONS.map((allergy) => (
            <label key={allergy} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selectedAllergies.includes(allergy)}
                onChange={() =>
                  setSelectedAllergies((prev) => toggleItem(prev, allergy))
                }
              />
              <span>{allergy}</span>
            </label>
          ))}
        </div>
        <div className="pt-2">
          <label htmlFor="customAllergies" className="block text-xs text-zinc-600">
            Other allergies (comma-separated)
          </label>
          <input
            id="customAllergies"
            type="text"
            value={customAllergies}
            onChange={(e) => setCustomAllergies(e.target.value)}
            className="mt-1 w-full rounded border border-zinc-300 px-3 py-2 text-sm"
            placeholder="e.g. Mustard, Lupin"
          />
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor="skillLevel" className="block text-sm font-medium">
            Cooking skill
          </label>
          <select
            id="skillLevel"
            value={skillLevel}
            onChange={(e) => setSkillLevel(e.target.value as SkillLevel)}
            className="w-full rounded border border-zinc-300 px-3 py-2 text-sm"
          >
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="maxCookTime" className="block text-sm font-medium">
            Max cook time (mins)
          </label>
          <select
            id="maxCookTime"
            value={maxCookTime}
            onChange={(e) => setMaxCookTime(Number(e.target.value))}
            className="w-full rounded border border-zinc-300 px-3 py-2 text-sm"
          >
            <option value={15}>15 minutes</option>
            <option value={30}>30 minutes</option>
            <option value={45}>45 minutes</option>
            <option value={60}>60 minutes</option>
            <option value={90}>90 minutes</option>
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="defaultServings" className="block text-sm font-medium">
            Default servings
          </label>
          <input
            id="defaultServings"
            type="number"
            min={1}
            max={20}
            value={defaultServings}
            onChange={(e) =>
              setDefaultServings(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
            }
            className="w-full rounded border border-zinc-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Preferred cuisines</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CUISINE_OPTIONS.map((cuisine) => (
            <label key={cuisine} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={preferredCuisines.includes(cuisine)}
                onChange={() =>
                  setPreferredCuisines((prev) => toggleItem(prev, cuisine))
                }
              />
              <span>{cuisine}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={saving}
        className="rounded bg-[#C2592B] px-5 py-2 text-sm font-medium text-white hover:bg-[#A6471E] disabled:opacity-50"
      >
        {saving
          ? "Saving..."
          : mode === "onboarding"
            ? "Save & continue"
            : "Save preferences"}
      </button>
    </form>
  );
}
