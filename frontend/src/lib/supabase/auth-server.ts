import { redirect } from "next/navigation";
import { fetchMe, type MeResponse } from "@/lib/api/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AuthenticatedMeResult {
  me: MeResponse | null;
  backendError: string | null;
  userEmail: string | null;
}

export async function requireAuthenticatedMe(): Promise<AuthenticatedMeResult> {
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
      userEmail: user.email ?? null,
    };
  } catch (err: unknown) {
    return {
      me: null,
      backendError:
        err instanceof Error
          ? err.message
          : "Unable to load profile from FastAPI backend.",
      userEmail: user.email ?? null,
    };
  }
}
