import Link from "next/link";

/**
 * Official Chefora chef-cap logo mark matching the Stitch design reference:
 * tilted three-puff toque crown, radiating gather pleats, folded headband with
 * fabric creases, and Cocoa Brown (#70463F) inner rim and crisp linework.
 */
export function ChefCapLogo({
  className = "h-8 w-8",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Dark cocoa inner hollow underneath the front cuff rim */}
      <path
        d="M18.2 46.8 C16.6 52.6, 21.8 54.6, 30.8 53 C37.8 51.8, 42.6 49.6, 44.4 47.6 L18.2 46.8 Z"
        fill="#70463F"
        stroke="#70463F"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />

      {/* Puffy asymmetrical three-lobe toque crown */}
      <path
        d="M16.2 40.5 C8.2 36.2, 6.2 23.6, 13.8 18.2 C18 15.2, 22.4 15.2, 25.4 16.6 C29.4 11.4, 38.6 9.6, 44.6 14.2 C48 16.8, 49.2 21, 48.2 24.4 C53.8 25.4, 57.4 31.4, 54.8 37.6 C52.8 42, 48.4 43.4, 44.6 42.6 Z"
        fill="#FFFFFF"
        stroke="#70463F"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Subtle inner crescent shading along lower crown puffs */}
      <path
        d="M16.5 39.2 C10.4 35.4, 8.8 25.4, 14.6 19.8 C12.4 25.4, 13.6 32.8, 19.2 37.2 Z"
        fill="#70463F"
        fillOpacity="0.1"
      />
      <path
        d="M46.2 41.2 C50.6 41.6, 53.4 38.6, 54 34.4 C52.2 37.6, 49 39.6, 45.4 39.4 Z"
        fill="#70463F"
        fillOpacity="0.1"
      />

      {/* Overlap curves defining the three toque puffs */}
      <path
        d="M21.4 15.8 C25 15.8, 28.2 17, 30.2 18.8"
        stroke="#70463F"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M48.2 24.4 C46.8 24.2, 45.4 24.5, 44.2 25.4"
        stroke="#70463F"
        strokeWidth="2.8"
        strokeLinecap="round"
      />

      {/* Rolled curved headband cuff */}
      <path
        d="M16.6 38.6 C21.8 33.4, 34.2 33.2, 46.2 39.6 L44.6 48.2 C38.8 47.6, 29.2 44.8, 18.6 49.4 C15.4 48.2, 14.6 42.6, 16.6 38.6 Z"
        fill="#FFFFFF"
        stroke="#70463F"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Subtle cuff shadow near lower-right edge */}
      <path
        d="M34.6 45.6 C38.6 46, 41.6 46.4, 44.2 46.8 L44.4 48 C39.4 47.6, 33.4 46.2, 26.8 46.4 C29.6 45.6, 32 45.4, 34.6 45.6 Z"
        fill="#70463F"
        fillOpacity="0.12"
      />

      {/* Gather pleats above headband and fabric creases on cuff */}
      <path
        d="M18.2 35.4 C16.2 33.2, 14 31.6, 12 30.4"
        stroke="#70463F"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M22.2 34.2 C21.2 31.8, 20.8 29.8, 21.2 28.2"
        stroke="#70463F"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M38 35.4 C38.8 33.6, 39.8 32.2, 41 31.2"
        stroke="#70463F"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M41.6 36.8 C43.6 35.6, 45.4 35, 47.2 34.6"
        stroke="#70463F"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M46.2 39.6 C48.2 38.6, 50 37.6, 51.2 36.6"
        stroke="#70463F"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M16 42.4 C18 42.6, 20 42.4, 21.6 41.8"
        stroke="#70463F"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M32.6 41.2 C37.2 42.2, 41.4 42.8, 45.4 43.2"
        stroke="#70463F"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M34.2 45 C38.2 45.6, 41.6 45.9, 44.8 46"
        stroke="#70463F"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SparkleDoodle({
  className = "h-5 w-5",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8L12 2Z"
        fill="#D98289"
        stroke="#70463F"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StrawberryDoodle({
  className = "h-7 w-7",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M14 25C9.5 23.5 6 18.5 6 13.5C6 9.8 9.3 7.8 14 7.8C18.7 7.8 22 9.8 22 13.5C22 18.5 18.5 23.5 14 25Z"
        fill="#D98289"
        stroke="#70463F"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M10.5 7.8C10.5 6 12.2 4.5 14 5.5C15.8 4.5 17.5 6 17.5 7.8"
        stroke="#70463F"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M14 3.5V6.8"
        stroke="#70463F"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="11.5" cy="13.5" r="0.9" fill="#FFF5E9" />
      <circle cx="16.5" cy="13.5" r="0.9" fill="#FFF5E9" />
      <circle cx="14" cy="17.5" r="0.9" fill="#FFF5E9" />
    </svg>
  );
}

export function WavyDivider({ className = "w-full h-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 600 18"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M2 9C32 3 62 15 92 9C122 3 152 15 182 9C212 3 242 15 272 9C302 3 332 15 362 9C392 3 422 15 452 9C482 3 512 15 542 9C565 4.5 585 12 598 9"
        stroke="#70463F"
        strokeOpacity="0.45"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BrushUnderline({
  className = "w-full h-3",
  animate = false,
}: {
  className?: string;
  animate?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 180 14"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M3 10C48 4 128 3 177 8.5"
        stroke="#D98289"
        strokeWidth="6"
        strokeLinecap="round"
        className={animate ? "animate-brush-draw" : undefined}
      />
    </svg>
  );
}

export function CheforaBrandMark({ href = "/" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="group inline-flex min-w-0 items-center gap-2 text-[#70463F] focus:outline-none sm:gap-2.5"
    >
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-[1.5px] border-[#70463F] bg-white shadow-[2px_3px_0_#70463F] transition-transform duration-200 group-hover:-rotate-3 sm:h-11 sm:w-11">
        <ChefCapLogo className="h-7 w-7 sm:h-8 sm:w-8" />
      </span>
      <span className="flex min-w-0 flex-col leading-none">
        <span className="font-display text-lg font-bold tracking-tight text-[#70463F] sm:text-[1.35rem]">
          Chefora
        </span>
        <span className="truncate font-hand text-[12px] font-bold text-[#70463F]/85 sm:text-[13px]">
          A little joy, served daily.
        </span>
      </span>
    </Link>
  );
}

export function CheforaFooter() {
  return (
    <footer className="mt-auto border-t-[1.5px] border-[#70463F]/30 bg-white/85">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-[#70463F] sm:px-6">
        <div className="flex items-center gap-2">
          <ChefCapLogo className="h-6 w-6" />
          <span className="font-display text-sm font-bold">Chefora</span>
          <span className="font-hand text-sm font-bold text-[#70463F]/85">
            &middot; A little joy, served daily.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4 font-semibold">
          <Link href="/dashboard" className="hover:text-[#D98289]">
            Dashboard
          </Link>
          <Link href="/scan" className="hover:text-[#D98289]">
            Scan Ingredients
          </Link>
          <Link href="/recipes" className="hover:text-[#D98289]">
            My Recipes
          </Link>
          <Link href="/settings" className="hover:text-[#D98289]">
            My Kitchen
          </Link>
        </div>
      </div>
    </footer>
  );
}
