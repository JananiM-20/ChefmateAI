"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

const SAMPLE_PILLS: Array<{ label: string; highlight: boolean }> = [
  { label: "Ripe Peaches", highlight: true },
  { label: "Ricotta", highlight: false },
  { label: "Fresh Basil", highlight: true },
  { label: "Honey", highlight: true },
];

export function DashboardQuickCheck() {
  const router = useRouter();
  const [query, setQuery] = useState("");

  function handlePillClick(label: string) {
    setQuery((prev) => {
      const existing = prev
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      const alreadyIncluded = existing.some(
        (item) => item.toLowerCase() === label.toLowerCase()
      );
      if (alreadyIncluded) {
        return existing
          .filter((item) => item.toLowerCase() !== label.toLowerCase())
          .join(", ");
      }
      return [...existing, label].join(", ");
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      router.push("/scan");
      return;
    }
    router.push(`/scan?ingredients=${encodeURIComponent(trimmed)}`);
  }

  const activeTokens = new Set(
    query
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );

  return (
    <section className="journal-card rounded-3xl p-6 sm:p-8 lg:p-10">
      <div className="grid items-center gap-6 lg:grid-cols-12 lg:gap-10">
        {/* Left copy + interactive pantry pills */}
        <div className="space-y-4 lg:col-span-7">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#70463F]/80">
            <svg
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
              className="h-4 w-4 text-[#70463F]"
            >
              <rect
                x="4"
                y="2.5"
                width="12"
                height="15"
                rx="2"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <path
                d="M4 8.5H16M7 5.5V6.5M7 11V13"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
            <span>Start with what is in your kitchen</span>
          </div>

          <h2 className="font-display text-2xl font-bold leading-tight text-[#70463F] sm:text-3xl">
            Got three random ingredients?
            <br />
            Let&apos;s make dinner.
          </h2>

          <p className="max-w-xl text-sm leading-relaxed text-[#70463F]/80">
            Type what is sitting in your crisper drawer or snap a quick photo.
            Chefora matches flavours, dietary needs, and cooking time in
            seconds.
          </p>

          <div className="flex flex-wrap gap-2 pt-1">
            {SAMPLE_PILLS.map((pill) => {
              const selected = activeTokens.has(pill.label.toLowerCase());
              return (
                <button
                  key={pill.label}
                  type="button"
                  onClick={() => handlePillClick(pill.label)}
                  aria-pressed={selected}
                  className={`rounded-full border-[1.5px] border-[#70463F] px-3.5 py-1 text-xs font-semibold text-[#70463F] transition-colors ${
                    selected
                      ? "bg-[#D98289] shadow-[2px_2px_0_#70463F]"
                      : pill.highlight
                        ? "bg-[#D98289]/85 hover:bg-[#D98289]"
                        : "bg-[#FFF5E9] hover:bg-white"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right inset quick check box */}
        <form
          onSubmit={handleSubmit}
          className="journal-inset space-y-3 rounded-2xl p-4 sm:p-5 lg:col-span-5"
        >
          <label
            htmlFor="quick-ingredient-check"
            className="block text-xs font-bold text-[#70463F]"
          >
            Quick ingredient check
          </label>
          <input
            id="quick-ingredient-check"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g., strawberries, oats, cinnamon..."
            className="w-full rounded-full border-[1.5px] border-[#70463F] bg-white px-4 py-2.5 text-sm text-[#70463F] focus:border-[#D98289] focus:outline-none"
          />
          <button
            type="submit"
            className="stitch-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold"
          >
            <svg
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
              className="h-4 w-4"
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
                r="2.6"
                stroke="currentColor"
                strokeWidth="1.6"
              />
            </svg>
            <span>Open Ingredient Scanner</span>
          </button>
        </form>
      </div>
    </section>
  );
}
