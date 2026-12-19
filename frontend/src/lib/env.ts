export const env = {
  apiBaseUrl:
    process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "") ||
    "http://localhost:8000",
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "",
  googleOAuthEnabled: process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === "true",
} as const;

export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    return env.apiBaseUrl;
  }

  const internalUrl = process.env.API_INTERNAL_BASE_URL?.trim().replace(
    /\/+$/,
    ""
  );
  if (internalUrl) {
    return internalUrl;
  }

  // On Windows Node.js, localhost can resolve to IPv6 ::1 while uvicorn binds 127.0.0.1.
  return env.apiBaseUrl.replace(
    /^http:\/\/localhost(?=(:\d+)?(\/|$))/i,
    "http://127.0.0.1"
  );
}

export function isSupabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}
