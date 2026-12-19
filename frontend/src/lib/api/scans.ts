import { getApiBaseUrl } from "@/lib/env";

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

export async function uploadIngredientPhoto(
  accessToken: string,
  file: File
): Promise<ScanData> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${getApiBaseUrl()}/api/v1/scans`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: formData,
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as ScanData;
}

export async function createManualScan(
  accessToken: string,
  ingredients: IngredientItem[]
): Promise<ScanData> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/scans/manual`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ ingredients }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as ScanData;
}

export async function fetchRecentScans(accessToken: string): Promise<ScanData[]> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/scans?limit=10`, {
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

  const body = (await response.json()) as { scans?: unknown };
  if (!Array.isArray(body?.scans)) {
    return [];
  }
  return body.scans as ScanData[];
}

export async function fetchScan(
  accessToken: string,
  scanId: string
): Promise<ScanData> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/scans/${scanId}`, {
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

  return (await response.json()) as ScanData;
}

export async function confirmScanIngredients(
  accessToken: string,
  scanId: string,
  ingredients: IngredientItem[]
): Promise<ScanData> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/scans/${scanId}/ingredients`,
    {
      method: "PATCH",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ ingredients }),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as ScanData;
}
