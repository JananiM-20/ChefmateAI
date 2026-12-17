import { env } from "@/lib/env";

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  integrations_configured: {
    supabase: boolean;
    gemini: boolean;
    qdrant: boolean;
    usda_fdc: boolean;
  };
}

export async function fetchBackendHealth(): Promise<HealthResponse> {
  const response = await fetch(`${env.apiBaseUrl}/api/v1/health`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Health check failed with status ${response.status}`);
  }

  return (await response.json()) as HealthResponse;
}
