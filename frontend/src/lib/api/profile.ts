import { getApiBaseUrl } from "@/lib/env";

export type SkillLevel = "beginner" | "intermediate" | "advanced";

export interface CookingPreferences {
  skill_level: SkillLevel;
  max_cook_time_minutes: number;
  preferred_cuisines: string[];
}

export interface ProfileData {
  id: string;
  email: string | null;
  display_name: string | null;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserPreferencesData {
  user_id: string;
  dietary_preferences: string[];
  allergies: string[];
  cooking_preferences: CookingPreferences;
  default_servings: number;
  created_at: string;
  updated_at: string;
}

export interface MeResponse {
  profile: ProfileData;
  preferences: UserPreferencesData;
}

export interface UpdatePreferencesPayload {
  dietary_preferences: string[];
  allergies: string[];
  cooking_preferences: CookingPreferences;
  default_servings: number;
}

export interface OnboardingPayload extends UpdatePreferencesPayload {
  display_name: string;
}

interface BackendErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
}

async function apiRequest<T>(
  path: string,
  accessToken: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      ...(options?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errBody = (await response.json()) as BackendErrorBody;
      if (errBody.error?.message) {
        message = errBody.error.message;
      }
    } catch {
      // Fall back to status-based message
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export function fetchMe(accessToken: string): Promise<MeResponse> {
  return apiRequest<MeResponse>("/api/v1/me", accessToken, { method: "GET" });
}

export function completeOnboarding(
  accessToken: string,
  payload: OnboardingPayload
): Promise<MeResponse> {
  return apiRequest<MeResponse>("/api/v1/me/onboarding", accessToken, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function updatePreferences(
  accessToken: string,
  payload: UpdatePreferencesPayload
): Promise<MeResponse> {
  return apiRequest<MeResponse>("/api/v1/me/preferences", accessToken, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}
