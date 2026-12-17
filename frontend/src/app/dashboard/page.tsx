import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LogoutButton } from "@/components/LogoutButton";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

async function DashboardContent() {
  const { me, backendError, userEmail } = await requireAuthenticatedMe();

  if (me && !me.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Chefora
          </p>
          <h1 className="text-2xl font-semibold">
            Welcome{me?.profile.display_name ? `, ${me.profile.display_name}` : ""}
          </h1>
          <p className="text-sm text-zinc-600">
            Signed in as {me?.profile.email ?? userEmail ?? "authenticated user"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/settings"
            className="rounded border border-zinc-300 px-3 py-1.5 text-sm font-medium"
          >
            Edit preferences
          </Link>
          <LogoutButton />
        </div>
      </header>

      {backendError && (
        <p className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          Could not load profile from FastAPI backend: {backendError}
        </p>
      )}

      {me && (
        <section className="space-y-3 rounded border border-zinc-300 p-5 text-sm">
          <h2 className="font-semibold">Saved Preferences</h2>
          <dl className="grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-zinc-500">Dietary preferences</dt>
              <dd>
                {me.preferences.dietary_preferences.length > 0
                  ? me.preferences.dietary_preferences.join(", ")
                  : "None selected"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Allergies &amp; exclusions</dt>
              <dd>
                {me.preferences.allergies.length > 0
                  ? me.preferences.allergies.join(", ")
                  : "None"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Cooking skill</dt>
              <dd className="capitalize">
                {me.preferences.cooking_preferences.skill_level}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Max cook time &amp; servings</dt>
              <dd>
                {me.preferences.cooking_preferences.max_cook_time_minutes} mins ·{" "}
                {me.preferences.default_servings} servings
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-zinc-500">Preferred cuisines</dt>
              <dd>
                {me.preferences.cooking_preferences.preferred_cuisines.length > 0
                  ? me.preferences.cooking_preferences.preferred_cuisines.join(", ")
                  : "Any"}
              </dd>
            </div>
          </dl>
        </section>
      )}

      <section className="rounded border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-600">
        Phase 1 complete: authentication, session persistence, and user
        preferences are active. Ingredient photo recognition and recipe
        generation will be added in Phases 2–4.
      </section>
    </>
  );
}

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-12">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading dashboard...</p>}>
        <DashboardContent />
      </Suspense>
    </main>
  );
}
