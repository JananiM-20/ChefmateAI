import { getApiBaseUrl } from "@/lib/env";
import type { IngredientItem } from "@/lib/api/scans";

export interface RecipeIngredientItem {
  name: string;
  quantity: number | string | null;
  unit: string | null;
  notes: string | null;
}

export interface RecipeSubstitutionItem {
  original_ingredient: string;
  substitute_with: string;
  notes: string | null;
}

export interface NutritionPerServing {
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

export interface RecipeData {
  id: string;
  user_id: string;
  scan_id: string | null;
  title: string;
  description: string | null;
  servings: number;
  prep_time_minutes: number;
  cook_time_minutes: number;
  difficulty: "easy" | "medium" | "hard";
  ingredients: RecipeIngredientItem[];
  instructions: string[];
  missing_ingredients: string[];
  substitutions: RecipeSubstitutionItem[];
  nutrition_per_serving: NutritionPerServing | null;
  nutrition_reliability: "high" | "partial" | "unavailable";
  nutrition_coverage_ratio: number | null;
  rag_source_ids?: Array<number | string>;
  image_url?: string | null;
  is_favorite: boolean;
  favorited_at: string | null;
  created_at: string;
  updated_at: string;
}

interface BackendErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as BackendErrorBody;
    if (body.error?.message) {
      return body.error.message;
    }
  } catch {
    // Fallback to HTTP status message
  }
  return `Request failed (${response.status})`;
}

export async function generateRecipes(
  accessToken: string,
  payload: { scan_id?: string | null; ingredients?: IngredientItem[] }
): Promise<RecipeData[]> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/recipes/generate`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  const data = (await response.json()) as { recipes?: unknown };
  if (!Array.isArray(data?.recipes) || data.recipes.length === 0) {
    throw new Error(
      "Unexpected response format from recipe generation API. Ensure the backend server is up to date."
    );
  }
  return data.recipes as RecipeData[];
}

export async function fetchRecipes(
  accessToken: string,
  favoritesOnly = false
): Promise<RecipeData[]> {
  const query = favoritesOnly ? "?favorites_only=true" : "";
  const response = await fetch(`${getApiBaseUrl()}/api/v1/recipes${query}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  const body = (await response.json()) as { recipes?: unknown };
  if (!Array.isArray(body?.recipes)) {
    throw new Error("Unexpected response format from recipe list API.");
  }
  return body.recipes as RecipeData[];
}

export async function fetchRecipe(
  accessToken: string,
  recipeId: string
): Promise<RecipeData> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/recipes/${recipeId}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as RecipeData;
}

export async function toggleRecipeFavorite(
  accessToken: string,
  recipeId: string,
  isFavorite: boolean
): Promise<RecipeData> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/recipes/${recipeId}/favorite`,
    {
      method: "PATCH",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ is_favorite: isFavorite }),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as RecipeData;
}
