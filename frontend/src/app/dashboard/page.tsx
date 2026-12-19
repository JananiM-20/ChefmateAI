import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

async function DashboardContent() {
  const { me, backendError, userEmail } = await requireAuthenticatedMe();

  if (me && !me.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  return (
    <>
      <AppNav active="dashboard" />

      <header className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
          Chefora
        </p>
        <h1 className="text-2xl font-semibold">
          Welcome{me?.profile.display_name ? `, ${me.profile.display_name}` : ""}
        </h1>
        <p className="text-sm text-zinc-600">
          Signed in as {me?.profile.email ?? userEmail ?? "authenticated user"}
        </p>
      </header>

      {backendError && (
        <p className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          Could not load profile from FastAPI backend: {backendError}
        </p>
      )}

      {me && (
        <section className="space-y-3 rounded-lg border border-[#E7DFD3] bg-white p-5 text-sm shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">1. My Food Profile</h2>
            <Link
              href="/settings"
              className="rounded border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-1 text-xs font-medium text-[#1F1D1A] hover:border-[#C2592B]"
            >
              Edit profile
            </Link>
          </div>
          <dl className="grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[#5C554C]">Dietary preferences</dt>
              <dd>
                {me.preferences.dietary_preferences.length > 0
                  ? me.preferences.dietary_preferences.join(", ")
                  : "None selected"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5C554C]">Allergies &amp; exclusions</dt>
              <dd>
                {me.preferences.allergies.length > 0
                  ? me.preferences.allergies.join(", ")
                  : "None"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5C554C]">Cooking skill</dt>
              <dd className="capitalize">
                {me.preferences.cooking_preferences.skill_level}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5C554C]">Max cook time &amp; servings</dt>
              <dd>
                {me.preferences.cooking_preferences.max_cook_time_minutes} mins ·{" "}
                {me.preferences.default_servings} servings
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-[#5C554C]">Preferred cuisines</dt>
              <dd>
                {me.preferences.cooking_preferences.preferred_cuisines.length > 0
                  ? me.preferences.cooking_preferences.preferred_cuisines.join(", ")
                  : "Any"}
              </dd>
            </div>
          </dl>
        </section>
      )}

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E7DFD3] bg-white p-5 text-sm shadow-xs">
        <div className="space-y-1">
          <h2 className="font-semibold">2. Cook with Chefora</h2>
          <p className="text-[#5C554C]">
            Scan a kitchen photo or enter ingredients manually to generate a
            personalized recipe.
          </p>
        </div>
        <Link
          href="/scan"
          className="rounded bg-[#C2592B] px-4 py-2 text-sm font-medium text-white hover:bg-[#A6471E]"
        >
          Cook with Chefora
        </Link>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E7DFD3] bg-white p-5 text-sm shadow-xs">
        <div className="space-y-1">
          <h2 className="font-semibold">3. My Recipes</h2>
          <p className="text-[#5C554C]">
            Reopen previously generated recipes and manage your pinned favorites.
          </p>
        </div>
        <Link
          href="/recipes"
          className="rounded border border-[#E7DFD3] bg-[#FAF7F2] px-4 py-2 text-sm font-medium text-[#1F1D1A] hover:border-[#C2592B]"
        >
          View My Recipes
        </Link>
      </section>
    </>
  );
}

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading dashboard...</p>}>
        <DashboardContent />
      </Suspense>
    </main>
  );
}
