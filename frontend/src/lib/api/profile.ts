import {
  apiRequest,
  BackendApiError,
  isTransientBackendError,
  type ApiRetryOptions,
} from "@/lib/api/client";
import { getApiBaseUrl } from "@/lib/env";

export { BackendApiError, isTransientBackendError, type ApiRetryOptions };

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

const inFlightMeRequests = new Map<string, Promise<MeResponse>>();

export function fetchMe(
  accessToken: string,
  retryOptions?: ApiRetryOptions
): Promise<MeResponse> {
  // Custom retry/fetch overrides (e.g. unit tests) bypass shared request deduplication.
  if (retryOptions) {
    return apiRequest<MeResponse>(
      "/api/v1/me",
      { method: "GET", accessToken },
      retryOptions
    );
  }

  const dedupeKey = `${getApiBaseUrl()}::${accessToken}`;
  const existing = inFlightMeRequests.get(dedupeKey);
  if (existing) {
    return existing;
  }

  const requestPromise = apiRequest<MeResponse>("/api/v1/me", {
    method: "GET",
    accessToken,
  }).finally(() => {
    inFlightMeRequests.delete(dedupeKey);
  });

  inFlightMeRequests.set(dedupeKey, requestPromise);
  return requestPromise;
}

export type OnboardingRecoveryOutcome =
  | { status: "unauthenticated" }
  | { status: "already_completed" }
  | { status: "ready"; me: MeResponse };

export async function attemptOnboardingRecovery(deps: {
  getAccessToken: () => Promise<string | null>;
  fetchProfile: (token: string) => Promise<MeResponse>;
  allowCompleted?: boolean;
}): Promise<OnboardingRecoveryOutcome> {
  const accessToken = await deps.getAccessToken();
  if (!accessToken) {
    return { status: "unauthenticated" };
  }

  const freshMe = await deps.fetchProfile(accessToken);
  if (freshMe.profile.onboarding_completed && !deps.allowCompleted) {
    return { status: "already_completed" };
  }

  return { status: "ready", me: freshMe };
}

export function completeOnboarding(
  accessToken: string,
  payload: OnboardingPayload
): Promise<MeResponse> {
  return apiRequest<MeResponse>("/api/v1/me/onboarding", {
    method: "PUT",
    accessToken,
    body: JSON.stringify(payload),
  });
}

export function updatePreferences(
  accessToken: string,
  payload: UpdatePreferencesPayload
): Promise<MeResponse> {
  return apiRequest<MeResponse>("/api/v1/me/preferences", {
    method: "PUT",
    accessToken,
    body: JSON.stringify(payload),
  });
}
