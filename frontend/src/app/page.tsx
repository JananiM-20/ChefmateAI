import Link from "next/link";
import { AuthActionLinks } from "@/components/AuthActionLinks";
import { BackendStatus } from "@/components/BackendStatus";
import {
  BrushUnderline,
  CheforaBrandMark,
  CheforaFooter,
  ChefCapLogo,
  SparkleDoodle,
  StrawberryDoodle,
  WavyDivider,
} from "@/components/CheforaBrand";

const MARQUEE_ITEMS = [
  "YOUR FRIDGE",
  "AI RECIPE MAGIC",
  "WARM HOME COOKING",
  "ZERO FOOD WASTE",
  "PERSONAL COOKBOOK",
];

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden">
      <header className="border-b-[1.5px] border-[#70463F] bg-[#FFF5E9]/95">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <CheforaBrandMark href="/" />
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="#how-it-works"
              className="hidden text-sm font-semibold text-[#70463F] hover:text-[#D98289] sm:inline"
            >
              How it works
            </a>
            <Link
              href="/scan"
              className="hidden text-sm font-semibold text-[#70463F] hover:text-[#D98289] md:inline"
            >
              Scan Ingredients
            </Link>
            <AuthActionLinks compact />
          </div>
        </div>
      </header>

      {/* Expressive Editorial Hero */}
      <section className="mx-auto w-full max-w-6xl px-4 pb-12 pt-10 sm:px-6 lg:pb-16 lg:pt-14">
        <div className="animate-fade-up grid items-center gap-12 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-[#70463F] bg-white px-4 py-1 shadow-[2px_2px_0_#70463F]">
              <SparkleDoodle className="h-3.5 w-3.5" />
              <span className="font-hand text-base font-bold leading-none text-[#70463F]">
                Your cozy AI cooking journal
              </span>
            </div>

            <h1 className="font-display text-5xl font-bold leading-[1.03] tracking-tight text-[#70463F] sm:text-6xl lg:text-[4rem]">
              A little{" "}
              <span className="relative inline-block">
                <span className="relative z-10">magic</span>
                <BrushUnderline className="absolute -bottom-1 left-0 right-0 z-0 h-3.5 w-full" />
              </span>{" "}
              in every meal.
            </h1>

            <p className="max-w-lg text-base leading-relaxed text-[#70463F]/85 sm:text-lg">
              Turn the ingredients waiting in your fridge or pantry into
              something delicious. Snap a quick photo or type what you have, and
              Chefora pairs CulinaryDB inspirations with Groq AI and USDA
              nutrition tailored to your kitchen.
            </p>

            <AuthActionLinks />

            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-semibold text-[#70463F]/80">
              <span>Photo + manual scan</span>
              <span aria-hidden="true">&bull;</span>
              <span>3 tailored recipe options</span>
              <span aria-hidden="true">&bull;</span>
              <span>Allergy &amp; USDA checked</span>
            </div>
          </div>

          {/* Overlapping Rotated Collage */}
          <div className="relative lg:col-span-6">
            <StrawberryDoodle className="animate-gentle-float absolute -left-2 -top-4 z-20 h-9 w-9" />
            <div className="grid grid-cols-12 items-start gap-4">
              <div className="col-span-7 space-y-4">
                <div className="-rotate-1 overflow-hidden rounded-3xl border-[1.5px] border-[#70463F] bg-white p-1.5 shadow-[4px_5px_0_#70463F] transition-transform duration-300 hover:rotate-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/hero-pasta.jpg"
                    alt="Rustic handmade pasta with roasted cherry tomatoes and basil"
                    className="h-48 w-full rounded-2xl object-cover sm:h-56"
                  />
                </div>
                <div className="rotate-1 overflow-hidden rounded-3xl border-[1.5px] border-[#70463F] bg-white p-1.5 shadow-[4px_5px_0_#70463F] transition-transform duration-300 hover:rotate-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/hero-bowl.jpg"
                    alt="Grain and roasted sweet potato bowl with avocado and soft-boiled egg"
                    className="h-36 w-full rounded-2xl object-cover sm:h-40"
                  />
                </div>
              </div>

              <div className="col-span-5 flex flex-col gap-4 pt-5">
                <div className="rotate-2 overflow-hidden rounded-3xl border-[1.5px] border-[#70463F] bg-white p-1.5 shadow-[4px_5px_0_#70463F] transition-transform duration-300 hover:rotate-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/hero-galette.jpg"
                    alt="Warm golden rustic peach and thyme galette"
                    className="h-52 w-full rounded-2xl object-cover sm:h-64"
                  />
                </div>

                <div className="-ml-4 -mt-2 rounded-3xl border-[1.5px] border-[#70463F] bg-[#D98289] p-4 text-[#70463F] shadow-[3px_4px_0_#70463F]">
                  <div className="flex items-start gap-2.5">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-[#FFF5E9]">
                      <ChefCapLogo className="h-6 w-6" />
                    </span>
                    <div className="space-y-0.5">
                      <p className="font-display text-sm font-bold leading-snug">
                        45,000+ dishes
                      </p>
                      <p className="text-[11px] font-medium leading-snug text-[#70463F]/90">
                        CulinaryDB pairings &amp; smart pantry matching
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <SparkleDoodle className="absolute -bottom-3 right-3 h-7 w-7" />
          </div>
        </div>
      </section>

      {/* Full-bleed Strawberry Blush Pink Ticker */}
      <div className="overflow-hidden border-y-[1.5px] border-[#70463F] bg-[#D98289] py-3">
        <div className="animate-marquee flex items-center gap-8 whitespace-nowrap text-xs font-bold tracking-[0.14em] text-[#70463F]">
          {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map(
            (label, idx) => (
              <span key={idx} className="inline-flex items-center gap-8">
                <span>{label}</span>
                <span aria-hidden="true">&#10022;</span>
              </span>
            )
          )}
        </div>
      </div>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-4 py-12 sm:px-6">
        {/* Quick Pantry Prompt Strip */}
        <section className="journal-card rounded-3xl p-6 sm:p-9">
          <div className="grid items-center gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              <p className="text-xs font-bold uppercase tracking-widest text-[#70463F]/75">
                Start with what is in your kitchen
              </p>
              <h2 className="font-display text-3xl font-bold leading-tight text-[#70463F] sm:text-4xl">
                Got three random ingredients? Let&apos;s make dinner.
              </h2>
              <p className="text-sm leading-relaxed text-[#70463F]/85">
                Type what is sitting in your crisper drawer or snap a quick
                photo. Chefora checks your allergies, dietary preferences, and
                cooking time before crafting three distinct recipes.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {["Tomatoes", "Ricotta", "Fresh Basil", "Garlic"].map(
                  (chip, idx) => (
                    <span
                      key={chip}
                      className={`rounded-full border-[1.5px] border-[#70463F] px-3.5 py-1 text-xs font-bold ${
                        idx % 2 === 0
                          ? "bg-[#D98289] text-[#70463F]"
                          : "bg-[#FFF5E9] text-[#70463F]"
                      }`}
                    >
                      {chip}
                    </span>
                  )
                )}
              </div>
            </div>

            <div className="journal-inset rounded-3xl p-5 lg:col-span-5">
              <p className="font-hand text-base font-bold text-[#70463F]">
                Quick kitchen jump
              </p>
              <p className="mt-1 font-display text-lg font-bold text-[#70463F]">
                Open your pantry &amp; fridge scanner
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#70463F]/80">
                Sign in to save ingredient scans, inspect 3 tailored recipes, and
                pin favourites to your cookbook.
              </p>
              <Link
                href="/scan"
                className="stitch-btn-primary mt-4 inline-flex w-full items-center justify-center rounded-full px-5 py-2.5 text-sm font-bold"
              >
                Open Ingredient Scanner &rarr;
              </Link>
            </div>
          </div>
        </section>

        <WavyDivider />

        {/* Simple by Design: How Chefora Works */}
        <section id="how-it-works" className="space-y-7">
          <div className="space-y-1 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-[#70463F]/75">
              Simple by design
            </p>
            <h2 className="font-display text-3xl font-bold text-[#70463F] sm:text-4xl">
              How Chefora works
            </h2>
            <p className="text-sm text-[#70463F]/80">
              Three gentle steps from your countertop to the dinner table.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {[
              {
                num: "01",
                title: "Snap or type ingredients",
                copy: "Upload a quick photo of your fridge or add a handful of pantry staples, then adjust quantities cleanly.",
                badgeBg: "bg-[#D98289]",
              },
              {
                num: "02",
                title: "Pick from 3 tailored recipes",
                copy: "CulinaryDB dish matching and Groq AI adapt every recipe to your allergies, skill level, and cooking time.",
                badgeBg: "bg-[#FFF5E9]",
              },
              {
                num: "03",
                title: "Cook & save to your cookbook",
                copy: "Follow step-by-step instructions with USDA nutrition estimates and pin favourites in My Recipes.",
                badgeBg: "bg-[#D98289]",
              },
            ].map((step) => (
              <article key={step.num} className="journal-card rounded-3xl p-6">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-[#70463F] ${step.badgeBg} font-display text-sm font-bold text-[#70463F]`}
                  >
                    {step.num}
                  </span>
                  <span
                    aria-hidden="true"
                    className="font-display text-3xl font-bold text-[#70463F]/20"
                  >
                    {step.num}
                  </span>
                </div>
                <h3 className="mt-5 font-display text-xl font-bold text-[#70463F]">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#70463F]/80">
                  {step.copy}
                </p>
              </article>
            ))}
          </div>
        </section>

        <WavyDivider />

        {/* Bottom Strawberry Blush CTA Banner */}
        <section className="rounded-3xl border-[1.5px] border-[#70463F] bg-[#D98289] px-6 py-11 text-center text-[#70463F] shadow-[4px_5px_0_#70463F] sm:px-10">
          <div className="mx-auto flex max-w-xl flex-col items-center gap-4">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border-[1.5px] border-[#70463F] bg-[#FFF5E9] shadow-[2px_2px_0_#70463F]">
              <ChefCapLogo className="h-8 w-8" />
            </span>
            <h2 className="font-display text-3xl font-bold leading-tight sm:text-4xl">
              Ready to bake, simmer, or toss something wonderful?
            </h2>
            <p className="text-sm font-medium text-[#70463F]/90">
              Let&apos;s see what your kitchen has waiting today.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <Link
                href="/signup"
                className="stitch-btn-secondary rounded-full bg-[#FFF5E9] px-6 py-2.5 text-sm font-bold"
              >
                Create a recipe now &rarr;
              </Link>
              <Link
                href="/login"
                className="rounded-full border-[1.5px] border-[#70463F] bg-white/75 px-6 py-2.5 text-sm font-semibold text-[#70463F] transition-colors hover:bg-white"
              >
                Log in
              </Link>
            </div>
          </div>
        </section>

        <BackendStatus />
      </main>

      <CheforaFooter />
    </div>
  );
}
