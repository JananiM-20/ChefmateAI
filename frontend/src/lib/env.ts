const PRODUCTION_API_FALLBACK = "https://chefmateai-o6jb.onrender.com";
const DEVELOPMENT_API_FALLBACK = "http://localhost:8000";

function normalizeOriginUrl(raw?: string): string {
  return (raw ?? "").trim().replace(/\/+$/, "");
}

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url);
}

function resolveConfiguredApiBaseUrl(): string {
  const fromPrimary = normalizeOriginUrl(process.env.NEXT_PUBLIC_API_BASE_URL);
  const fromAlias = normalizeOriginUrl(process.env.NEXT_PUBLIC_API_URL);
  const configured = fromPrimary || fromAlias;

  const isBrowser = typeof window !== "undefined";
  const isBrowserLocalhost =
    isBrowser &&
    (window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1");

  if (configured) {
    // Prevent production server-side requests or non-localhost browser sessions
    // from accidentally calling localhost.
    if (
      process.env.NODE_ENV === "production" &&
      !isBrowserLocalhost &&
      isLocalhostUrl(configured)
    ) {
      return PRODUCTION_API_FALLBACK;
    }
    return configured;
  }

  return process.env.NODE_ENV === "production"
    ? PRODUCTION_API_FALLBACK
    : DEVELOPMENT_API_FALLBACK;
}

export const env = {
  get apiBaseUrl(): string {
    return resolveConfiguredApiBaseUrl();
  },
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "",
  googleOAuthEnabled: process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === "true",
};

export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    return resolveConfiguredApiBaseUrl();
  }

  const internalUrl = normalizeOriginUrl(process.env.API_INTERNAL_BASE_URL);
  if (internalUrl) {
    if (process.env.NODE_ENV === "production" && isLocalhostUrl(internalUrl)) {
      return resolveConfiguredApiBaseUrl();
    }
    return internalUrl;
  }

  const resolved = resolveConfiguredApiBaseUrl();
  // On Windows Node.js, localhost can resolve to IPv6 ::1 while uvicorn binds 127.0.0.1.
  return resolved.replace(
    /^http:\/\/localhost(?=(:\d+)?(\/|$))/i,
    "http://127.0.0.1"
  );
}

export function isSupabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}
