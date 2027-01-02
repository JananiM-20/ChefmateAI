import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppNav } from "@/components/AppNav";
import {
  BrushUnderline,
  CheforaFooter,
  SparkleDoodle,
  StrawberryDoodle,
  WavyDivider,
} from "@/components/CheforaBrand";
import { DashboardQuickCheck } from "@/components/DashboardQuickCheck";
import { DashboardRecipeShowcase } from "@/components/DashboardRecipeShowcase";
import { KitchenWakeupBanner } from "@/components/KitchenWakeupBanner";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { fetchRecipes, type RecipeData } from "@/lib/api/recipes";
import { requireAuthenticatedMe } from "@/lib/supabase/auth-server";

const RIBBON_ITEMS = [
  "YOUR FRIDGE",
  "AI RECIPE MAGIC",
  "WARM HOME COOKING",
  "ZERO FOOD WASTE",
  "PERSONAL COOKBOOK",
];

async function DashboardContent() {
  const { me, backendError, isTransientBackendError, userEmail, accessToken } =
    await requireAuthenticatedMe();

  if (me && !me.profile.onboarding_completed) {
    redirect("/onboarding");
  }

  let recipes: RecipeData[] = [];
  if (accessToken && !backendError) {
    try {
      recipes = await fetchRecipes(accessToken, false);
    } catch {
      // Non-fatal: dashboard still loads with user profile and starter flows
      recipes = [];
    }
  }

  const displayName =
    me?.profile.display_name?.trim() ||
    userEmail?.split("@")[0] ||
    "Chef";
  const savedCount = recipes.length;

  return (
    <>
      <AppNav
        active="dashboard"
        userName={displayName}
        userEmail={me?.profile.email ?? userEmail}
      />

      <div className="flex flex-1 flex-col overflow-x-hidden">
        {backendError && (
          <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6">
            <KitchenWakeupBanner
              initialError={backendError}
              isTransient={isTransientBackendError}
            />
          </div>
        )}

        {/* Section 1: Expressive Editorial Hero Split */}
        <section className="mx-auto w-full max-w-6xl px-4 pb-12 pt-8 sm:px-6 lg:pb-16 lg:pt-12">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Copy & CTAs */}
            <div className="animate-fade-up space-y-6 lg:col-span-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-[#70463F] bg-white px-4 py-1 shadow-[2px_2px_0_#70463F]">
                  <SparkleDoodle className="animate-sparkle-twinkle h-3.5 w-3.5" />
                  <span className="font-hand text-base font-bold leading-none text-[#70463F]">
                    Your cozy AI cooking journal
                  </span>
                </div>
                <span className="rounded-full border border-[#70463F]/50 bg-[#D98289]/35 px-3 py-1 text-xs font-semibold text-[#70463F]">
                  Welcome back, {displayName}
                </span>
              </div>

              <h1 className="font-display text-[2.25rem] font-bold leading-[1.06] tracking-tight text-[#70463F] sm:text-5xl lg:text-[4rem]">
                A little{" "}
                <span className="relative inline-block">
                  <span className="relative z-10">magic</span>
                  <BrushUnderline
                    animate
                    className="absolute -bottom-1 left-0 right-0 z-0 h-3.5 w-full"
                  />
                </span>
                <br />
                in every meal.
              </h1>

              <p className="max-w-lg text-sm leading-relaxed text-[#70463F]/85 sm:text-base">
                Turn the ingredients you have into something delicious. Snap a
                quick photo of your fridge or pantry, and Chefora whisks up
                warm, step-by-step recipes tailored to your kitchen.
              </p>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  href="/scan"
                  className="stitch-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-bold sm:w-auto"
                >
                  <svg
                    viewBox="0 0 20 20"
                    fill="none"
                    aria-hidden="true"
                    className="h-4 w-4"
                  >
                    <path
                      d="M4 11C4 14.3 6.7 16.5 10 16.5C13.3 16.5 16 14.3 16 11H4Z"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M7 8C7 6.5 8 5.8 8 4.5M10 8C10 6.5 11 5.8 11 4.5M13 8C13 6.5 14 5.8 14 4.5"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>Create a recipe</span>
                </Link>

                <Link
                  href="/recipes"
                  className="stitch-btn-secondary inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-6 py-3 text-sm font-bold sm:w-auto"
                >
                  Explore recipes
                </Link>
              </div>
            </div>

            {/* Right Overlapping Rotated Collage + Badge + Doodles */}
            <div className="relative lg:col-span-6">
              <StrawberryDoodle className="animate-gentle-float absolute left-0 -top-3 z-20 h-8 w-8 sm:-left-2 sm:-top-4 sm:h-9 sm:w-9" />

              <div className="grid grid-cols-12 items-start gap-3 sm:gap-4">
                <div className="col-span-12 space-y-3 sm:col-span-7 sm:space-y-4">
                  <div className="animate-stagger-1 -rotate-1 overflow-hidden rounded-3xl border-[1.5px] border-[#70463F] bg-white p-1.5 shadow-[4px_5px_0_#70463F] transition-transform duration-300 hover:rotate-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/hero-pasta.jpg"
                      alt="Pasta with roasted cherry tomatoes and fresh basil"
                      className="h-44 w-full rounded-2xl object-cover sm:h-52"
                    />
                  </div>
                  <div className="animate-stagger-2 rotate-1 overflow-hidden rounded-3xl border-[1.5px] border-[#70463F] bg-white p-1.5 shadow-[4px_5px_0_#70463F] transition-transform duration-300 hover:rotate-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/hero-bowl.jpg"
                      alt="Grain bowl with roasted sweet potato, avocado, and soft egg"
                      className="h-40 w-full rounded-2xl object-cover"
                    />
                  </div>
                </div>

                <div className="col-span-12 flex flex-col gap-3 sm:col-span-5 sm:gap-4 sm:pt-5">
                  <div className="animate-stagger-3 rotate-1 sm:rotate-2 overflow-hidden rounded-3xl border-[1.5px] border-[#70463F] bg-white p-1.5 shadow-[4px_5px_0_#70463F] transition-transform duration-300 hover:rotate-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/hero-galette.jpg"
                      alt="Warm golden rustic peach and thyme galette"
                      className="h-48 w-full rounded-2xl object-cover sm:h-60"
                    />
                  </div>

                  <Link
                    href="/recipes"
                    className="stitch-btn-primary ml-0 mt-0 block rounded-3xl p-4 sm:-ml-4 sm:-mt-2"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-white">
                        <svg
                          viewBox="0 0 20 20"
                          fill="none"
                          aria-hidden="true"
                          className="h-4 w-4 text-[#70463F]"
                        >
                          <path
                            d="M10 16.5C10 16.5 3.5 12.2 3.5 7.4C3.5 5.2 5.2 3.5 7.3 3.5C8.5 3.5 9.5 4.1 10 5C10.5 4.1 11.5 3.5 12.7 3.5C14.8 3.5 16.5 5.2 16.5 7.4C16.5 12.2 10 16.5 10 16.5Z"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                      <div className="space-y-0.5">
                        <p className="font-display text-sm font-bold leading-snug">
                          {savedCount > 0
                            ? `${savedCount} saved ${savedCount === 1 ? "recipe" : "recipes"}`
                            : "45,700+ recipes"}
                        </p>
                        <p className="text-[11px] font-medium leading-snug text-[#70463F]/90">
                          Curated for {displayName}&apos;s kitchen
                        </p>
                      </div>
                    </div>
                  </Link>
                </div>
              </div>

              <SparkleDoodle className="animate-sparkle-twinkle absolute -bottom-2 right-1 h-6 w-6 sm:-bottom-3 sm:right-3 sm:h-7 sm:w-7" />
            </div>
          </div>
        </section>

        {/* Section 2: Full-Bleed Strawberry Blush Pink Ticker Ribbon */}
        <div className="overflow-hidden border-y-[1.5px] border-[#70463F] bg-[#D98289] py-3">
          <div className="animate-marquee items-center gap-7 whitespace-nowrap px-4 text-xs font-bold tracking-[0.14em] text-[#70463F]">
            {[...RIBBON_ITEMS, ...RIBBON_ITEMS, ...RIBBON_ITEMS].map(
              (label, idx) => (
                <span key={idx} className="inline-flex items-center gap-7">
                  <span>{label}</span>
                  <span aria-hidden="true">&#10022;</span>
                </span>
              )
            )}
          </div>
        </div>

        {/* Main Editorial Flow Container */}
        <main className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 py-12 sm:px-6 lg:gap-14 lg:py-14">
          {/* Section 3: Quick Ingredient Check Card */}
          <RevealOnScroll>
            <DashboardQuickCheck />
          </RevealOnScroll>

          <RevealOnScroll>
            <WavyDivider className="h-4 w-full" />
          </RevealOnScroll>

          {/* Section 4: Fresh from the Chefora journal (3-Card Spread) */}
          <RevealOnScroll delayMs={60}>
            <DashboardRecipeShowcase initialRecipes={recipes} />
          </RevealOnScroll>

          {/* Section 5: Authenticated Kitchen Profile Snapshot */}
          {me && (
            <section className="journal-card rounded-3xl p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#70463F]/20 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#70463F]/70">
                    Your active preferences
                  </p>
                  <h2 className="font-display text-2xl font-bold text-[#70463F]">
                    {displayName}&apos;s Kitchen Profile
                  </h2>
                  <p className="text-xs text-[#70463F]/75">
                    Signed in as{" "}
                    <span className="font-semibold text-[#70463F]">
                      {me.profile.email ?? userEmail ?? "authenticated user"}
                    </span>
                  </p>
                </div>
                <Link
                  href="/settings"
                  className="stitch-btn-secondary rounded-full px-4 py-2 text-xs font-bold"
                >
                  Edit kitchen &rarr;
                </Link>
              </div>

              <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="journal-inset rounded-2xl p-4">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-[#70463F]/70">
                    Dietary style
                  </dt>
                  <dd className="mt-2 flex flex-wrap gap-1.5">
                    {me.preferences.dietary_preferences.length > 0 ? (
                      me.preferences.dietary_preferences.map((item) => (
                        <span
                          key={item}
                          className="rounded-full border border-[#70463F] bg-white px-2.5 py-0.5 text-xs font-semibold text-[#70463F]"
                        >
                          {item}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[#70463F]/75">
                        None selected
                      </span>
                    )}
                  </dd>
                </div>

                <div className="journal-inset rounded-2xl p-4">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-[#70463F]">
                    Allergies &amp; exclusions
                  </dt>
                  <dd className="mt-2 flex flex-wrap gap-1.5">
                    {me.preferences.allergies.length > 0 ? (
                      me.preferences.allergies.map((item) => (
                        <span
                          key={item}
                          className="rounded-full border border-[#70463F] bg-[#D98289] px-2.5 py-0.5 text-xs font-bold text-[#70463F]"
                        >
                          {item}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[#70463F]/75">None</span>
                    )}
                  </dd>
                </div>

                <div className="journal-inset rounded-2xl p-4">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-[#70463F]/70">
                    Preferred cuisines
                  </dt>
                  <dd className="mt-2 flex flex-wrap gap-1.5">
                    {me.preferences.cooking_preferences.preferred_cuisines
                      .length > 0 ? (
                      me.preferences.cooking_preferences.preferred_cuisines.map(
                        (item) => (
                          <span
                            key={item}
                            className="rounded-full border border-[#70463F]/60 bg-white px-2.5 py-0.5 text-xs font-semibold text-[#70463F]"
                          >
                            {item}
                          </span>
                        )
                      )
                    ) : (
                      <span className="text-xs text-[#70463F]/75">
                        Any cuisine
                      </span>
                    )}
                  </dd>
                </div>

                <div className="journal-inset rounded-2xl p-4">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-[#70463F]/70">
                    Skill &amp; budget
                  </dt>
                  <dd className="mt-2 space-y-1">
                    <p className="font-display text-base font-bold capitalize text-[#70463F]">
                      {me.preferences.cooking_preferences.skill_level} cook
                    </p>
                    <p className="text-xs font-medium text-[#70463F]/80">
                      Up to{" "}
                      {me.preferences.cooking_preferences.max_cook_time_minutes}{" "}
                      mins &middot; {me.preferences.default_servings} servings
                    </p>
                  </dd>
                </div>
              </dl>
            </section>
          )}

          <RevealOnScroll>
            <WavyDivider className="h-4 w-full" />
          </RevealOnScroll>

          {/* Section 6: SIMPLE BY DESIGN / How Chefora works (01, 02, 03) */}
          <RevealOnScroll>
            <section className="space-y-8">
            <div className="space-y-2 text-center">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#70463F]/75">
                Simple by design
              </p>
              <h2 className="font-display text-3xl font-bold text-[#70463F] sm:text-4xl">
                How Chefora works
              </h2>
              <p className="mx-auto max-w-md text-sm text-[#70463F]/80">
                Three gentle steps from your countertop to the dinner table.
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              {/* Step 01 */}
              <div className="journal-card space-y-4 rounded-3xl p-6">
                <div className="flex items-start justify-between">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-[#D98289] text-[#70463F]">
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      aria-hidden="true"
                      className="h-5 w-5"
                    >
                      <path
                        d="M3.5 6.5C3.5 5.67 4.17 5 5 5H6.8L7.9 3.5H12.1L13.2 5H15C15.83 5 16.5 5.67 16.5 6.5V14.5C16.5 15.33 15.83 16 15 16H5C4.17 16 3.5 15.33 3.5 14.5V6.5Z"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                      <circle
                        cx="10"
                        cy="10.5"
                        r="2.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      />
                    </svg>
                  </span>
                  <span className="font-display text-3xl font-bold leading-none text-[#70463F]/25">
                    01
                  </span>
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-[#70463F]">
                    Snap or type ingredients
                  </h3>
                  <p className="text-xs leading-relaxed text-[#70463F]/80">
                    Upload a quick photo of your fridge or add a handful of
                    pantry staples.
                  </p>
                </div>
              </div>

              {/* Step 02 */}
              <div className="journal-card space-y-4 rounded-3xl p-6">
                <div className="flex items-start justify-between">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-[#FFF5E9] text-[#70463F]">
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      aria-hidden="true"
                      className="h-5 w-5"
                    >
                      <path
                        d="M4.5 10.5H15.5V13.5C15.5 15.16 14.16 16.5 12.5 16.5H7.5C5.84 16.5 4.5 15.16 4.5 13.5V10.5Z"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M7 7.5C7 6 8 5.4 8 4M10 7.5C10 6 11 5.4 11 4M13 7.5C13 6 14 5.4 14 4"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                  <span className="font-display text-3xl font-bold leading-none text-[#70463F]/25">
                    02
                  </span>
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-[#70463F]">
                    Pick a tailored recipe
                  </h3>
                  <p className="text-xs leading-relaxed text-[#70463F]/80">
                    Chefora adapts to your allergies, skill level, and how much
                    time you have.
                  </p>
                </div>
              </div>

              {/* Step 03 */}
              <div className="journal-card space-y-4 rounded-3xl p-6">
                <div className="flex items-start justify-between">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-[#D98289] text-[#70463F]">
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      aria-hidden="true"
                      className="h-5 w-5"
                    >
                      <path
                        d="M3.5 5.5C3.5 4.67 4.17 4 5 4H9.2L10 5L10.8 4H15C15.83 4 16.5 4.67 16.5 5.5V14.5C16.5 15.33 15.83 16 15 16H10.8L10 15L9.2 16H5C4.17 16 3.5 15.33 3.5 14.5V5.5Z"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M10 5V15"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      />
                    </svg>
                  </span>
                  <span className="font-display text-3xl font-bold leading-none text-[#70463F]/25">
                    03
                  </span>
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-[#70463F]">
                    Save to your cookbook
                  </h3>
                  <p className="text-xs leading-relaxed text-[#70463F]/80">
                    Keep your favourite discoveries in My Recipes for cozy repeat
                    nights.
                  </p>
                </div>
              </div>
            </div>
          </section>
          </RevealOnScroll>

          {/* Section 7: Full-Width Strawberry Blush Pink CTA Banner */}
          <RevealOnScroll delayMs={80}>
            <section className="rounded-3xl border-[1.5px] border-[#70463F] bg-[#D98289] px-6 py-12 text-center text-[#70463F] shadow-[4px_5px_0_#70463F] sm:px-12 sm:py-14">
            <div className="mx-auto max-w-2xl space-y-5">
              <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-white">
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  aria-hidden="true"
                  className="h-5 w-5 text-[#70463F]"
                >
                  <path
                    d="M5 6.5H13.5V12C13.5 14.2 11.7 16 9.5 16H9C6.8 16 5 14.2 5 12V6.5Z"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M13.5 8H15C16.1 8 17 8.9 17 10C17 11.1 16.1 12 15 12H13.5M4 16H14.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </span>

              <h2 className="font-display text-3xl font-bold leading-tight text-[#70463F] sm:text-4xl">
                Ready to bake, simmer, or
                <br />
                toss something wonderful?
              </h2>

              <p className="text-sm font-medium text-[#70463F]/90">
                Let&apos;s see what your kitchen has waiting today.
              </p>

              <div className="pt-1">
                <Link
                  href="/scan"
                  className="stitch-btn-secondary inline-flex items-center gap-2 rounded-full bg-[#FFF5E9] px-7 py-3 text-sm font-bold"
                >
                  <span>Create a recipe now</span>
                  <span aria-hidden="true">&rarr;</span>
                </Link>
              </div>
            </div>
          </section>
          </RevealOnScroll>
        </main>
      </div>

      <CheforaFooter />
    </>
  );
}

export default function DashboardPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Suspense
        fallback={
          <p className="p-8 text-sm text-[#70463F]/75">Loading dashboard...</p>
        }
      >
        <DashboardContent />
      </Suspense>
    </div>
  );
}
