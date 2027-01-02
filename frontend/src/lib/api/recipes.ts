import { apiRequest } from "@/lib/api/client";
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

export async function generateRecipes(
  accessToken: string,
  payload: { scan_id?: string | null; ingredients?: IngredientItem[] }
): Promise<RecipeData[]> {
  const data = await apiRequest<{ recipes?: unknown }>(
    "/api/v1/recipes/generate",
    {
      method: "POST",
      accessToken,
      body: JSON.stringify(payload),
    },
    { attemptTimeoutMs: 45000, maxTotalTimeoutMs: 45000 }
  );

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
  const body = await apiRequest<{ recipes?: unknown }>(
    `/api/v1/recipes${query}`,
    {
      method: "GET",
      accessToken,
    }
  );

  if (!Array.isArray(body?.recipes)) {
    throw new Error("Unexpected response format from recipe list API.");
  }
  return body.recipes as RecipeData[];
}

export function fetchRecipe(
  accessToken: string,
  recipeId: string
): Promise<RecipeData> {
  return apiRequest<RecipeData>(`/api/v1/recipes/${recipeId}`, {
    method: "GET",
    accessToken,
  });
}

export function toggleRecipeFavorite(
  accessToken: string,
  recipeId: string,
  isFavorite: boolean
): Promise<RecipeData> {
  return apiRequest<RecipeData>(`/api/v1/recipes/${recipeId}/favorite`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify({ is_favorite: isFavorite }),
  });
}
