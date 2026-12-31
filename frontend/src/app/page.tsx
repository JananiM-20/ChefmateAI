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
import { RevealOnScroll } from "@/components/RevealOnScroll";

const RIBBON_ITEMS = [
  "YOUR FRIDGE",
  "AI RECIPE MAGIC",
  "WARM HOME COOKING",
  "ZERO FOOD WASTE",
  "PERSONAL COOKBOOK",
];

const FEATURED_PREVIEW_CARDS = [
  {
    tag: "AI Vision + Manual",
    title: "Cherry Tomato & Burrata Pasta",
    description:
      "Turn tomatoes, garlic, basil, and pantry pasta into step-by-step dishes with USDA nutrition.",
    timeLabel: "20 min",
    difficulty: "Easy",
    difficultyBlush: true,
    image: "/images/hero-pasta.jpg",
    imageAlt: "Handmade pasta with blistered cherry tomatoes and basil",
  },
  {
    tag: "CulinaryDB Paired",
    title: "Rustic Peach & Thyme Galette",
    description:
      "Smart flavour pairings matched to your allergies, skill comfort, and available cooking time.",
    timeLabel: "35 min",
    difficulty: "Medium",
    difficultyBlush: false,
    image: "/images/hero-galette.jpg",
    imageAlt: "Golden baked peach and thyme galette on parchment",
  },
] as const;

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden">
      {/* Sticky Header matching Dashboard visual system */}
      <header className="sticky top-0 z-30 border-b-[1.5px] border-[#70463F] bg-[#FFF5E9]/95 backdrop-blur-xs">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <CheforaBrandMark href="/" />

          <div className="flex flex-wrap items-center gap-4 sm:gap-5">
            <a
              href="#how-it-works"
              className="nav-link-underline hidden px-2 py-1 text-sm font-semibold text-[#70463F] transition-colors sm:inline"
            >
              How it works
            </a>
            <a
              href="#featured-experience"
              className="nav-link-underline hidden px-2 py-1 text-sm font-semibold text-[#70463F] transition-colors md:inline"
            >
              Experience
            </a>
            <AuthActionLinks compact />
          </div>
        </div>
      </header>

      {/* Section 1: Expressive Editorial Hero */}
      <section className="mx-auto w-full max-w-6xl px-4 pb-12 pt-10 sm:px-6 lg:pb-16 lg:pt-14">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="animate-fade-up space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-[#70463F] bg-white px-4 py-1 shadow-[2px_2px_0_#70463F]">
              <SparkleDoodle className="animate-sparkle-twinkle h-3.5 w-3.5" />
              <span className="font-hand text-base font-bold leading-none text-[#70463F]">
                Your cozy AI cooking journal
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

            <p className="max-w-lg text-sm leading-relaxed text-[#70463F]/85 sm:text-lg">
              Snap a photo of your fridge or type the ingredients on your
              counter. Chefora turns what you already have into three tailored,
              step-by-step recipes with real USDA nutrition notes.
            </p>

            <AuthActionLinks />

            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-semibold text-[#70463F]/80">
              <span>Photo + manual entry</span>
              <span aria-hidden="true">&bull;</span>
              <span>3 tailored recipe options</span>
              <span aria-hidden="true">&bull;</span>
              <span>Allergy &amp; USDA checked</span>
            </div>
          </div>

          {/* Creative Overlapping 3-Photo Collage */}
          <div className="relative lg:col-span-6">
            <StrawberryDoodle className="animate-gentle-float absolute left-0 -top-3 z-20 h-8 w-8 sm:-left-2 sm:-top-4 sm:h-9 sm:w-9" />

            <div className="grid grid-cols-12 items-start gap-3 sm:gap-4">
              <div className="col-span-12 space-y-3 sm:col-span-7 sm:space-y-4">
                <div className="animate-stagger-1 -rotate-1 overflow-hidden rounded-3xl border-[1.5px] border-[#70463F] bg-white p-1.5 shadow-[4px_5px_0_#70463F] transition-transform duration-300 hover:rotate-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/hero-pasta.jpg"
                    alt="Rustic handmade pasta with roasted cherry tomatoes and basil"
                    className="h-44 w-full rounded-2xl object-cover sm:h-54"
                  />
                </div>
                <div className="animate-stagger-2 rotate-1 overflow-hidden rounded-3xl border-[1.5px] border-[#70463F] bg-white p-1.5 shadow-[4px_5px_0_#70463F] transition-transform duration-300 hover:rotate-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/hero-bowl.jpg"
                    alt="Grain and roasted sweet potato bowl with avocado and soft-boiled egg"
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

                <div className="animate-stagger-3 ml-0 mt-0 rounded-3xl border-[1.5px] border-[#70463F] bg-[#D98289] p-4 text-[#70463F] shadow-[3px_4px_0_#70463F] sm:-ml-4 sm:-mt-2">
                  <div className="flex items-start gap-2.5">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-white">
                      <ChefCapLogo className="h-6 w-6" />
                    </span>
                    <div className="space-y-0.5">
                      <p className="font-display text-sm font-bold leading-snug">
                        45,700+ recipes
                      </p>
                      <p className="text-[11px] font-medium leading-snug text-[#70463F]/90">
                        CulinaryDB pairings &amp; smart pantry matching
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <SparkleDoodle className="animate-sparkle-twinkle absolute -bottom-2 right-1 h-6 w-6 sm:-bottom-3 sm:right-3 sm:h-7 sm:w-7" />
          </div>
        </div>
      </section>

      {/* Full-Bleed Strawberry Blush Pink Ticker Ribbon */}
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

      {/* Main Content Flow */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-4 py-12 sm:px-6 lg:gap-14 lg:py-14">
        {/* Section 2: How it works (3 Simple Steps matching Dashboard cards) */}
        <RevealOnScroll>
          <section id="how-it-works" className="space-y-8">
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
            <article className="journal-card space-y-4 rounded-3xl p-6">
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
                <span
                  aria-hidden="true"
                  className="font-display text-3xl font-bold leading-none text-[#70463F]/25"
                >
                  01
                </span>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-bold text-[#70463F]">
                  Add ingredients or scan a photo
                </h3>
                <p className="text-sm leading-relaxed text-[#70463F]/80">
                  Snap a fridge or pantry photo for AI ingredient detection, or
                  type staples manually and tweak quantities before cooking.
                </p>
              </div>
            </article>

            {/* Step 02 */}
            <article className="journal-card space-y-4 rounded-3xl p-6">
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
                <span
                  aria-hidden="true"
                  className="font-display text-3xl font-bold leading-none text-[#70463F]/25"
                >
                  02
                </span>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-bold text-[#70463F]">
                  Let Chefora generate recipe ideas
                </h3>
                <p className="text-sm leading-relaxed text-[#70463F]/80">
                  Chefora blends CulinaryDB dish inspirations and Groq AI to
                  craft three distinct recipes filtered for your allergies and
                  time limit.
                </p>
              </div>
            </article>

            {/* Step 03 */}
            <article className="journal-card space-y-4 rounded-3xl p-6">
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
                <span
                  aria-hidden="true"
                  className="font-display text-3xl font-bold leading-none text-[#70463F]/25"
                >
                  03
                </span>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-bold text-[#70463F]">
                  Explore and save recipes you love
                </h3>
                <p className="text-sm leading-relaxed text-[#70463F]/80">
                  Check off ingredients as you cook, review per-serving USDA
                  nutrition, and pin favourites to your personal cookbook.
                </p>
              </div>
            </article>
          </div>
        </section>
        </RevealOnScroll>

        <RevealOnScroll>
          <WavyDivider className="h-4 w-full" />
        </RevealOnScroll>

        {/* Section 3: Featured Ingredient-to-Recipe Experience */}
        <RevealOnScroll delayMs={60}>
          <section
            id="featured-experience"
            className="journal-card rounded-3xl p-6 sm:p-8 lg:p-10"
          >
          <div className="grid items-center gap-8 lg:grid-cols-12">
            {/* Left Copy & Pantry Chips */}
            <div className="space-y-5 lg:col-span-5">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#70463F]/80">
                <SparkleDoodle className="h-4 w-4" />
                <span>Featured experience</span>
              </div>

              <h2 className="font-display text-3xl font-bold leading-tight text-[#70463F]">
                From pantry odds &amp; ends to warm recipes.
              </h2>

              <p className="text-sm leading-relaxed text-[#70463F]/85">
                Combine camera vision and manual pantry entry in one basket.
                Chefora validates declared exclusions before generation, builds
                step-by-step instructions with swaps, and calculates nutrition
                from USDA FoodData Central.
              </p>

              <div className="flex flex-wrap gap-2">
                {["Ripe Peaches", "Ricotta", "Fresh Basil", "Garlic"].map(
                  (pill, idx) => (
                    <span
                      key={pill}
                      className={`rounded-full border-[1.5px] border-[#70463F] px-3.5 py-1 text-xs font-semibold text-[#70463F] ${
                        idx % 2 === 1 ? "bg-[#FFF5E9]" : "bg-[#D98289]/85"
                      }`}
                    >
                      {pill}
                    </span>
                  )
                )}
              </div>

              <div className="pt-1">
                <Link
                  href="/scan"
                  className="stitch-btn-primary inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold"
                >
                  <span>Try Ingredient Scanner</span>
                  <span aria-hidden="true">&rarr;</span>
                </Link>
              </div>
            </div>

            {/* Right Visual Recipe Card Showcase */}
            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
              {FEATURED_PREVIEW_CARDS.map((card) => (
                <article
                  key={card.title}
                  className="journal-inset group flex flex-col justify-between rounded-3xl p-3.5 transition-transform duration-200 hover:-translate-y-1"
                >
                  <div className="space-y-3">
                    <div className="relative overflow-hidden rounded-2xl border-[1.5px] border-[#70463F] bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={card.image}
                        alt={card.imageAlt}
                        className="card-photo-zoom h-40 w-full object-cover"
                      />
                      <span className="absolute left-2.5 top-2.5 rounded-full border border-[#70463F] bg-[#D98289] px-2.5 py-0.5 text-[11px] font-bold text-[#70463F]">
                        {card.tag}
                      </span>
                    </div>

                    <div className="space-y-1 px-1">
                      <h3 className="font-display text-base font-bold leading-snug text-[#70463F]">
                        {card.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-[#70463F]/80">
                        {card.description}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-[#70463F]/20 px-1 pt-2.5 text-xs font-semibold text-[#70463F]">
                    <span className="text-[#70463F]/80">{card.timeLabel}</span>
                    <span
                      className={`rounded-full border border-[#70463F] px-2.5 py-0.5 text-[11px] font-bold ${
                        card.difficultyBlush ? "bg-[#D98289]" : "bg-white"
                      }`}
                    >
                      {card.difficulty}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
        </RevealOnScroll>

        <RevealOnScroll>
          <WavyDivider className="h-4 w-full" />
        </RevealOnScroll>

        {/* Section 4: Final Strawberry Blush Pink CTA Banner */}
        <RevealOnScroll delayMs={60}>
          <section className="rounded-3xl border-[1.5px] border-[#70463F] bg-[#D98289] px-6 py-12 text-center text-[#70463F] shadow-[4px_5px_0_#70463F] sm:px-12 sm:py-14">
          <div className="mx-auto max-w-2xl space-y-5">
            <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-[#70463F] bg-white">
              <ChefCapLogo className="h-7 w-7" />
            </span>

            <h2 className="font-display text-3xl font-bold leading-tight text-[#70463F] sm:text-4xl">
              Ready to bake, simmer, or
              <br />
              toss something wonderful?
            </h2>

            <p className="text-sm font-medium text-[#70463F]/90">
              Create your free kitchen profile and turn tonight&apos;s
              ingredients into dinner.
            </p>

            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <Link
                href="/signup"
                className="stitch-btn-secondary inline-flex items-center gap-2 rounded-full bg-[#FFF5E9] px-7 py-3 text-sm font-bold"
              >
                <span>Create a recipe now</span>
                <span aria-hidden="true">&rarr;</span>
              </Link>
              <Link
                href="/login"
                className="rounded-full border-[1.5px] border-[#70463F] bg-white/80 px-6 py-3 text-sm font-bold text-[#70463F] transition-colors hover:bg-white"
              >
                Log in
              </Link>
            </div>
          </div>
        </section>
        </RevealOnScroll>

        <BackendStatus />
      </main>

      <CheforaFooter />
    </div>
  );
}
