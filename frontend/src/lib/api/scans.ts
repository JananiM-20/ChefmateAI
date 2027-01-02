import { apiRequest } from "@/lib/api/client";

export interface IngredientItem {
  name: string;
  quantity: number | null;
  unit: string | null;
  confidence?: number | null;
}

export interface ScanData {
  id: string;
  user_id: string;
  image_storage_path: string | null;
  image_preview_url: string | null;
  detected_ingredients: IngredientItem[];
  confirmed_ingredients: IngredientItem[] | null;
  status: "uploaded" | "detected" | "confirmed" | "failed";
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export function uploadIngredientPhoto(
  accessToken: string,
  file: File
): Promise<ScanData> {
  const formData = new FormData();
  formData.append("file", file);

  return apiRequest<ScanData>(
    "/api/v1/scans",
    {
      method: "POST",
      accessToken,
      body: formData,
    },
    { attemptTimeoutMs: 30000, maxTotalTimeoutMs: 30000 }
  );
}

export function createManualScan(
  accessToken: string,
  ingredients: IngredientItem[]
): Promise<ScanData> {
  return apiRequest<ScanData>("/api/v1/scans/manual", {
    method: "POST",
    accessToken,
    body: JSON.stringify({ ingredients }),
  });
}

export async function fetchRecentScans(
  accessToken: string
): Promise<ScanData[]> {
  const body = await apiRequest<{ scans?: unknown }>("/api/v1/scans?limit=10", {
    method: "GET",
    accessToken,
  });

  if (!Array.isArray(body?.scans)) {
    return [];
  }
  return body.scans as ScanData[];
}

export function fetchScan(
  accessToken: string,
  scanId: string
): Promise<ScanData> {
  return apiRequest<ScanData>(`/api/v1/scans/${scanId}`, {
    method: "GET",
    accessToken,
  });
}

export function confirmScanIngredients(
  accessToken: string,
  scanId: string,
  ingredients: IngredientItem[]
): Promise<ScanData> {
  return apiRequest<ScanData>(`/api/v1/scans/${scanId}/ingredients`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify({ ingredients }),
  });
}
