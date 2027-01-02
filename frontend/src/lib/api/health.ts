import { apiRequest } from "@/lib/api/client";

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  integrations_configured: Record<string, boolean>;
}

export function fetchBackendHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>("/api/v1/health", {
    method: "GET",
  });
}
