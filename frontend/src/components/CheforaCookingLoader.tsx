"use client";

interface CheforaCookingLoaderProps {
  title?: string;
  subtitle?: string;
  variant?: "pot" | "scan";
  className?: string;
}

export function CheforaCookingLoader({
  title = "Something delicious is cooking...",
  subtitle = "Whisking up 3 distinct recipes tailored to your kitchen.",
  variant = "pot",
  className = "",
}: CheforaCookingLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`journal-inset flex items-center gap-4 rounded-2xl px-4 py-3.5 text-[#70463F] ${className}`}
    >
      <div className="relative inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-[1.5px] border-[#70463F] bg-white shadow-[2px_2px_0_#70463F]">
        {variant === "pot" ? (
          <svg
            viewBox="0 0 48 48"
            fill="none"
            aria-hidden="true"
            className="h-9 w-9"
          >
            {/* Moving steam wisps */}
            <path
              d="M17 16C15.8 14 18.2 12 17 10"
              stroke="#D98289"
              strokeWidth="2.1"
              strokeLinecap="round"
              className="animate-steam-1"
            />
            <path
              d="M24 15C22.8 12.8 25.2 10.8 24 8.5"
              stroke="#70463F"
              strokeWidth="2.1"
              strokeLinecap="round"
              className="animate-steam-2"
            />
            <path
              d="M31 16C29.8 14 32.2 12 31 10"
              stroke="#D98289"
              strokeWidth="2.1"
              strokeLinecap="round"
              className="animate-steam-3"
            />
            {/* Swaying whisk */}
            <g className="animate-whisk-sway">
              <path
                d="M32 14L27 25"
                stroke="#70463F"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </g>
            {/* Cooking pot body */}
            <path
              d="M12 24H36V33C36 36.3 33.3 39 30 39H18C14.7 39 12 36.3 12 33V24Z"
              fill="#D98289"
              stroke="#70463F"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Pot handles */}
            <path
              d="M9 26H12M36 26H39"
              stroke="#70463F"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Pot rim */}
            <rect
              x="11"
              y="21.5"
              width="26"
              height="3.5"
              rx="1.75"
              fill="#FFF5E9"
              stroke="#70463F"
              strokeWidth="2"
            />
          </svg>
        ) : (
          <svg
            viewBox="0 0 48 48"
            fill="none"
            aria-hidden="true"
            className="h-9 w-9"
          >
            <rect
              x="10"
              y="15"
              width="28"
              height="21"
              rx="5"
              fill="#FFF5E9"
              stroke="#70463F"
              strokeWidth="2.2"
            />
            <path
              d="M18 15L20 11H28L30 15"
              fill="#D98289"
              stroke="#70463F"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <circle
              cx="24"
              cy="25.5"
              r="5.5"
              fill="#D98289"
              stroke="#70463F"
              strokeWidth="2.2"
            />
            <path
              d="M36 10L37.2 13L40 14.2L37.2 15.4L36 18.2L34.8 15.4L32 14.2L34.8 13L36 10Z"
              fill="#D98289"
              stroke="#70463F"
              strokeWidth="1.4"
              className="animate-sparkle-twinkle"
            />
          </svg>
        )}
      </div>

      <div className="min-w-0 space-y-0.5">
        <p className="font-display text-sm font-bold text-[#70463F]">{title}</p>
        <p className="text-xs leading-snug text-[#70463F]/80">{subtitle}</p>
      </div>
    </div>
  );
}
