import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  BackendApiError,
  fetchMe,
  isTransientBackendError,
  type MeResponse,
} from "@/lib/api/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AuthenticatedMeResult {
  me: MeResponse | null;
  backendError: string | null;
  backendErrorStatus: number | null;
  isTransientBackendError: boolean;
  userEmail: string | null;
  accessToken: string | null;
}

function formatBackendFetchError(err: unknown): string {
  if (!(err instanceof Error)) {
    return "Unable to load profile from FastAPI backend.";
  }

  const cause = err.cause as
    | {
        code?: string;
        address?: string;
        port?: number;
        message?: string;
        errors?: Array<{ code?: string; address?: string; port?: number }>;
      }
    | undefined;

  if (cause?.code) {
    const endpoint =
      cause.address && cause.port ? ` ${cause.address}:${cause.port}` : "";
    return `${err.message} (${cause.code}${endpoint})`;
  }

  if (Array.isArray(cause?.errors) && cause.errors.length > 0) {
    const details = cause.errors
      .map((item) =>
        item.code
          ? `${item.code}${item.address && item.port ? ` ${item.address}:${item.port}` : ""}`
          : null
      )
      .filter(Boolean)
      .join(", ");
    if (details) {
      return `${err.message} (${details})`;
    }
  }

  if (cause?.message) {
    return `${err.message} (${cause.message})`;
  }

  return err.message;
}

export async function requireAuthenticatedMe(): Promise<AuthenticatedMeResult> {
  await connection();

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    redirect("/login?config=missing");
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/login");
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    redirect("/login");
  }

  try {
    const me = await fetchMe(session.access_token);
    return {
      me,
      backendError: null,
      backendErrorStatus: null,
      isTransientBackendError: false,
      userEmail: user.email ?? null,
      accessToken: session.access_token,
    };
  } catch (err: unknown) {
    return {
      me: null,
      backendError: formatBackendFetchError(err),
      backendErrorStatus: err instanceof BackendApiError ? err.status : null,
      isTransientBackendError: isTransientBackendError(err),
      userEmail: user.email ?? null,
      accessToken: session.access_token,
    };
  }
}
